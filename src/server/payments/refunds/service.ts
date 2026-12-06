/**
 * Refund lifecycle. Every transition runs in a Firestore transaction that
 * re-reads the booking ledger, so concurrent requests cannot reserve more than
 * the captured amount. Bookings are written only by trusted server code, so the
 * reserved/refunded counters on the booking are the single source of truth.
 */
import { createHash, randomBytes } from "node:crypto";
import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { isActiveStatus } from "../../../shared/accountStatus";
import {
  canTransition,
  cancellationBand,
  isRefundStatus,
  policyRefundPaise,
  refundablePaise,
  type CancellationBand,
  type RefundEligibility,
  type RefundStatus,
  type RefundSummary,
} from "../../../shared/refunds";
import { assertTransactionAdmin } from "../../adminAuthorization";
import { RequestError } from "../../bookingValidation";
import { configuredGateway } from "../gateway/disabled";
import { evidenceId } from "../../manualReconciliation";

const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const MAX_AMOUNT = 99999999;

const digestOf = (parts: unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const newId = () => randomBytes(16).toString("hex");

function bookingCeiling(booking: DocumentSnapshot): {
  captured: number;
  reserved: number;
  refunded: number;
} {
  // `amount` is the catalog price in rupees; the verified gateway amount is kept
  // in paise. Prefer the verified paise value, otherwise convert the rupee price.
  const verified = booking.get("paymentVerification")?.amountPaise;
  const rupees = booking.get("amount");
  const reserved = booking.get("refundReservedPaise");
  const refunded = booking.get("refundedPaise");
  const capturedPaise =
    Number.isSafeInteger(verified) && verified > 0 && verified <= MAX_AMOUNT
      ? verified
      : typeof rupees === "number" && Number.isFinite(rupees) && rupees > 0
        ? Math.round(rupees * 100)
        : 0;
  return {
    captured: capturedPaise,
    reserved: Number.isSafeInteger(reserved) && reserved > 0 ? reserved : 0,
    refunded: Number.isSafeInteger(refunded) && refunded > 0 ? refunded : 0,
  };
}

const instant = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Milliseconds between now and the booked start. A confirmed booking carries
 * `appointmentStartAt`; until an administrator confirms the slot, intake's
 * `requestedStartAt` is the appointment the client booked, so the published
 * bands apply to it rather than to a booking with no time at all.
 */
function msBeforeStart(booking: DocumentSnapshot, now: number): number | null {
  const start =
    instant(booking.get("appointmentStartAt")) ??
    instant(booking.get("requestedStartAt"));
  return start === null ? null : start - now;
}

/** The most a client may ask for: the policy band inside the remaining balance. */
export function clientRefundCeiling(
  captured: number,
  reserved: number,
  refunded: number,
  ms: number | null,
): { remaining: number; policyMaximum: number; band: CancellationBand | null } {
  const remaining = refundablePaise(captured, [
    { amountPaise: reserved, status: "requested" },
    { amountPaise: refunded, status: "completed" },
  ]);
  // With no readable appointment there is no published band to apply, so the
  // self-service ceiling stays at zero and the case goes to the administrator.
  if (ms === null) return { remaining, policyMaximum: 0, band: null };
  const { band } = cancellationBand(ms);
  const policyMaximum = Math.min(remaining, policyRefundPaise(captured, ms));
  return { remaining, policyMaximum, band };
}

function summaryOf(data: Record<string, unknown>): RefundSummary {
  const status = isRefundStatus(data.status) ? data.status : "requested";
  return {
    id: String(data.id),
    amountPaise: Number(data.amountPaise) || 0,
    status,
    requestedAt: String(data.requestedAt || ""),
    updatedAt: String(data.updatedAt || data.requestedAt || ""),
    decisionReason: typeof data.decisionReason === "string" ? data.decisionReason : null,
    providerRefundId:
      typeof data.providerRefundId === "string" ? data.providerRefundId : null,
    policyBand: isRefundStatus(data.policyBand as RefundStatus) || data.policyBand === "missed"
      ? (data.policyBand as CancellationBand)
      : null,
  };
}

async function ownedBooking(
  db: Firestore,
  tx: Transaction,
  uid: string,
  bookingId: string,
): Promise<DocumentSnapshot> {
  if (!validId(bookingId)) throw new RequestError(404, "Booking unavailable.");
  const [booking, profile] = await Promise.all([
    tx.get(db.doc("bookings/" + bookingId)),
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
  return booking;
}

async function refundsForBooking(db: Firestore, bookingId: string) {
  const snapshot = await db
    .collection("refundRequests")
    .where("bookingId", "==", bookingId)
    .orderBy("requestedAt", "desc")
    .limit(50)
    .get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

/** Client-facing eligibility and history for one owned booking. */
export async function customerRefundView(
  db: Firestore,
  uid: string,
  bookingId: string,
): Promise<{ eligibility: RefundEligibility; refunds: RefundSummary[] }> {
  if (!validId(bookingId)) throw new RequestError(404, "Booking unavailable.");
  const profile = await db.doc("users/" + uid).get();
  const booking = await db.doc("bookings/" + bookingId).get();
  if (
    !booking.exists ||
    booking.get("clientId") !== uid ||
    !profile.exists ||
    profile.get("role") !== "client" ||
    !isActiveStatus(profile.get("activeStatus"))
  )
    throw new RequestError(404, "Booking unavailable.");

  const refunds = (await refundsForBooking(db, bookingId)).map(summaryOf);
  const { captured, reserved, refunded } = bookingCeiling(booking);
  const paid = booking.get("paymentStatus") === "paid";
  const ceiling = clientRefundCeiling(
    captured,
    reserved,
    refunded,
    msBeforeStart(booking, Date.now()),
  );
  const open = refunds.some((refund) =>
    ["requested", "approved", "processing"].includes(refund.status),
  );
  let message = "";
  if (!paid)
    message =
      "This booking has no verified payment to refund. Contact the administrator if money left your account.";
  else if (ceiling.remaining <= 0)
    message = "The full captured amount is already refunded or reserved by an open request.";
  else if (open) message = "A refund request for this booking is already in progress.";
  else if (ceiling.policyMaximum <= 0)
    message =
      "The published refund policy leaves no self-service refund for this booking. Contact support to have the case reviewed.";
  else
    message = `You may request up to ₹${(ceiling.policyMaximum / 100).toFixed(2)} under the refund policy.`;

  return {
    eligibility: {
      refundablePaise: ceiling.remaining,
      policyRefundPaise: ceiling.policyMaximum,
      policyBand: ceiling.band,
      canRequest: paid && !open && ceiling.policyMaximum > 0,
      message,
    },
    refunds,
  };
}

export interface RefundRequestBody {
  amountPaise: number;
  reason: string;
  operationId: string;
}

export function validRefundRequest(raw: unknown): raw is RefundRequestBody {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const body = raw as Record<string, unknown>;
  return (
    Object.keys(body).every((key) =>
      ["amountPaise", "reason", "operationId"].includes(key),
    ) &&
    Number.isSafeInteger(body.amountPaise) &&
    Number(body.amountPaise) > 0 &&
    Number(body.amountPaise) <= MAX_AMOUNT &&
    typeof body.reason === "string" &&
    body.reason.trim().length >= 5 &&
    body.reason.length <= 500 &&
    typeof body.operationId === "string" &&
    /^[a-zA-Z0-9_-]{16,80}$/.test(body.operationId)
  );
}

/** A client asks for a refund against their own verified payment. */
export async function requestRefund(
  db: Firestore,
  uid: string,
  bookingId: string,
  body: RefundRequestBody,
): Promise<{ refundId: string; status: RefundStatus; replay: boolean }> {
  const reason = body.reason.trim();
  const digest = digestOf([uid, bookingId, body.amountPaise, reason]);
  const eventKey = evidenceId("refund-request-" + uid + ":" + body.operationId);
  return db.runTransaction(async (tx) => {
    const booking = await ownedBooking(db, tx, uid, bookingId);
    const eventRef = db.doc("refundEvents/" + eventKey);
    const event = await tx.get(eventRef);
    if (event.exists) {
      if (event.get("digest") !== digest)
        throw new RequestError(409, "Operation ID already used.");
      const existing = await tx.get(db.doc("refundRequests/" + event.get("refundId")));
      return {
        refundId: String(event.get("refundId")),
        status: (existing.get("status") as RefundStatus) || "requested",
        replay: true,
      };
    }
    if (booking.get("paymentStatus") !== "paid")
      throw new RequestError(409, "Only a verified payment can be refunded.");
    const { captured, reserved, refunded } = bookingCeiling(booking);
    const ms = msBeforeStart(booking, Date.now());
    const ceiling = clientRefundCeiling(captured, reserved, refunded, ms);
    if (body.amountPaise > ceiling.remaining)
      throw new RequestError(
        409,
        "The requested amount exceeds the captured amount still available to refund.",
      );
    if (body.amountPaise > ceiling.policyMaximum)
      throw new RequestError(
        409,
        `Under the published refund policy this booking allows up to ₹${(ceiling.policyMaximum / 100).toFixed(2)}. Contact support to have the case reviewed.`,
      );
    const now = new Date().toISOString();
    const refundId = newId();
    tx.create(db.doc("refundRequests/" + refundId), {
      id: refundId,
      bookingId,
      clientId: uid,
      publicReference:
        typeof booking.get("publicReference") === "string"
          ? booking.get("publicReference")
          : null,
      serviceName: booking.get("serviceName") || null,
      amountPaise: body.amountPaise,
      currency: "INR",
      status: "requested",
      reason,
      policyBand: ceiling.band,
      requestedAt: now,
      updatedAt: now,
      version: 1,
      decidedAt: null,
      decidedBy: null,
      decisionReason: null,
      processingAt: null,
      completedAt: null,
      providerRefundId: null,
      failureReason: null,
    });
    tx.create(eventRef, {
      refundId,
      bookingId,
      actorUid: uid,
      actorRole: "client",
      action: "requested",
      fromStatus: null,
      toStatus: "requested",
      amountPaise: body.amountPaise,
      reason,
      digest,
      createdAt: now,
    });
    tx.update(db.doc("bookings/" + bookingId), {
      refundReservedPaise: reserved + body.amountPaise,
      version: (Number(booking.get("version")) || 1) + 1,
      updatedAt: now,
    });
    return { refundId, status: "requested" as RefundStatus, replay: false };
  });
}

/** A client withdraws their own request while it is still only requested. */
export async function cancelRefund(
  db: Firestore,
  uid: string,
  bookingId: string,
  refundId: string,
): Promise<{ refundId: string; status: RefundStatus }> {
  if (!validId(refundId)) throw new RequestError(404, "Refund unavailable.");
  return db.runTransaction(async (tx) => {
    const booking = await ownedBooking(db, tx, uid, bookingId);
    const refundRef = db.doc("refundRequests/" + refundId);
    const refund = await tx.get(refundRef);
    if (!refund.exists || refund.get("bookingId") !== bookingId || refund.get("clientId") !== uid)
      throw new RequestError(404, "Refund unavailable.");
    const from = refund.get("status") as RefundStatus;
    if (!isRefundStatus(from) || !canTransition(from, "cancelled"))
      throw new RequestError(409, "This refund can no longer be withdrawn.");
    const now = new Date().toISOString();
    const { reserved } = bookingCeiling(booking);
    const amount = Number(refund.get("amountPaise")) || 0;
    tx.update(refundRef, { status: "cancelled", updatedAt: now, version: (Number(refund.get("version")) || 1) + 1 });
    tx.update(db.doc("bookings/" + bookingId), {
      refundReservedPaise: Math.max(0, reserved - amount),
      version: (Number(booking.get("version")) || 1) + 1,
      updatedAt: now,
    });
    tx.create(db.doc("refundEvents/" + newId()), {
      refundId,
      bookingId,
      actorUid: uid,
      actorRole: "client",
      action: "cancelled",
      fromStatus: from,
      toStatus: "cancelled",
      amountPaise: amount,
      reason: null,
      digest: digestOf([uid, refundId, "cancelled", now]),
      createdAt: now,
    });
    return { refundId, status: "cancelled" as RefundStatus };
  });
}

/** Administrator queue: open requests first, then recent history. */
export async function listRefundRequests(db: Firestore, status: string | null, limit = 50) {
  let query: any = db.collection("refundRequests");
  if (status && isRefundStatus(status)) query = query.where("status", "==", status);
  const snapshot = await query.orderBy("requestedAt", "desc").limit(Math.min(Math.max(limit, 1), 100)).get();
  return snapshot.docs.map((doc: DocumentSnapshot) => ({ id: doc.id, ...doc.data() }));
}

export interface RefundDecisionBody {
  action: "approve" | "reject" | "dispatch" | "complete" | "fail";
  version: number;
  reason: string;
  operationId: string;
  amountPaise?: number;
  providerRefundId?: string;
}

const ACTIONS = ["approve", "reject", "dispatch", "complete", "fail"] as const;

export function validRefundDecision(raw: unknown): raw is RefundDecisionBody {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const body = raw as Record<string, unknown>;
  if (!ACTIONS.includes(body.action as (typeof ACTIONS)[number])) return false;
  if (
    !Object.keys(body).every((key) =>
      ["action", "version", "reason", "operationId", "amountPaise", "providerRefundId"].includes(key),
    )
  )
    return false;
  if (!Number.isSafeInteger(body.version) || Number(body.version) < 1) return false;
  if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > 500)
    return false;
  if (typeof body.operationId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.operationId))
    return false;
  if (body.amountPaise !== undefined &&
    (!Number.isSafeInteger(body.amountPaise) || Number(body.amountPaise) <= 0 || Number(body.amountPaise) > MAX_AMOUNT))
    return false;
  if (body.providerRefundId !== undefined &&
    (typeof body.providerRefundId !== "string" || !/^[A-Za-z0-9_.:/-]{4,140}$/.test(body.providerRefundId)))
    return false;
  return true;
}

const TARGET: Record<RefundDecisionBody["action"], RefundStatus> = {
  approve: "approved",
  reject: "rejected",
  dispatch: "processing",
  complete: "completed",
  fail: "failed",
};

/**
 * Administrator decision. `dispatch` asks the payment provider to move money and
 * therefore needs a live gateway; `complete` records a provider refund reference
 * an administrator obtained from the provider's own console.
 */
export async function decideRefund(
  db: Firestore,
  adminUid: string,
  refundId: string,
  body: RefundDecisionBody,
) {
  if (!validId(refundId)) throw new RequestError(404, "Refund not found.");
  if (body.action === "dispatch" && !configuredGateway().configured)
    throw new RequestError(
      503,
      "Card and UPI refunds cannot be raised from the website because the payment gateway is not enabled here. Record the provider refund reference with the complete action instead.",
    );

  const target = TARGET[body.action];
  const reason = body.reason.trim();
  const digest = digestOf([adminUid, refundId, body.action, reason, body.amountPaise ?? null, body.providerRefundId ?? null]);
  const eventKey = evidenceId("refund-decision-" + adminUid + ":" + body.operationId);

  return db.runTransaction(async (tx) => {
    await assertTransactionAdmin(db, tx, adminUid);
    const refundRef = db.doc("refundRequests/" + refundId);
    const eventRef = db.doc("refundEvents/" + eventKey);
    const refund = await tx.get(refundRef);
    if (!refund.exists) throw new RequestError(404, "Refund not found.");
    const bookingId = String(refund.get("bookingId"));
    const booking = await tx.get(db.doc("bookings/" + bookingId));
    if (!booking.exists) throw new RequestError(404, "Booking not found.");
    const event = await tx.get(eventRef);
    if (event.exists) {
      if (event.get("digest") !== digest)
        throw new RequestError(409, "Operation ID already used.");
      return { refundId, status: refund.get("status") as RefundStatus, replay: true };
    }
    if (refund.get("version") !== body.version)
      throw new RequestError(409, "Refund changed. Review the latest record.");
    const from = refund.get("status") as RefundStatus;
    if (!isRefundStatus(from) || !canTransition(from, target))
      throw new RequestError(409, `A refund cannot move from ${from} to ${target}.`);

    const { reserved, refunded, captured } = bookingCeiling(booking);
    const currentAmount = Number(refund.get("amountPaise")) || 0;
    let amount = currentAmount;
    let reservation = reserved;

    if (body.action === "approve" && body.amountPaise !== undefined && body.amountPaise !== currentAmount) {
      const room = refundablePaise(captured, [
        { amountPaise: reserved, status: "requested" },
        { amountPaise: refunded, status: "completed" },
      ]) + currentAmount;
      if (body.amountPaise > room)
        throw new RequestError(409, "The approved amount exceeds the captured amount still available.");
      reservation = Math.max(0, reserved - currentAmount + body.amountPaise);
      amount = body.amountPaise;
    }
    if (body.action === "reject" || body.action === "fail")
      reservation = Math.max(0, reserved - currentAmount);
    if (body.action === "complete")
      reservation = Math.max(0, reserved - currentAmount);
    if (body.action === "complete" && !body.providerRefundId)
      throw new RequestError(400, "Record the payment provider's refund reference to complete a refund.");

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: target,
      amountPaise: amount,
      updatedAt: now,
      version: (Number(refund.get("version")) || 1) + 1,
    };
    if (body.action === "approve" || body.action === "reject") {
      patch.decidedAt = now;
      patch.decidedBy = adminUid;
      patch.decisionReason = reason;
    }
    if (body.action === "dispatch") patch.processingAt = now;
    if (body.action === "complete") {
      patch.completedAt = now;
      patch.providerRefundId = body.providerRefundId;
      patch.decisionReason = reason;
    }
    if (body.action === "fail") patch.failureReason = reason;
    tx.update(refundRef, patch);

    const bookingPatch: Record<string, unknown> = {
      version: (Number(booking.get("version")) || 1) + 1,
      updatedAt: now,
    };
    if (reservation !== reserved) bookingPatch.refundReservedPaise = reservation;
    if (body.action === "complete") {
      bookingPatch.refundedPaise = refunded + amount;
      if (refunded + amount >= captured) bookingPatch.paymentStatus = "refunded";
    }
    tx.update(db.doc("bookings/" + bookingId), bookingPatch);

    tx.create(eventRef, {
      refundId,
      bookingId,
      actorUid: adminUid,
      actorRole: "admin",
      action: body.action,
      fromStatus: from,
      toStatus: target,
      amountPaise: amount,
      reason,
      providerRefundId: body.providerRefundId ?? null,
      digest,
      createdAt: now,
    });
    return { refundId, status: target, replay: false };
  });
}
