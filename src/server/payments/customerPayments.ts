import { randomBytes } from "node:crypto";
/**
 * Client payment view. Payment state is read from records written only by
 * trusted server-side verification (the payment Worker and administrator
 * reconciliation). The browser can read this view and never change it.
 */
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { isActiveStatus } from "../../shared/accountStatus";
import type {
  BookingPaymentView,
  PaymentGatewayOrderStatus,
} from "../../shared/bookingPayment";
import { evidenceId } from "../manualReconciliation";
import {
  gatewayReceiptFromEvidence,
  receiptFromEvidence,
} from "../paymentReceipt";
import { RequestError } from "../bookingValidation";
const validId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const GATEWAY_STATUSES: PaymentGatewayOrderStatus[] = [
  "creating",
  "pending",
  "paid",
  "failed",
  "expired",
];
async function owner(db: Firestore, tx: Transaction, uid: string, id: string) {
  if (!validId(id)) throw new RequestError(404, "Booking unavailable.");
  const [booking, profile] = await Promise.all([
    tx.get(db.doc("bookings/" + id)),
    tx.get(db.doc("users/" + uid)),
  ]);
  if (
    !booking.exists ||
    booking.get("clientId") !== uid ||
    !profile.exists ||
    profile.get("id") !== uid ||
    profile.get("role") !== "client" ||
    !isActiveStatus(profile.get("activeStatus"))
  )
    throw new RequestError(404, "Booking unavailable.");
  const b = booking.data()!;
  if (
    !Number.isSafeInteger(b.amount) ||
    b.amount < 0 ||
    b.amount > 99999999 ||
    b.currency !== "INR" ||
    b.pricingSnapshot?.source !== "publicCatalog/vision" ||
    b.pricingSnapshot?.amount !== b.amount ||
    b.pricingSnapshot?.currency !== "INR" ||
    typeof b.requestDigest !== "string"
  )
    throw new RequestError(
      409,
      "This booking needs administrator pricing review.",
    );
  if (!Number.isFinite(Date.parse(b.createdAt)))
    throw new RequestError(
      409,
      "Booking creation date needs administrator review.",
    );
  return { booking, b, profile };
}
/** Intake replay may map a preallocated request key to an already-existing equivalent booking. */
export async function canonicalPaymentBooking(
  db: Firestore,
  id: string,
): Promise<string> {
  if (!validId(id)) throw new RequestError(404, "Booking unavailable.");
  const key = await db.doc("bookingRequestKeys/" + id).get();
  const canonical = key.exists ? key.get("bookingId") : id;
  if (typeof canonical !== "string" || !validId(canonical))
    throw new RequestError(404, "Booking unavailable.");
  return canonical; // Owner authorization is always rechecked on the canonical record before returning data.
}
/** Assign a stable short reference to legacy bookings on first authenticated payment access. */
export async function ensurePublicReference(db: Firestore, uid: string, id: string) {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = Array.from(randomBytes(8), byte => alphabet[byte & 31]).join("");
    const bookingRef = db.doc("bookings/" + id);
    const reference = "PF" + new Date().getUTCFullYear().toString().slice(-2) + "-" + suffix;
    const indexRef = db.doc("bookingPublicReferences/" + reference);
    const outcome = await db.runTransaction(async tx => {
      const { b } = await owner(db, tx, uid, id);
      if (typeof b.publicReference === "string" && /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/.test(b.publicReference)) {
        const existingRef=db.doc("bookingPublicReferences/"+b.publicReference);
        const existing=await tx.get(existingRef);
        if (existing.exists && existing.get("bookingId")!==id)
          throw new RequestError(409,"Booking reference needs administrator review.");
        if (!existing.exists) tx.create(existingRef,{bookingId:id,createdAt:new Date().toISOString()});
        return "existing";
      }
      const index = await tx.get(indexRef);
      if (index.exists) return "collision";
      tx.create(indexRef, { bookingId: id, createdAt: new Date().toISOString() });
      tx.update(bookingRef, { publicReference: reference });
      return "created";
    });
    if (outcome !== "collision") return;
  }
  throw new RequestError(503, "Booking reference temporarily unavailable. Please retry.");
}
/** The Worker keeps one reservation per booking; reading it never changes payment state. */
async function gatewayOrder(db: Firestore, tx: Transaction, bookingId: string) {
  const reservation = await tx.get(
    db.doc("paymentGatewayBookingReservations/" + bookingId),
  );
  const orderId = reservation.exists ? reservation.get("orderId") : null;
  if (typeof orderId !== "string" || !validId(orderId))
    return { view: null, order: undefined };
  const order = await tx.get(db.doc("paymentGatewayOrders/" + orderId));
  if (!order.exists || order.get("bookingId") !== bookingId)
    return { view: null, order: undefined };
  const status = order.get("status");
  return {
    view: {
      orderId,
      status: (GATEWAY_STATUSES.includes(status)
        ? status
        : "pending") as PaymentGatewayOrderStatus,
      updatedAt:
        typeof order.get("updatedAt") === "string"
          ? (order.get("updatedAt") as string)
          : null,
    },
    order: { id: orderId, ...(order.data() as Record<string, any>) },
  };
}
export async function customerPayment(
  db: Firestore,
  uid: string,
  id: string,
): Promise<BookingPaymentView> {
  await ensurePublicReference(db, uid, id);
  return db.runTransaction(async tx => {
    const { b } = await owner(db, tx, uid, id);
    const claim = await tx.get(db.doc("manualPaymentClaims/" + id));
    const bankId = b.paymentVerification?.bankTransactionId;
    const bank =
      typeof bankId === "string" && /^[a-f0-9]{64}$/.test(bankId)
        ? await tx.get(db.doc("bankTransactions/" + bankId))
        : null;
    const expiresAt =
      b.paymentExpiresAt ||
      new Date(Date.parse(b.createdAt) + 30 * 86400000).toISOString();
    if (!Number.isFinite(Date.parse(expiresAt)))
      throw new RequestError(409, "Payment deadline requires administrator review.");
    const { view: gateway, order } = await gatewayOrder(db, tx, id);
    const verification = b.paymentVerification;
    const method =
      typeof verification?.method === "string" ? verification.method : null;
    const verifiedAt =
      typeof verification?.verifiedAt === "string" ? verification.verifiedAt : null;
    const free = b.amount === 0;
    const view: BookingPaymentView = {
      bookingId: id,
      publicReference: typeof b.publicReference === "string" ? b.publicReference : undefined,
      expiresAt,
      paymentReference:
        "PP" + evidenceId("upi:" + id).slice(0, 32).toUpperCase(),
      serviceName: b.serviceName,
      description:
        typeof b.serviceDescription === "string" ? b.serviceDescription : "",
      amountPaise: b.amount * 100,
      currency: "INR",
      appointmentStatus: b.status,
      preferredDate: b.date,
      preferredTime: b.timeSlot,
      timezone: b.appointmentTimezone,
      version: b.version,
      status: "pending",
      verification: method ? { method, verifiedAt } : null,
      gateway,
      legacyClaim: claim.exists
        ? {
            reference: String(claim.get("reference") ?? ""),
            paymentDate: String(claim.get("paymentDate") ?? ""),
            status: String(claim.get("status") ?? ""),
          }
        : null,
      receiptReady: false,
      message: "",
    };
    const receiptReady = () => {
      if (b.paymentStatus !== "paid") return false;
      try {
        if (method === "payment_gateway_verified")
          gatewayReceiptFromEvidence(id, b, order);
        else if (method === "manual_upi_reconciled")
          receiptFromEvidence(id, b, claim.data(), bank?.data());
        else return false;
        return true;
      } catch {
        return false;
      }
    };
    if (b.status === "cancelled") {
      view.status = "cancelled";
      view.message = "This booking was cancelled. No further payment is required.";
      return view;
    }
    if (b.paymentStatus === "refunded") {
      view.status = "refunded";
      view.message =
        "This payment was refunded. The booking is not active; contact the administrator for a new appointment.";
      return view;
    }
    if (free) {
      view.status = "not_required";
      view.message =
        "No payment is required. Appointment confirmation is pending.";
      return view;
    }
    if (b.paymentStatus === "paid") {
      view.receiptReady = receiptReady();
      if (method === "payment_gateway_verified") {
        view.status = "verified";
        view.message = view.receiptReady
          ? "Payment verified by the payment provider. Your appointment awaits administrator confirmation."
          : "Payment verified by the payment provider. The official receipt is not ready yet; contact the administrator if you need it.";
      } else if (method === "manual_upi_reconciled") {
        view.status = "verified";
        view.message = view.receiptReady
          ? "Payment recorded under the retired UPI workflow against bank evidence. Kept for your records."
          : "Payment is recorded as reconciled, but its bank evidence is unavailable. Contact the administrator before confirming.";
        if (!view.receiptReady) view.status = "review_required";
      } else {
        view.status = "review_required";
        view.message =
          "Payment status needs administrator review. Do not pay again; contact support.";
      }
      return view;
    }
    if (claim.exists && claim.get("status") === "rejected") {
      view.status = "rejected";
      view.message =
        "The UPI reference recorded under the retired workflow was rejected. Nothing was charged through the website; contact the administrator if money left your account.";
      return view;
    }
    if (gateway?.status === "paid") {
      view.status = "pending";
      view.message =
        "The payment provider confirms your payment. Booking verification is finishing; do not pay again.";
    } else if (gateway?.status === "failed") {
      view.status = "failed";
      view.message =
        "The payment did not complete. Start the payment again to create a new attempt.";
    } else if (gateway) {
      view.status = "pending";
      view.message =
        "Checkout started. Payment awaits the provider's verified confirmation; the booking is not confirmed yet.";
    } else if (Date.parse(expiresAt) <= Date.now()) {
      view.status = "expired";
      view.message =
        "The payment window for this booking has closed. Contact the administrator to reopen payment.";
    } else {
      view.status = "pending";
      view.message =
        "Payment is pending. It is confirmed only after the payment provider verifies it on the server.";
    }
    return view;
  });
}
export async function listCustomerPaymentBookings(db: Firestore, uid: string) {
  const profile = await db.doc("users/" + uid).get();
  if (
    !profile.exists ||
    profile.get("id") !== uid ||
    profile.get("role") !== "client" ||
    !isActiveStatus(profile.get("activeStatus"))
  )
    throw new RequestError(403, "Active client account required.");
  const records = await db
    .collection("bookings")
    .where("clientId", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(100)
    .get();
  return records.docs
    .filter((d) => typeof d.get("requestDigest") === "string")
    .map((d) => ({
      id: d.id,
      publicReference: d.get("publicReference") || null,
      serviceName: d.get("serviceName"),
      status: d.get("status"),
      paymentStatus: d.get("paymentStatus"),
      paymentChannel: d.get("paymentChannel") || null,
      createdAt: d.get("createdAt"),
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
/** Admin monitoring of the payment Worker's own order record; never written from the website. */
export async function gatewayOrderSummary(db: Firestore, bookingId: string) {
  if (!validId(bookingId)) return null;
  const reservation = await db
    .doc("paymentGatewayBookingReservations/" + bookingId)
    .get();
  const orderId = reservation.exists ? reservation.get("orderId") : null;
  if (typeof orderId !== "string" || !validId(orderId)) return null;
  const order = await db.doc("paymentGatewayOrders/" + orderId).get();
  if (!order.exists || order.get("bookingId") !== bookingId) return null;
  const status = order.get("status");
  return {
    orderId,
    status: GATEWAY_STATUSES.includes(status) ? status : "pending",
    amountPaise: order.get("amountPaise") ?? null,
    currency: order.get("currency") ?? null,
    providerReference:
      typeof order.get("providerReference") === "string"
        ? order.get("providerReference")
        : null,
    paymentReference:
      typeof order.get("paymentReference") === "string"
        ? order.get("paymentReference")
        : null,
    failureReason:
      typeof order.get("failureReason") === "string"
        ? order.get("failureReason")
        : null,
    createdAt: order.get("createdAt") ?? null,
    updatedAt: order.get("updatedAt") ?? null,
  };
}
