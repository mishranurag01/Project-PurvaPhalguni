/**
 * Firestore-backed store. Every state transition runs in a Firestore
 * transaction with update-time preconditions, so concurrency, replay and
 * out-of-order events resolve inside the database, not in Worker memory.
 */
import { FirestoreRest, type FirestoreSnapshot } from "../firestore";
import { requestPrice } from "../../../src/domain/bookingValidation";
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

const ORDER_COLLECTION = "paymentGatewayOrders";
const EVENT_COLLECTION = "paymentGatewayEvents";
const PAYMENT_COLLECTION = "paymentGatewayPayments";
const QUOTA_COLLECTION = "paymentQuota";

interface OrderFields {
  [key: string]: unknown;
}

function orderFromSnapshot(
  snapshot: FirestoreSnapshot | null,
): PaymentOrder | null {
  if (!snapshot) return null;
  const f = snapshot.fields as OrderFields;
  return {
    id: String(f.id),
    bookingId: String(f.bookingId),
    uid: String(f.uid),
    serviceId: String(f.serviceId ?? ""),
    providerReference: f.providerReference ? String(f.providerReference) : null,
    checkoutUrl: f.checkoutUrl ? String(f.checkoutUrl) : null,
    amountPaise: Number(f.amountPaise),
    currency: "INR",
    status: f.status as PaymentOrder["status"],
    environment: f.environment as PaymentOrder["environment"],
    idempotencyKey: String(f.idempotencyKey),
    bookingVersion: Number(f.bookingVersion),
    attempts: Number(f.attempts),
    failureReason: f.failureReason ? String(f.failureReason) : null,
    paymentReference: f.paymentReference ? String(f.paymentReference) : null,
    verifiedAt: f.verifiedAt ? String(f.verifiedAt) : null,
    verificationSource:
      (f.verificationSource as PaymentOrder["verificationSource"]) ?? null,
    createdAt: String(f.createdAt),
    updatedAt: String(f.updatedAt),
    expiresAt: String(f.expiresAt),
  };
}

function orderFields(order: PaymentOrder): OrderFields {
  return { ...order };
}

function isActiveStatus(value: unknown): boolean {
  return value === undefined || value === "active";
}

function midnightAfter(iso: string): number {
  const date = new Date(iso);
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
  );
}

export class FirestorePaymentStore implements PaymentStore {
  constructor(
    private readonly db: FirestoreRest,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async loadBookingContext(
    uid: string,
    bookingId: string,
  ): Promise<BookingContext | null> {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(bookingId)) return null;
    const [booking, profile, catalog] = await Promise.all([
      this.db.get(`bookings/${bookingId}`),
      this.db.get(`users/${uid}`),
      this.db.get("publicCatalog/vision"),
    ]);
    if (!booking || !profile) return null;
    if (
      booking.fields.clientId !== uid ||
      profile.fields.id !== uid ||
      profile.fields.role !== "client" ||
      !isActiveStatus(profile.fields.activeStatus)
    )
      return null;
    const b = booking.fields;
    const amount = b.amount;
    const snapshot = b.pricingSnapshot as Record<string, unknown> | undefined;
    if (
      !Number.isSafeInteger(amount) ||
      (amount as number) <= 0 ||
      (amount as number) > 99_999_999 ||
      b.currency !== "INR" ||
      snapshot?.source !== "publicCatalog/vision" ||
      snapshot?.amount !== amount ||
      snapshot?.currency !== "INR" ||
      typeof b.requestDigest !== "string" ||
      typeof b.createdAt !== "string" ||
      !Number.isFinite(Date.parse(b.createdAt))
    )
      return null;

    let catalogAmount: number;
    try {
      catalogAmount = requestPrice(
        String(b.serviceId),
        catalog?.fields.services,
      ).amount;
    } catch {
      return null;
    }
    if (catalogAmount !== amount) return null;

    const text = (value: unknown): string =>
      typeof value === "string" ? value.trim() : "";

    return {
      bookingId,
      uid,
      version: Number(b.version ?? 0),
      bookingStatus: String(b.status ?? ""),
      paymentStatus: String(b.paymentStatus ?? ""),
      amountPaise: (amount as number) * 100,
      currency: "INR",
      serviceId: String(b.serviceId),
      createdAt: b.createdAt as string,
      customer: {
        id: uid,
        name: (text(b.clientName) || text(profile.fields.name) || "Client").slice(
          0,
          100,
        ),
        email: text(b.clientEmail) || text(profile.fields.email) || null,
        phone: text(b.clientPhone) || text(profile.fields.phone),
      },
    };
  }

