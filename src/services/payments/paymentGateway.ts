/**
 * Browser client for the dedicated payment gateway Worker. It never sees
 * provider credentials and never marks a booking paid: only the Worker's
 * verified session state is displayed.
 */
import { auth } from "../firebase";

function gatewayBase(): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_PAYMENT_GATEWAY_URL || "").replace(/\/$/, "");
}

export type GatewaySessionStatus =
  | "pending"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired";

export interface GatewaySession {
  orderId: string;
  status: GatewaySessionStatus;
  amountPaise: number;
  currency: "INR";
  checkoutUrl: string | null;
  expiresAt: string;
  verifiedAt: string | null;
}

export class PaymentGatewayClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "PaymentGatewayClientError";
  }
}

export function paymentGatewayConfigured(): boolean {
  return /^https:\/\/[^/\s]+(?:\/[^/\s]+)*$/.test(gatewayBase());
}

async function authorizedFetch<T>(path: string, init: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new PaymentGatewayClientError("Sign in to pay online.", 401);
  const response = await fetch(`${gatewayBase()}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      authorization: `Bearer ${await user.getIdToken()}`,
    },
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  } & Record<string, unknown>;
  if (!response.ok)
    throw new PaymentGatewayClientError(
      body.error?.message ?? "Online payment is temporarily unavailable.",
      response.status,
      body.error?.code,
    );
  return body as T;
}

/**
 * The idempotency key is persisted per booking so retries, page reloads and
 * interrupted checkouts reuse the same key instead of minting a second order.
 */
const IDEM_PREFIX = "pf_gateway_idem:";
const ORDER_PREFIX = "pf_gateway_order:";
function storedIdempotencyKey(bookingId: string): string {
  try {
    const existing = sessionStorage.getItem(IDEM_PREFIX + bookingId);
    if (existing && /^[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing;
  } catch {
    /* storage disabled */
  }
  const key = crypto.randomUUID().replace(/-/g, "").slice(0, 40);
  try {
    sessionStorage.setItem(IDEM_PREFIX + bookingId, key);
  } catch {
    /* storage disabled */
  }
  return key;
}

/**
 * A terminal session can never be reused, so the stored key is dropped and
 * the next attempt starts a brand-new order. Non-terminal sessions keep it.
 */
export function forgetIdempotencyKey(bookingId: string): void {
  try {
    sessionStorage.removeItem(IDEM_PREFIX + bookingId);
  } catch {
    /* storage disabled */
  }
  try {
    sessionStorage.removeItem(ORDER_PREFIX + bookingId);
  } catch {
    /* storage disabled */
  }
}

export function rememberGatewayOrder(bookingId: string, orderId: string): void {
  try {
    sessionStorage.setItem(ORDER_PREFIX + bookingId, orderId);
  } catch {
    /* storage disabled */
  }
}

export function rememberedGatewayOrder(bookingId: string): string {
  try {
    const orderId = sessionStorage.getItem(ORDER_PREFIX + bookingId) || "";
    return /^pg_[A-Za-z0-9_-]{16,64}$/.test(orderId) ? orderId : "";
  } catch {
    return "";
  }
}

export function isTerminalSession(status: string): boolean {
  return ["failed", "cancelled", "expired"].includes(status);
}

export async function startGatewayCheckout(
  bookingId: string,
): Promise<GatewaySession> {
  const idempotencyKey = storedIdempotencyKey(bookingId);
  return authorizedFetch<GatewaySession>("/v1/payment-sessions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify({ bookingId }),
  });
}

export async function gatewaySession(orderId: string): Promise<GatewaySession> {
  return authorizedFetch<GatewaySession>(
    `/v1/payment-sessions/${encodeURIComponent(orderId)}`,
    { method: "GET" },
  );
}

export async function verifyGatewaySession(
  orderId: string,
): Promise<GatewaySession> {
  return authorizedFetch<GatewaySession>(
    `/v1/payment-sessions/${encodeURIComponent(orderId)}/verify`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    },
  );
}
