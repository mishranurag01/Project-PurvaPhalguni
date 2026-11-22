import { createHmac } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { Request, Response } from "express";

export type PepperpottsLimitKind = "verification" | "pdf";
export type SharedLimitStore = { consume(key: string, limit: number, now: number, windowMs: number): Promise<number> };
const policies: Record<PepperpottsLimitKind, { limit: number; windowMs: number }> = {
  verification: { limit: 15, windowMs: 60_000 },
  pdf: { limit: 3, windowMs: 60_000 },
};

/** Firestore transaction backed rolling-window counter. Stores only keyed digests. */
export function createFirestorePepperpottsLimitStore(db: Firestore, keySecret: string, now = Date.now): SharedLimitStore {
  if (!db?.doc || !db.runTransaction || keySecret.length < 32) throw new Error("Shared Pepperpotts limiter configuration is incomplete");
  return {
    consume: async (key, limit, _requestedNow, windowMs) => {
      const id = createHmac("sha256", keySecret).update(key).digest("hex");
      const ref = db.doc(`pepperpottsRateLimits/${id}`);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const current = now();
        const cutoff = current - windowMs;
        const events = (snap.exists && Array.isArray(snap.get("events")) ? snap.get("events") : [])
          .filter((value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > cutoff)
          .slice(-limit);
        if (events.length >= limit) {
          tx.set(ref, { events, expiresAt: events[0] + windowMs }, { merge: false });
          return Math.max(1, Math.ceil((events[0] + windowMs - current) / 1000));
        }
        events.push(current);
        tx.set(ref, { events, expiresAt: current + windowMs }, { merge: false });
        return 0;
      });
    },
  };
}

export function trustedClientIp(req: Request, trustedProxyHops = 1): string {
  if (!Number.isSafeInteger(trustedProxyHops) || trustedProxyHops < 0) throw new Error("Invalid trusted proxy configuration");
  const socketIp = req.socket.remoteAddress;
  if (!socketIp) throw new Error("Client IP unavailable");
  // Ignore forwarded headers unless the direct peer is a configured trusted ingress.
  const trustedCidrs = (process.env.PEPPERPOTTS_TRUSTED_PROXY_CIDRS || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!trustedCidrs.some(cidr => ipMatchesCidr(socketIp, cidr))) return socketIp;
  const chain = String(req.headers["x-forwarded-for"] || "").split(",").map(s => s.trim()).filter(Boolean);
  if (chain.length < trustedProxyHops) throw new Error("Trusted proxy chain is incomplete");
  const candidate = chain[Math.max(0, chain.length - trustedProxyHops) - 1] || socketIp;
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-fA-F:]+$/.test(candidate)) throw new Error("Invalid client IP");
  return candidate;
}

function ipMatchesCidr(ip: string, cidr: string): boolean {
  // Exact address matching intentionally keeps trust narrow without an IPv6/CIDR parser dependency.
  return ip === cidr;
}

export async function enforcePepperpottsLimit(store: SharedLimitStore, kind: PepperpottsLimitKind,
  identity: string, res: Response, now = Date.now): Promise<boolean> {
  const policy = policies[kind];
  try {
    const retry = await store.consume(`${kind}:${identity}`, policy.limit, now(), policy.windowMs);
    if (!retry) return true;
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Retry-After", String(retry));
    res.status(429).json({ error: "Too many requests. Please retry after the indicated delay." });
    return false;
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.status(503).json({ error: "This operation is temporarily unavailable." });
    return false;
  }
}
