import { randomBytes } from "node:crypto";
/** Part A: owner claims are unverified. Only existing admin bank reconciliation grants paid. */
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { isActiveStatus } from "../../../shared/accountStatus";
import type { BookingPaymentView } from "../../../shared/bookingPayment";
import { upiPaymentUri } from "../../../shared/bookingPayment";
import {
  evidenceId,
  normalizePaymentReference,
  validPaymentDate,
} from "../../manualReconciliation";
import { receiptFromEvidence } from "../../paymentReceipt";
import { RequestError } from "../../bookingValidation";
import { existingQrFor, merchantConfiguration } from "./merchant";
const validId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);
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
export async function customerPayment(
  db: Firestore,
  uid: string,
  id: string,
  initiate = false,
): Promise<BookingPaymentView> {
  await ensurePublicReference(db, uid, id);
  return db.runTransaction(async (tx) => {
    const { b, profile } = await owner(db, tx, uid, id);
    const [attempt, claim] = await Promise.all([
      tx.get(db.doc("bookingPaymentAttempts/" + id)),
      tx.get(db.doc("manualPaymentClaims/" + id)),
    ]);
    const bankId = b.paymentVerification?.bankTransactionId;
    const bank =
      typeof bankId === "string" && /^[a-f0-9]{64}$/.test(bankId)
        ? await tx.get(db.doc("bankTransactions/" + bankId))
        : null;
    const merchant = merchantConfiguration();
    // Existing attempts retain their original deadline; refresh never renews it.
    const expiresAt = b.paymentExpiresAt || attempt.get("expiresAt") || new Date(
      Date.parse(b.createdAt) + 30 * 86400000,
    ).toISOString();
    if (!Number.isFinite(Date.parse(expiresAt))) throw new RequestError(409,"Payment deadline requires administrator review.");
    const expired = Date.parse(expiresAt) <= Date.now();
    const view: BookingPaymentView = {
      bookingId: id,
      publicReference: typeof b.publicReference === "string" ? b.publicReference : undefined,
      paymentReference:
        "PP" +
        evidenceId("upi:" + id)
          .slice(0, 32)
          .toUpperCase(),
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
      status: "ready",
      mode: "manual_upi",
      merchant: null,
      upiUri: null,
      qrAsset: null,
      attemptId: attempt.exists ? attempt.id : null,
      expiresAt,
      claim: claim.exists
        ? {
            reference: claim.get("reference"),
            paymentDate: claim.get("paymentDate"),
            status: claim.get("status"),
          }
        : null,
      receiptReady: false,
      message:
        "Pay only the amount shown. A UTR is an unverified claim; bank reconciliation is required.",
    };
    if (b.paymentStatus === "paid") {
      try {
        receiptFromEvidence(id, b, claim.data(), bank?.data());
        view.status = "verified";
        view.receiptReady = true;
      } catch (error) {
        if (error instanceof RequestError && error.status === 503) {
          view.status = "verified";
          view.message =
            "Payment independently verified. Official receipt business configuration is pending; contact the administrator.";
        } else {
          view.status = "review_required";
          view.message =
            "Payment evidence needs administrator review. Do not pay again.";
        }
      }
      if (view.receiptReady)
        view.message =
          "Payment independently verified. Appointment confirmation is separate.";
      return view;
    }
    if (b.paymentStatus === "refunded")
      return {
        ...view,
        status: "refunded",
        message:
          "Payment is marked refunded. Contact the administrator before another payment.",
      };
    if (b.status === "cancelled" || ["completed"].includes(b.status))
      return {
        ...view,
        status: "cancelled",
        message: "This booking is closed. Do not make a payment.",
      };
    if (b.amount === 0)
      return {
        ...view,
        status: "not_required",
        message:
          "₹0 request acknowledgement. No payment transaction or paid receipt is created. Free-service eligibility and appointment allocation require administrator review.",
      };
    if (b.status !== "pending_verification" || b.paymentStatus !== "pending")
      return {
        ...view,
        status: "review_required",
        message:
          "Contact the administrator to review this booking before paying.",
      };
    if (claim.exists && claim.get("status") === "pending")
      return {
        ...view,
        status: "pending",
        message:
          "Payment reference submitted, awaiting independent bank verification. Do not pay again. Refresh status or return later with this booking reference.",
      };
    if (
      profile.get("consentGiven") !== true ||
      profile.get("consentWithdrawn") === true
    )
      return {
        ...view,
        status: "review_required",
        message: "Account consent needs review before accepting a payment.",
      };
    if (expired)
      return {
        ...view,
        status: "expired",
        message:
          "The payment window has expired. Do not pay. If already paid, contact the administrator with this booking reference for reconciliation.",
      };
    if (!merchant)
      return {
        ...view,
        status: "unconfigured",
        message:
          "Merchant UPI configuration is unavailable. Your booking is saved. Contact the administrator before paying.",
      };
    if (
      attempt.exists &&
      (attempt.get("ownerUid") !== uid ||
        attempt.get("bookingId") !== id ||
        attempt.get("amountPaise") !== view.amountPaise ||
        attempt.get("currency") !== "INR" ||
        attempt.get("upiId") !== merchant.upiId ||
        attempt.get("merchantName") !== merchant.name ||
        attempt.get("paymentReference") !== view.paymentReference)
    )
      return {
        ...view,
        status: "review_required",
        message:
          "Payment instructions changed. Contact the administrator; do not reuse old instructions.",
      };
    if (initiate && !attempt.exists) {
      const bindingRef = db.doc(
        "manualPaymentReferenceBindings/" + view.paymentReference,
      );
      const binding = await tx.get(bindingRef);
      if (binding.exists && binding.get("bookingId") !== id)
        throw new RequestError(
          409,
          "UPI reference collision requires administrator review.",
        );
      if (!binding.exists)
        tx.create(bindingRef, { bookingId: id, ownerUid: uid });

      tx.create(db.doc("bookingPaymentAttempts/" + id), {
        bookingId: id,
        ownerUid: uid,
        amountPaise: view.amountPaise,
        currency: "INR",
        upiId: merchant.upiId,
        merchantName: merchant.name,
        createdAt: new Date().toISOString(),
        expiresAt,
        method: "manual_upi",
        paymentReference: view.paymentReference,
      });
      view.attemptId = id;
    }
    if (attempt.exists || initiate) {
      view.merchant = merchant;
      view.upiUri = upiPaymentUri(
        merchant,
        view.amountPaise,
        view.paymentReference,
      );
      view.qrAsset = existingQrFor(view.amountPaise, merchant);
    }
    if (claim.get("status") === "rejected") {
      view.status = "rejected";
      view.message =
        "The submitted reference was rejected. Check the reference and bank date. If money left your account, contact the administrator before paying again.";
    }
    return view;
  });
}
export async function submitCustomerClaim(
  db: Firestore,
  uid: string,
  id: string,
  raw: unknown,
) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new RequestError(400, "Invalid claim.");
  const body = raw as Record<string, unknown>;
  if (
    Object.keys(body).some(
      (k) =>
        !["reference", "paymentDate", "version", "operationId"].includes(k),
    ) ||
    !Number.isSafeInteger(body.version) ||
    typeof body.operationId !== "string" ||
    !/^[a-zA-Z0-9_-]{16,80}$/.test(body.operationId) ||
    !validPaymentDate(body.paymentDate)
  )
    throw new RequestError(
      400,
      "Provide a valid reference, bank date, booking version and operation ID.",
    );
  const reference = normalizePaymentReference(body.reference);
  const digest = evidenceId(
    JSON.stringify([uid, id, reference, body.paymentDate, body.version]),
  );
  return db.runTransaction(async (tx) => {
    const { b, profile } = await owner(db, tx, uid, id);
    const eventRef = db.doc(
      "bookingEvents/" +
        evidenceId("customer-payment:" + id + ":" + body.operationId),
    );
    const claimRef = db.doc("manualPaymentClaims/" + id);
    const referenceRef = db.doc(
      "manualPaymentReferenceClaims/" + evidenceId(reference),
    );
    const [event, attempt, previous, referenceUse] = await Promise.all([
      tx.get(eventRef),
      tx.get(db.doc("bookingPaymentAttempts/" + id)),
      tx.get(claimRef),
      tx.get(referenceRef),
    ]);
    if (event.exists) {
      if (event.get("digest") !== digest)
        throw new RequestError(
          409,
          "Operation ID was used for different payment details.",
        );
      return { success: true, version: event.get("version") };
    }
    if (b.version !== body.version)
      throw new RequestError(
        409,
        "Booking changed. Refresh status before submitting.",
      );
    if (
      b.status !== "pending_verification" ||
      b.paymentStatus !== "pending" ||
      b.amount <= 0 ||
      profile.get("consentGiven") !== true ||
      profile.get("consentWithdrawn") === true
    )
      throw new RequestError(
        409,
        "This booking cannot accept a payment claim.",
      );
    if (
      !attempt.exists ||
      attempt.get("ownerUid") !== uid ||
      attempt.get("bookingId") !== id ||
      attempt.get("amountPaise") !== b.amount * 100 ||
      attempt.get("currency") !== "INR"
    )
      throw new RequestError(
        409,
        "Initialize payment for this booking before submitting a reference.",
      );
    // An already-paid customer may report after expiry: a claim is never a new payment authorization.
    if (
      previous.exists &&
      (previous.get("status") === "reconciled" ||
        previous.get("source") !== "customer")
    )
      throw new RequestError(
        409,
        "An administrator is reviewing the payment. Contact them to correct it.",
      );
    if (previous.get("status") === "pending")
      throw new RequestError(409, "A payment reference is already awaiting review. Contact the administrator to correct it.");
    if (referenceUse.exists && referenceUse.get("bookingId") !== id)
      throw new RequestError(
        409,
        "Reference is already claimed for another booking. Contact the administrator.",
      );
    const now = new Date().toISOString(),
      version = b.version + 1;
    const candidate = {
      reference,
      amountPaise: b.amount * 100,
      paymentDate: body.paymentDate,
      notes: "Unverified customer-submitted reference.",
      status: "pending",
      bookingId: id,
      recordedBy: uid,
      recordedAt: now,
      bookingVersion: version,
      source: "customer",
    };
    tx.set(claimRef, candidate);
    tx.set(referenceRef, { bookingId: id, ownerUid: uid, createdAt: now });
    tx.update(db.doc("bookings/" + id), {
      version,
      updatedAt: now,
      paymentMethod: "manual_upi",
      paymentReconciliationStatus: "pending",
    });
    tx.create(eventRef, {
      bookingId: id,
      actorUid: uid,
      source: "customer_manual_upi",
      action: "claim",
      createdAt: now,
      digest,
      version,
      candidate,
      previousCandidate: previous.data() || null,
    });
    tx.create(db.doc("adminNotifications/" + eventRef.id), {
      bookingId: id,
      kind: "payment_review",
      title: "Customer payment reference submitted",
      body: "Independent bank reconciliation is required. No appointment was confirmed.",
      createdAt: now,
      readBy: [],
    });
    return { success: true, version };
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
      createdAt: d.get("createdAt"),
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
