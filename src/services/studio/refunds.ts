import { auth } from "../firebase";
import type { RefundEligibility, RefundSummary } from "../../shared/refunds";

export class RefundError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function refundRequest<T>(path: string, body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new RefundError("Sign in to manage refunds.", 401);
  const token = await user.getIdToken();
  const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  const result = await fetch(base + "/api/bookings/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await result.json().catch(() => null);
  if (!result.ok)
    throw new RefundError(
      data?.error || "The refund request could not be completed. Try again.",
      result.status,
    );
  return data as T;
}

/** Cryptographically random operation ID so a retried submission is not a second refund. */
export function refundOperationId(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const loadRefundView = (bookingId: string) =>
  refundRequest<{ eligibility: RefundEligibility; refunds: RefundSummary[] }>(
    encodeURIComponent(bookingId) + "/refund",
  );

export const submitRefundRequest = (
  bookingId: string,
  amountPaise: number,
  reason: string,
  operationId: string,
) =>
  refundRequest<{ refundId: string; status: RefundSummary["status"] }>(
    encodeURIComponent(bookingId) + "/refunds",
    { amountPaise, reason, operationId },
  );

export const withdrawRefundRequest = (bookingId: string, refundId: string) =>
  refundRequest<{ refundId: string; status: RefundSummary["status"] }>(
    encodeURIComponent(bookingId) + "/refunds/" + encodeURIComponent(refundId) + "/cancel",
    {},
  );
