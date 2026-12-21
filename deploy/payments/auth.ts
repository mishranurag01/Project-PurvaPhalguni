/**
 * Firebase ID token verification with Web Crypto. Signing keys are fetched
 * from the public JWK endpoint and cached until the cache header expires.
 */
import { PaymentGatewayError } from "./errors";
import { fromBase64Url, timingSafeEqualHex, utf8 } from "./crypto";

const JWK_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

interface CachedKeys {
  keys: Map<string, JsonWebKey>;
  expiresAt: number;
}

export interface TokenVerifierOptions {
  projectId: string;
  fetch: typeof fetch;
  clock?: () => number;
}

const keyCache = new Map<string, CachedKeys>();

function decodeSegment(segment: string): Record<string, unknown> {
  try {
    return JSON.parse(
      new TextDecoder().decode(fromBase64Url(segment)),
    ) as Record<string, unknown>;
  } catch {
    throw new PaymentGatewayError(401, "unauthenticated", "Sign in to continue.");
  }
}

async function signingKey(
  kid: string,
  options: TokenVerifierOptions,
): Promise<CryptoKey> {
  const now = (options.clock ?? (() => Date.now()))();
  let cached = keyCache.get(options.projectId);
  if (!cached || cached.expiresAt <= now) {
    const fetchImpl = options.fetch.bind(globalThis);
    const response = await fetchImpl(JWK_URL, {
      headers: { accept: "application/json" },
    });
    if (!response.ok)
      throw new PaymentGatewayError(
        503,
        "auth_unavailable",
        "Sign-in verification is temporarily unavailable.",
        5,
      );
    const body = (await response.json()) as { keys?: JsonWebKey[] };
    if (!Array.isArray(body.keys) || body.keys.length === 0)
      throw new PaymentGatewayError(
        503,
        "auth_unavailable",
        "Sign-in verification is temporarily unavailable.",
        5,
      );
    const maxAge = Number(
      /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1] ??
        300,
    );
    cached = {
      keys: new Map(
        body.keys.map((key) => [
          String((key as JsonWebKey & { kid?: string }).kid),
          key,
        ]),
      ),
      expiresAt: now + Math.min(Math.max(maxAge, 60), 3600) * 1000,
    };
    keyCache.set(options.projectId, cached);
  }
  const jwk = cached.keys.get(kid);
  if (!jwk)
    throw new PaymentGatewayError(401, "unauthenticated", "Sign in to continue.");
  return crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

/** Returns the authenticated uid or throws a 401 PaymentGatewayError. */
export async function verifyFirebaseIdToken(
  token: string | undefined,
  options: TokenVerifierOptions,
): Promise<string> {
  const reject = () =>
    new PaymentGatewayError(401, "unauthenticated", "Sign in to continue.");
  if (!token) throw reject();
  const parts = token.split(".");
  if (parts.length !== 3) throw reject();
  const header = decodeSegment(parts[0]);
  const payload = decodeSegment(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw reject();

  const now = Math.floor(
    (options.clock ?? (() => Date.now()))() / 1000,
  );
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  const iat = typeof payload.iat === "number" ? payload.iat : 0;
  if (exp <= now + 5 || iat > now + 60) throw reject();
  if (payload.aud !== options.projectId) throw reject();
  if (payload.iss !== `https://securetoken.google.com/${options.projectId}`)
    throw reject();
  if (typeof payload.sub !== "string" || payload.sub.length < 1 || payload.sub.length > 128)
    throw reject();
  if (payload.user_id !== undefined && payload.user_id !== payload.sub)
    throw reject();
  if (
    typeof payload.auth_time !== "number" ||
    payload.auth_time > now + 60
  )
    throw reject();

  const key = await signingKey(header.kid, options);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    fromBase64Url(parts[2]),
    utf8(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw reject();
  return payload.sub;
}

/**
 * Signature comparison helper kept here so token and webhook checks share one
 * constant-time implementation.
 */
export { timingSafeEqualHex };