  async loadOrder(orderId: string): Promise<PaymentOrder | null> {
    return orderFromSnapshot(
      await this.db.get(`${ORDER_COLLECTION}/${orderId}`),
    );
  }

  async loadOrderByProviderReference(
    providerReference: string,
  ): Promise<PaymentOrder | null> {
    const evidence = await this.db.get(
      `${PAYMENT_COLLECTION}/${providerReference}`,
    );
    const orderId = evidence?.fields.gatewayOrderId;
    return typeof orderId === "string" ? this.loadOrder(orderId) : null;
  }

  async reserveOrder(input: ReserveOrderInput): Promise<Reservation> {
    const orderPath = `${ORDER_COLLECTION}/${input.orderId}`;
    const userQuotaPath = `${QUOTA_COLLECTION}/user_${input.booking.uid}_${input.quotaDate}`;
    const ipQuotaPath = `${QUOTA_COLLECTION}/ip_${input.clientKey}_${input.quotaDate}`;

    return this.db.runTransaction(async (tx) => {
      const existing = await tx.get(orderPath);
      if (existing) {
        const order = orderFromSnapshot(existing)!;
        if (
          order.bookingId === input.booking.bookingId &&
          order.uid === input.booking.uid &&
          order.idempotencyKey === input.idempotencyKey &&
          order.amountPaise === input.amountPaise &&
          order.environment === input.environment
        )
          return { order, replay: true };
        throw new StoreConflict(
          "unavailable",
          60,
          "Payment attempt ID collision.",
        );
      }

      const [userQuota, ipQuota] = await Promise.all([
        tx.get(userQuotaPath),
        tx.get(ipQuotaPath),
      ]);
      const userCount = Number(userQuota?.fields.count ?? 0);
      const ipCount = Number(ipQuota?.fields.count ?? 0);
      if (userCount >= input.quotas.perUserDaily)
        throw new StoreConflict(
          "user_quota",
          Math.max(
            1,
            Math.ceil(
              (midnightAfter(input.createdAt) - Date.parse(input.createdAt)) /
                1000,
            ),
          ),
          "Daily payment attempt limit reached. Try again tomorrow.",
        );
      if (ipCount >= input.quotas.perIpDaily)
        throw new StoreConflict(
          "ip_quota",
          Math.max(
            1,
            Math.ceil(
              (midnightAfter(input.createdAt) - Date.parse(input.createdAt)) /
                1000,
            ),
          ),
          "Too many payment attempts from this network. Try again tomorrow.",
        );
      const lastAttemptAt = userQuota?.fields.lastAttemptAt;
      if (userCount > 0 && typeof lastAttemptAt === "string") {
        const remaining =
          input.quotas.cooldownSeconds * 1000 -
          (Date.parse(input.createdAt) - Date.parse(lastAttemptAt));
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
      // One active order per booking: the reservation document is read and
      // written inside this transaction, so simultaneous requests for the
      // same booking cannot create two active orders.
      const reservationPath = `paymentGatewayBookingReservations/${input.booking.bookingId}`;
      const reservation = await tx.get(reservationPath);
      const reservedOrderId = String(reservation?.fields.orderId ?? "");
      if (reservation && reservedOrderId && reservedOrderId !== input.orderId) {
        const activeSnapshot = await tx.get(`${ORDER_COLLECTION}/${reservedOrderId}`);
        const active = activeSnapshot ? orderFromSnapshot(activeSnapshot) : null;
        if (
          active &&
          ["creating", "pending"].includes(active.status) &&
          active.uid === input.booking.uid &&
          active.environment === input.environment
        )
          return { order: active, replay: true };
      }

      tx.create(orderPath, orderFields(order));
      const reservationFields = {
        bookingId: input.booking.bookingId,
        orderId: input.orderId,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      };
      if (reservation)
        tx.update(reservationPath, reservationFields, reservation.updateTime);
      else tx.create(reservationPath, reservationFields);

      const quota = { count: userCount + 1, lastAttemptAt: input.createdAt, updatedAt: input.createdAt };
      if (userQuota) tx.update(userQuotaPath, quota, userQuota.updateTime);
      else
        tx.create(userQuotaPath, {
          uid: input.booking.uid,
          date: input.quotaDate,
          cooldownSeconds: input.quotas.cooldownSeconds,
          ...quota,
        });

      const ip = { count: ipCount + 1, updatedAt: input.createdAt };
      if (ipQuota) tx.update(ipQuotaPath, ip, ipQuota.updateTime);
      else
        tx.create(ipQuotaPath, { clientKey: input.clientKey, date: input.quotaDate, ...ip });

      return { order, replay: false };
    });
  }

  async attachCheckout(
    orderId: string,
    providerReference: string,
    checkoutUrl: string,
    now: string,
  ): Promise<PaymentOrder> {
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(`${ORDER_COLLECTION}/${orderId}`);
      if (!snapshot) throw new StoreConflict("unavailable", 5, "Payment attempt missing.");
      const order = orderFromSnapshot(snapshot)!;
      if (order.status === "paid") return order;
      if (order.providerReference)
        return order.providerReference === providerReference
          ? order
          : { ...order, checkoutUrl: order.checkoutUrl ?? checkoutUrl };
      const updated: PaymentOrder = {
        ...order,
        providerReference,
        checkoutUrl,
        status: "pending",
        updatedAt: now,
      };
      tx.update(`${ORDER_COLLECTION}/${orderId}`, orderFields(updated), snapshot.updateTime);
      tx.create(`${PAYMENT_COLLECTION}/${providerReference}`, {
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
      return updated;
    });
  }

  async failOrder(orderId: string, reason: string, now: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(`${ORDER_COLLECTION}/${orderId}`);
      if (!snapshot) return;
      const order = orderFromSnapshot(snapshot)!;
      if (order.status === "paid") return;
      tx.update(
        `${ORDER_COLLECTION}/${orderId}`,
        { status: "failed", failureReason: reason.slice(0, 200), updatedAt: now },
        snapshot.updateTime,
      );
    });
  }

  async settlePayment(input: SettleInput): Promise<SettleOutcome> {
    const orderPath = `${ORDER_COLLECTION}/${input.orderId}`;
    const eventPath = `${EVENT_COLLECTION}/${input.eventId}`;
    const evidencePath = `${PAYMENT_COLLECTION}/${input.providerReference}`;

    return this.db.runTransaction(async (tx): Promise<SettleOutcome> => {
      const [orderSnapshot, eventSnapshot] = await Promise.all([
        tx.get(orderPath),
        tx.get(eventPath),
      ]);
      if (!orderSnapshot) return { outcome: "rejected", reason: "unknown_order" };
      const order = orderFromSnapshot(orderSnapshot)!;

      if (eventSnapshot) {
        return String(eventSnapshot.fields.digest ?? "") === input.eventDigest &&
          order.status === "paid"
          ? { outcome: "already_settled", order }
          : { outcome: "rejected", reason: "event_replay_conflict" };
      }

      if (
        order.providerReference !== input.providerReference ||
        order.amountPaise !== input.amountPaise ||
        input.currency !== order.currency ||
        !input.paymentReference
      )
        return { outcome: "rejected", reason: "binding_mismatch" };

      if (order.status === "paid") {
        tx.create(eventPath, {
          eventId: input.eventId,
          digest: input.eventDigest,
          gatewayOrderId: order.id,
          source: input.source,
          outcome: "duplicate_after_settlement",
          receivedAt: input.verifiedAt,
          occurredAt: input.occurredAt,
        });
        return { outcome: "already_settled", order };
      }
      if (!["creating", "pending"].includes(order.status))
        return { outcome: "rejected", reason: `order_${order.status}` };

      const bookingSnapshot = await tx.get(`bookings/${order.bookingId}`);
      if (!bookingSnapshot)
        return { outcome: "rejected", reason: "booking_missing" };
      const booking = bookingSnapshot.fields;
      if (
        booking.clientId !== order.uid ||
        Math.round(Number(booking.amount) * 100) !== order.amountPaise ||
        booking.currency !== "INR"
      )
        return { outcome: "rejected", reason: "booking_amount_mismatch" };
      if (booking.serviceId !== order.serviceId)
        return { outcome: "rejected", reason: "booking_service_changed" };
      if (Number(booking.version ?? 0) !== order.bookingVersion)
        return { outcome: "rejected", reason: "booking_version_changed" };
      if (booking.status !== "pending_verification")
        return { outcome: "rejected", reason: "booking_not_payable" };
      if (booking.paymentStatus === "paid") {
        const existing = booking.paymentVerification as
          | Record<string, unknown>
          | undefined;
        if (existing?.gatewayOrderId === order.id)
          return { outcome: "already_settled", order };
        return { outcome: "rejected", reason: "booking_already_paid" };
      }
      if (booking.paymentStatus !== "pending")
        return { outcome: "rejected", reason: "booking_not_payable" };

      const evidenceSnapshot = await tx.get(evidencePath);
      if (
        evidenceSnapshot &&
        evidenceSnapshot.fields.paymentReference &&
        evidenceSnapshot.fields.paymentReference !== input.paymentReference
      )
        return { outcome: "rejected", reason: "payment_reference_conflict" };

      const verification = {
        method: "payment_gateway_verified",
        gatewayOrderId: order.id,
        providerReference: input.providerReference,
        paymentReference: input.paymentReference,
        amountPaise: order.amountPaise,
        currency: order.currency,
        source: input.source,
        verifiedAt: input.verifiedAt,
      };
      const settled: PaymentOrder = {
        ...order,
        status: "paid",
        paymentReference: input.paymentReference,
        verifiedAt: input.verifiedAt,
        verificationSource: input.source,
        updatedAt: input.verifiedAt,
      };
      tx.update(orderPath, orderFields(settled), orderSnapshot.updateTime);
      const bookingFields: Record<string, unknown> = {
        paymentStatus: "paid",
        paymentVerification: verification,
        paymentGatewayOrderId: order.id,
        version: Number(booking.version ?? 0) + 1,
        updatedAt: input.verifiedAt,
      };
      tx.update(`bookings/${order.bookingId}`, bookingFields, bookingSnapshot.updateTime);
      if (evidenceSnapshot)
        tx.update(evidencePath, {
          paymentReference: input.paymentReference,
          status: "paid",
          verifiedAt: input.verifiedAt,
        }, evidenceSnapshot.updateTime);
      else
        tx.create(evidencePath, {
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
      tx.create(eventPath, {
        eventId: input.eventId,
        digest: input.eventDigest,
        gatewayOrderId: order.id,
        source: input.source,
        outcome: "settled",
        receivedAt: input.verifiedAt,
        occurredAt: input.occurredAt,
      });
      return { outcome: "settled", order: settled };
    });
  }
}
