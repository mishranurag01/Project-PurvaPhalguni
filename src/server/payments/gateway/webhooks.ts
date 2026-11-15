import { createHash } from "node:crypto";
import type {
  GatewayAdapter,
  GatewayWebhookStore,
  PaymentIdentity,
  VerifiedGatewayPayment,
} from "./contracts";
export interface GatewayIdentityStore extends GatewayWebhookStore {
  /** Resolve only persisted, server-created checkout bindings, never webhook amounts. */
  identityFor(reference: {
    provider: string;
    sessionId: string;
  }): Promise<PaymentIdentity>;
}
export function assertPaymentBinding(
  expected: PaymentIdentity,
  actual: VerifiedGatewayPayment,
) {
  if (
    !Number.isSafeInteger(expected.amountPaise) ||
    expected.amountPaise <= 0 ||
    expected.currency !== "INR" ||
    !expected.bookingId ||
    !expected.attemptId ||
    !expected.ownerUid ||
    !expected.idempotencyKey
  )
    throw new Error("Invalid server payment identity.");
  for (const key of [
    "bookingId",
    "attemptId",
    "ownerUid",
    "amountPaise",
    "currency",
    "idempotencyKey",
  ] as const)
    if (expected[key] !== actual.identity[key])
      throw new Error("Gateway payment binding mismatch.");
  if (
    actual.status !== "captured" ||
    !actual.evidenceId ||
    !actual.reference.paymentId ||
    !Number.isFinite(Date.parse(actual.verifiedAt))
  )
    throw new Error("Independent captured-payment evidence required.");
}
/** Disabled in production until a reviewed adapter and atomic store are supplied. */
export async function processGatewayWebhook(
  adapter: GatewayAdapter,
  store: GatewayIdentityStore,
  raw: Uint8Array,
  headers: Readonly<Record<string, string>>,
) {
  if (
    !adapter.configured ||
    !(await adapter.verifyWebhookSignature(raw, headers))
  )
    throw new Error("Gateway unavailable or webhook signature invalid.");
  const event = await adapter.parseVerifiedWebhook(raw);
  if (
    !/^[a-zA-Z0-9_-]{1,128}$/.test(event.eventId) ||
    event.rawBodySha256 !== createHash("sha256").update(raw).digest("hex")
  )
    throw new Error("Invalid verified event.");
  // Failure/cancellation/refund transitions require their own reviewed lifecycle processor.
  if (event.status !== "captured")
    throw new Error("Gateway event transition is not enabled.");
  const identity = await store.identityFor(event.reference);
  const payment = await adapter.verifyPayment(identity, event.reference);
  assertPaymentBinding(identity, payment);
  if (
    payment.reference.provider !== event.reference.provider ||
    payment.reference.sessionId !== event.reference.sessionId ||
    payment.reference.paymentId !== event.reference.paymentId
  )
    throw new Error("Provider reference mismatch.");
  return store.processOnce(event, payment);
}
