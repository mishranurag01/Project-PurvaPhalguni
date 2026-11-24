import { receiptEnvironmentValue } from './receiptEnvironment';
import { LEGACY_RATE_LIMIT_COLLECTION } from '../../packages/receipts/receipt-legacy-compatibility.mjs';
import { createHmac } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { Request, Response } from "express";

export type ReceiptLimitKind = "verification" | "pdf";
export type SharedLimitStore = { consume(key: string, limit: number, now: number, windowMs: number): Promise<number> };
const policies: Record<ReceiptLimitKind, { limit: number; windowMs: number }> = {
  verification: { limit: 15, windowMs: 60_000 },
  pdf: { limit: 3, windowMs: 60_000 },
};

/** Firestore transaction backed rolling-window counter. Stores only keyed digests. */
export function createFirestoreReceiptLimitStore(db: Firestore, keySecret: string, now = Date.now): SharedLimitStore {
  if (!db?.doc || !db.runTransaction || keySecret.length < 32) throw new Error("Shared receipt limiter configuration is incomplete");
  return {
    consume: async (key, limit, _requestedNow, windowMs) => {
      const id = createHmac("sha256", keySecret).update(key).digest("hex");
      const ref = db.doc(`${LEGACY_RATE_LIMIT_COLLECTION}/${id}`);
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
  const trustedPeers = (receiptEnvironmentValue(process.env, 'RECEIPT_TRUSTED_PROXY_PEERS') || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!trustedPeers.length) return socketIp;
  if (!trustedPeers.includes(socketIp)) throw new Error("Untrusted proxy peer");
  const chain = String(req.headers["x-forwarded-for"] || "").split(",").map(s => s.trim()).filter(Boolean);
  if (chain.length < trustedProxyHops || trustedProxyHops < 1) throw new Error("Trusted proxy chain is incomplete");
  const candidate = chain[Math.max(0, chain.length - trustedProxyHops)];
  if (!candidate || !isIp(candidate)) throw new Error("Invalid client IP");
  return candidate;
}

function isIp(value: string) { return /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-fA-F:]+$/.test(value); }

export async function enforceReceiptLimit(store: SharedLimitStore, kind: ReceiptLimitKind,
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
