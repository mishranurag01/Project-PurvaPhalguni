/**
 * In-memory store used by the Worker tests. Operations are serialized through
 * one queue so concurrent requests behave like Firestore transactions.
 */
import { bookingContextFromDocs } from "./validate";
import {
  StoreConflict,
  type BookingContext,
  type PaymentOrder,
  type PaymentStore,
  type ReserveOrderInput,
  type Reservation,
  type SettleInput,
  type SettleOutcome,
} from "./types";

export interface MemoryStoreSeed {
  bookings?: Record<string, Record<string, unknown>>;
  profiles?: Record<string, Record<string, unknown>>;
  catalogServices?: unknown;
  orders?: Record<string, PaymentOrder>;
}

interface MemoryBooking {
  fields: Record<string, unknown>;
}

interface MemoryEvent {
  digest: string;
  outcome: string;
}

interface MemoryQuota {
  count: number;
  lastAttemptAt: string;
}

export class MemoryPaymentStore implements PaymentStore {
  readonly bookings = new Map<string, MemoryBooking>();
  readonly profiles = new Map<string, Record<string, unknown>>();
  readonly orders = new Map<string, PaymentOrder>();
  readonly events = new Map<string, MemoryEvent>();
  readonly evidence = new Map<string, Record<string, unknown>>();
  readonly quotas = new Map<string, MemoryQuota>();
  readonly activeOrders = new Map<string, string>();
  readonly calls: string[] = [];
  readonly now: () => string;
  catalogServices: unknown;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(seed: MemoryStoreSeed = {}, now = () => "2026-01-01T00:00:00.000Z") {
    this.now = now;
    for (const [id, fields] of Object.entries(seed.bookings ?? {}))
      this.bookings.set(id, { fields: { ...fields } });
    for (const [uid, profile] of Object.entries(seed.profiles ?? {}))
      this.profiles.set(uid, { ...profile });
    this.catalogServices = seed.catalogServices;
    for (const [id, order] of Object.entries(seed.orders ?? {}))
      this.orders.set(id, { ...order });
  }

  private locked<T>(work: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async loadBookingContext(
    uid: string,
    bookingId: string,
  ): Promise<BookingContext | null> {
    this.calls.push(`loadBooking:${bookingId}`);
    const booking = this.bookings.get(bookingId);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(bookingId) || !booking) return null;
    return bookingContextFromDocs(
      uid,
      bookingId,
      booking.fields,
      this.profiles.get(uid) ?? null,
      this.catalogServices,
    );
  }

  async loadOrder(orderId: string): Promise<PaymentOrder | null> {
    const order = this.orders.get(orderId);
    return order ? { ...order } : null;
  }

  async loadOrderByProviderReference(
    providerReference: string,
  ): Promise<PaymentOrder | null> {
    const evidence = this.evidence.get(providerReference);
    const orderId = evidence?.gatewayOrderId;
    return typeof orderId === "string"
      ? this.loadOrder(orderId as string)
      : null;
  }

  async reserveOrder(input: ReserveOrderInput): Promise<Reservation> {
    return this.locked(() => {
      const existing = this.orders.get(input.orderId);
      if (existing) {
        if (
          existing.bookingId === input.booking.bookingId &&
          existing.uid === input.booking.uid &&
          existing.idempotencyKey === input.idempotencyKey &&
          existing.amountPaise === input.amountPaise &&
          existing.environment === input.environment
        )
          return { order: { ...existing }, replay: true };
        throw new StoreConflict("unavailable", 60, "Payment attempt ID collision.");
      }
      const quotaKey = `user_${input.booking.uid}_${input.quotaDate}`;
      const ipKey = `ip_${input.clientKey}_${input.quotaDate}`;
      const userQuota = this.quotas.get(quotaKey) ?? {
        count: 0,
        lastAttemptAt: "",
      };
      const ipQuota = this.quotas.get(ipKey) ?? { count: 0, lastAttemptAt: "" };
      if (userQuota.count >= input.quotas.perUserDaily)
        throw new StoreConflict(
          "user_quota",
          3600,
          "Daily payment attempt limit reached. Try again tomorrow.",
        );
      if (ipQuota.count >= input.quotas.perIpDaily)
        throw new StoreConflict(
          "ip_quota",
          3600,
          "Too many payment attempts from this network. Try again tomorrow.",
        );
      if (userQuota.count > 0 && userQuota.lastAttemptAt) {
        const remaining =
          input.quotas.cooldownSeconds * 1000 -
          (Date.parse(input.createdAt) - Date.parse(userQuota.lastAttemptAt));
        if (remaining > 0)
          throw new StoreConflict(
            "cooldown",
            Math.ceil(remaining / 1000),
            "Please wait before starting another payment attempt.",
          );
      }
      const order: PaymentOrder = {
        id: input.orderId,
        bookingId: input.booking.bookingId,
        uid: input.booking.uid,
        serviceId: input.booking.serviceId,
        providerReference: null,
        checkoutUrl: null,
        amountPaise: input.amountPaise,
        currency: "INR",
        status: "creating",
        environment: input.environment,
        idempotencyKey: input.idempotencyKey,
        bookingVersion: input.booking.version,
        attempts: 1,
        failureReason: null,
        paymentReference: null,
        verifiedAt: null,
        verificationSource: null,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
        expiresAt: input.expiresAt,
      };
      // One active order per booking: a different idempotency key still
      // recovers the existing non-terminal order instead of creating another.
      const activeId = this.activeOrders.get(input.booking.bookingId);
      if (activeId && activeId !== input.orderId) {
        const active = this.orders.get(activeId);
        if (
          active &&
          ["creating", "pending"].includes(active.status) &&
          active.uid === input.booking.uid &&
          active.environment === input.environment
        )
          return { order: { ...active }, replay: true };
      }
      this.orders.set(order.id, order);
      this.activeOrders.set(input.booking.bookingId, order.id);
      this.quotas.set(quotaKey, {
        count: userQuota.count + 1,
        lastAttemptAt: input.createdAt,
      });
      this.quotas.set(ipKey, {
        count: ipQuota.count + 1,
        lastAttemptAt: input.createdAt,
      });
      return { order: { ...order }, replay: false };
    });
  }

