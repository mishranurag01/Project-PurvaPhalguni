/**
 * Payment-critical operations. Everything that decides whether money moved
 * lives here: provider-specific checkout is behind the adapter, durable state
 * behind the store, and the browser never supplies a trusted amount, status or
 * payment reference.
 */
import { PaymentGatewayError, conflict, notFound } from "./errors";
import { sha256Base64Url, sha256Hex } from "./crypto";
import { requestPrice } from "../../src/domain/bookingValidation";
import type { PaymentGatewayConfig } from "./config";
import type { PaymentProviderAdapter, ProviderCheckout } from "./provider/types";
import type { PaymentOrder, PaymentStore } from "./store/types";
import { StoreConflict } from "./store/types";

const IDEMPOTENCY = /^[A-Za-z0-9_-]{16,80}$/;
const BOOKING_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface ServiceDeps {
  config: PaymentGatewayConfig;
  store: PaymentStore;
  provider: PaymentProviderAdapter;
  now?: () => Date;
}

export type SessionStatus =
  | "pending"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired";

export interface PaymentSessionView {
  orderId: string;
  status: SessionStatus;
  amountPaise: number;
  currency: "INR";
  checkoutUrl: string | null;
  expiresAt: string;
  verifiedAt: string | null;
}

export interface InitiateInput {
  uid: string;
  bookingId: string;
  idempotencyKey: string;
  clientKey: string;
}

function sessionStatus(order: PaymentOrder, now: Date): SessionStatus {
  if (order.status === "paid") return "paid";
  if (order.status === "failed") return "failed";
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "expired") return "expired";
  if (Date.parse(order.expiresAt) <= now.getTime()) return "expired";
  return "pending";
}

export function sessionView(
  order: PaymentOrder,
  now: Date,
): PaymentSessionView {
  const status = sessionStatus(order, now);
  return {
    orderId: order.id,
    status,
    amountPaise: order.amountPaise,
    currency: "INR",
    checkoutUrl: status === "pending" ? order.checkoutUrl : null,
    expiresAt: order.expiresAt,
    verifiedAt: order.verifiedAt,
  };
}

async function orderIdFor(
  uid: string,
  bookingId: string,
  idempotencyKey: string,
): Promise<string> {
  const digest = await sha256Base64Url(
    `${uid}\u0000${bookingId}\u0000${idempotencyKey}`,
  );
  return `pg_${digest.slice(0, 32)}`;
}

