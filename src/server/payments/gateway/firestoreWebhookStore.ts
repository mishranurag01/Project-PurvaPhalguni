/** Part B persistence only: never mounted as an endpoint or activated by an env flag. */
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type {
  GatewayEvent,
  PaymentIdentity,
  VerifiedGatewayPayment,
} from "./contracts";
import type { GatewayIdentityStore } from "./webhooks";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export class FirestoreGatewayWebhookStore implements GatewayIdentityStore {
  constructor(private db: Firestore) {}
  async identityFor(reference: {
    provider: string;
    sessionId: string;
  }): Promise<PaymentIdentity> {
    const session = await this.db
      .doc(
        "gatewayCheckoutSessions/" +
          hash(reference.provider + ":" + reference.sessionId),
      )
      .get();
    if (
      !session.exists ||
      session.get("provider") !== reference.provider ||
      session.get("sessionId") !== reference.sessionId
    )
      throw new Error("Unknown server checkout session.");
    return session.get("identity");
  }
  async processOnce(
    event: GatewayEvent,
    payment: VerifiedGatewayPayment,
  ): Promise<"applied" | "replayed"> {
    const ref = this.db.doc(
      "gatewayWebhookEvents/" +
        hash(event.reference.provider + ":" + event.eventId),
    );
    const digest = hash(
      JSON.stringify([
        event,
        payment.identity,
        payment.reference,
        payment.evidenceId,
      ]),
    );
    return this.db.runTransaction(async (tx) => {
      const attemptRef = this.db.doc(
        "bookingPaymentAttempts/" + payment.identity.bookingId,
      );
      const [prior, attempt] = await Promise.all([
        tx.get(ref),
        tx.get(attemptRef),
      ]);
      if (prior.exists) {
        if (prior.get("digest") !== digest)
          throw new Error("Webhook event replay conflict.");
        return "replayed";
      }
      if (
        !attempt.exists ||
        attempt.get("method") !== "gateway" ||
        attempt.get("attemptId") !== payment.identity.attemptId ||
        attempt.get("ownerUid") !== payment.identity.ownerUid ||
        attempt.get("amountPaise") !== payment.identity.amountPaise ||
        attempt.get("currency") !== payment.identity.currency ||
        attempt.get("idempotencyKey") !== payment.identity.idempotencyKey ||
        attempt.get("provider") !== event.reference.provider ||
        attempt.get("sessionId") !== event.reference.sessionId ||
        !["created", "pending"].includes(attempt.get("gatewayStatus"))
      )
        throw new Error("Gateway attempt binding or transition invalid.");
      const paymentRef = this.db.doc(
        "gatewayPaymentBindings/" +
          hash(event.reference.provider + ":" + payment.reference.paymentId),
      );
      const binding = await tx.get(paymentRef);
      if (
        binding.exists &&
        (binding.get("bookingId") !== payment.identity.bookingId ||
          binding.get("attemptId") !== payment.identity.attemptId)
      )
        throw new Error("Provider payment already bound to another booking.");
      tx.set(paymentRef, {
        bookingId: payment.identity.bookingId,
        attemptId: payment.identity.attemptId,
      });
      tx.create(ref, {
        digest,
        bookingId: payment.identity.bookingId,
        event,
        payment,
        processedAt: new Date().toISOString(),
      });
      tx.update(attemptRef, {
        gatewayStatus: "captured",
        verifiedCapture: payment,
      });
      // Future reviewed receipt/evidence integration is required. Never set bookings.paymentStatus here.
      return "applied";
    });
  }
}