  async attachCheckout(
    orderId: string,
    providerReference: string,
    checkoutUrl: string,
    now: string,
  ): Promise<PaymentOrder> {
    return this.locked(() => {
      const order = this.orders.get(orderId);
      if (!order) throw new StoreConflict("unavailable", 5, "Payment attempt missing.");
      if (order.status === "paid") return { ...order };
      if (order.providerReference) return { ...order };
      const updated: PaymentOrder = {
        ...order,
        providerReference,
        checkoutUrl,
        status: "pending",
        updatedAt: now,
      };
      this.orders.set(orderId, updated);
      this.evidence.set(providerReference, {
        providerReference,
        gatewayOrderId: orderId,
        bookingId: order.bookingId,
        uid: order.uid,
        amountPaise: order.amountPaise,
        currency: "INR",
        paymentReference: null,
        status: "pending",
        createdAt: now,
      });
      return { ...updated };
    });
  }

  async failOrder(orderId: string, reason: string, now: string): Promise<void> {
    return this.locked(() => {
      const order = this.orders.get(orderId);
      if (!order || order.status === "paid") return;
      this.orders.set(orderId, {
        ...order,
        status: "failed",
        failureReason: reason.slice(0, 200),
        updatedAt: now,
      });
    });
  }

  async settlePayment(input: SettleInput): Promise<SettleOutcome> {
    return this.locked(() => {
      const order = this.orders.get(input.orderId);
      if (!order) return { outcome: "rejected", reason: "unknown_order" };
      const event = this.events.get(input.eventId);
      if (event)
        return event.digest === input.eventDigest && order.status === "paid"
          ? { outcome: "already_settled", order: { ...order } }
          : { outcome: "rejected", reason: "event_replay_conflict" };
      if (
        order.providerReference !== input.providerReference ||
        order.amountPaise !== input.amountPaise ||
        order.currency !== input.currency
      )
        return { outcome: "rejected", reason: "binding_mismatch" };
      if (order.status === "paid") {
        this.events.set(input.eventId, {
          digest: input.eventDigest,
          outcome: "duplicate_after_settlement",
        });
        return { outcome: "already_settled", order: { ...order } };
      }
      if (!["creating", "pending"].includes(order.status))
        return { outcome: "rejected", reason: `order_${order.status}` };
      const booking = this.bookings.get(order.bookingId);
      if (!booking) return { outcome: "rejected", reason: "booking_missing" };
      const fields = booking.fields;
      if (
        fields.clientId !== order.uid ||
        Math.round(Number(fields.amount) * 100) !== order.amountPaise ||
        fields.currency !== "INR"
      )
        return { outcome: "rejected", reason: "booking_amount_mismatch" };
      if (fields.serviceId !== order.serviceId)
        return { outcome: "rejected", reason: "booking_service_changed" };
      if (Number(fields.version ?? 0) !== order.bookingVersion)
        return { outcome: "rejected", reason: "booking_version_changed" };
      if (fields.status !== "pending_verification")
        return { outcome: "rejected", reason: "booking_not_payable" };
      if (fields.paymentStatus === "paid") {
        const existing = fields.paymentVerification as
          | Record<string, unknown>
          | undefined;
        if (existing?.gatewayOrderId === order.id)
          return { outcome: "already_settled", order: { ...order } };
        return { outcome: "rejected", reason: "booking_already_paid" };
      }
      if (fields.paymentStatus !== "pending")
        return { outcome: "rejected", reason: "booking_not_payable" };

      const evidence = this.evidence.get(input.providerReference);
      if (
        evidence?.paymentReference &&
        evidence.paymentReference !== input.paymentReference
      )
        return { outcome: "rejected", reason: "payment_reference_conflict" };

      const settled: PaymentOrder = {
        ...order,
        status: "paid",
        paymentReference: input.paymentReference,
        verifiedAt: input.verifiedAt,
        verificationSource: input.source,
        updatedAt: input.verifiedAt,
      };
      this.orders.set(order.id, settled);
      booking.fields = {
        ...fields,
        paymentStatus: "paid",
        paymentVerification: {
          method: "payment_gateway_verified",
          gatewayOrderId: order.id,
          providerReference: input.providerReference,
          paymentReference: input.paymentReference,
          amountPaise: order.amountPaise,
          currency: order.currency,
          source: input.source,
          verifiedAt: input.verifiedAt,
        },
        paymentGatewayOrderId: order.id,
        version: Number(fields.version ?? 0) + 1,
        updatedAt: input.verifiedAt,
      };
      this.evidence.set(input.providerReference, {
        providerReference: input.providerReference,
        gatewayOrderId: order.id,
        bookingId: order.bookingId,
        uid: order.uid,
        amountPaise: order.amountPaise,
        currency: "INR",
        paymentReference: input.paymentReference,
        status: "paid",
        createdAt: input.verifiedAt,
      });
      this.events.set(input.eventId, {
        digest: input.eventDigest,
        outcome: "settled",
      });
      return { outcome: "settled", order: settled };
    });
  }
}