function quotaDateFor(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** Preserve the booking recovery reference when Cashfree redirects back. */
function paymentReturnUrl(baseUrl: string, bookingId: string, orderId: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("booking", bookingId);
  url.searchParams.set("paymentOrder", orderId);
  return url.toString();
}

export class PaymentGatewayService {
  private readonly now: () => Date;

  constructor(private readonly deps: ServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async initiate(input: InitiateInput): Promise<PaymentSessionView> {
    const { config, store, provider } = this.deps;
    if (!IDEMPOTENCY.test(input.idempotencyKey))
      throw new PaymentGatewayError(
        400,
        "invalid_request",
        "A valid Idempotency-Key header is required.",
      );
    if (!BOOKING_ID.test(input.bookingId))
      throw new PaymentGatewayError(400, "invalid_request", "Invalid booking.");

    const booking = await store.loadBookingContext(input.uid, input.bookingId);
    if (!booking) throw notFound();
    if (booking.bookingStatus !== "pending_verification")
      throw conflict("This booking is not awaiting payment.");
    if (booking.paymentStatus === "paid")
      throw conflict("This booking is already paid.");
    if (booking.paymentStatus !== "pending")
      throw conflict("This booking cannot be paid online.");
    if (booking.amountPaise > config.limits.maxAmountPaise)
      throw conflict("This amount requires administrator assistance.");

    const now = this.now();
    const orderId = await orderIdFor(
      input.uid,
      input.bookingId,
      input.idempotencyKey,
    );
    let reserved;
    try {
      reserved = await store.reserveOrder({
        orderId,
        booking,
        idempotencyKey: input.idempotencyKey,
        environment: config.environment,
        amountPaise: booking.amountPaise,
        currency: "INR",
        createdAt: now.toISOString(),
        expiresAt: new Date(
          now.getTime() + config.limits.orderTtlMinutes * 60_000,
        ).toISOString(),
        quotas: {
          cooldownSeconds: config.limits.cooldownSeconds,
          perUserDaily: config.limits.perUserDaily,
          perIpDaily: config.limits.perIpDaily,
        },
        quotaDate: quotaDateFor(now),
        clientKey: input.clientKey,
      });
    } catch (error) {
      if (error instanceof StoreConflict)
        throw new PaymentGatewayError(
          error.code === "cooldown" ? 429 : 429,
          error.code === "cooldown" ? "cooldown" : error.code,
          error.message,
          error.retryAfter,
        );
      throw error;
    }

    if (reserved.replay) {
      if (reserved.order.status === "paid" || reserved.order.checkoutUrl)
        return sessionView(reserved.order, now);
      const initializationAge =
        now.getTime() - Date.parse(reserved.order.updatedAt);
      if (initializationAge < 120_000)
        throw new PaymentGatewayError(
          409,
          "initializing",
          "Payment setup is still in progress. Retry shortly.",
          2,
        );
    }

    let checkout: ProviderCheckout;
    try {
      checkout = await provider.createCheckout({
        orderId: reserved.order.id,
        bookingId: reserved.order.bookingId,
        amountPaise: reserved.order.amountPaise,
        currency: "INR",
        expiresAt: reserved.order.expiresAt,
        returnUrl: paymentReturnUrl(
          config.checkoutReturnUrl,
          reserved.order.bookingId,
          reserved.order.id,
        ),
        customer: booking.customer,
      });
    } catch (error) {
      await store.failOrder(
        reserved.order.id,
        error instanceof PaymentGatewayError ? error.code : "provider_error",
        this.now().toISOString(),
      );
      throw error;
    }
    if (
      checkout.amountPaise !== reserved.order.amountPaise ||
      checkout.currency !== reserved.order.currency
    ) {
      await store.failOrder(
        reserved.order.id,
        "provider_amount_mismatch",
        this.now().toISOString(),
      );
      throw new PaymentGatewayError(
        502,
        "provider_mismatch",
        "The payment provider returned a mismatched amount.",
      );
    }
    const order = await store.attachCheckout(
      reserved.order.id,
      checkout.providerReference,
      checkout.checkoutUrl,
      this.now().toISOString(),
    );
    return sessionView(order, this.now());
  }

  private async ownedOrder(uid: string, orderId: string): Promise<PaymentOrder> {
    if (!/^pg_[A-Za-z0-9_-]{16,64}$/.test(orderId)) throw notFound();
    const order = await this.deps.store.loadOrder(orderId);
    if (!order || order.uid !== uid) throw notFound();
    return order;
  }

  async status(uid: string, orderId: string): Promise<PaymentSessionView> {
    const order = await this.ownedOrder(uid, orderId);
    return sessionView(order, this.now());
  }

  async verify(uid: string, orderId: string): Promise<PaymentSessionView> {
    const order = await this.ownedOrder(uid, orderId);
    if (order.status === "paid") return sessionView(order, this.now());
    const booking = await this.deps.store.loadBookingContext(
      uid,
      order.bookingId,
    );
    if (!booking) throw notFound();
    if (!order.providerReference)
      throw conflict("Payment has not been initialized. Start payment again.");
    const checkout = await this.verifiedCheckout(order);
    if (checkout.status !== "paid")
      return sessionView(
        {
          ...order,
          status:
            checkout.status === "pending"
              ? order.status
              : checkout.status === "cancelled" || checkout.status === "expired"
                ? checkout.status
                : "failed",
        },
        this.now(),
      );
    const outcome = await this.deps.store.settlePayment({
      orderId: order.id,
      providerReference: checkout.providerReference,
      paymentReference: checkout.paymentReference!,
      amountPaise: checkout.amountPaise,
      currency: checkout.currency,
      source: "verify",
      eventId: `verify_${await sha256Hex(order.id + checkout.paymentReference!)}`,
      eventDigest: await sha256Hex(
        `${order.id}:${checkout.paymentReference}:${checkout.amountPaise}`,
      ),
      occurredAt: this.now().toISOString(),
      verifiedAt: this.now().toISOString(),
    });
    if (outcome.outcome === "rejected")
      throw conflict("Payment could not be verified for this booking.");
    return sessionView(outcome.order, this.now());
  }

  private async verifiedCheckout(order: PaymentOrder): Promise<ProviderCheckout> {
    const checkout = await this.deps.provider.fetchCheckout(
      order.providerReference!,
    );
    if (
      checkout.providerReference !== order.providerReference ||
      checkout.amountPaise !== order.amountPaise ||
      checkout.currency !== order.currency ||
      (checkout.status === "paid" && !checkout.paymentReference)
    )
      throw conflict(
        "The provider payment does not match this booking. Contact support.",
      );
    return checkout;
  }

  async webhook(rawBody: string, headers: Headers): Promise<{ received: true }> {
    const event = await this.deps.provider.readWebhook(rawBody, headers);
    if (event.kind !== "paid" || !event.providerReference) {
      if (event.kind === "failed" && event.providerReference) {
        const pending = await this.deps.store.loadOrderByProviderReference(
          event.providerReference,
        );
        if (pending && pending.status === "pending")
          await this.deps.store.failOrder(
            pending.id,
            "provider_reported_failure",
            this.now().toISOString(),
          );
      }
      return { received: true };
    }
    const order = await this.deps.store.loadOrderByProviderReference(
      event.providerReference,
    );
    if (!order) return { received: true };

    const checkout = await this.verifiedCheckout(order);
    if (checkout.status !== "paid") return { received: true };
    const outcome = await this.deps.store.settlePayment({
      orderId: order.id,
      providerReference: checkout.providerReference,
      paymentReference: checkout.paymentReference!,
      amountPaise: checkout.amountPaise,
      currency: checkout.currency,
      source: "webhook",
      eventId: event.eventId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 128),
      eventDigest: event.eventDigest,
      occurredAt: event.occurredAt,
      verifiedAt: this.now().toISOString(),
    });
    if (outcome.outcome === "rejected")
      throw new PaymentGatewayError(
        400,
        "webhook_rejected",
        `Webhook not applied: ${outcome.reason}.`,
      );
    return { received: true };
  }
}

/** Shared catalog lookup used by tests and future adapters. */
export function catalogAmount(
  serviceId: string,
  services: unknown,
): number | null {
  try {
    return requestPrice(serviceId, services).amount;
  } catch {
    return null;
  }
}
