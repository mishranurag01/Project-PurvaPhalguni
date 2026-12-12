import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { BookingPaymentStatus } from "../../src/shared/bookingPayment";
import {
  BOOKING_DOCUMENT_KINDS,
  bookingDocumentKind,
  bookingDocumentRender
} from "../../packages/receipts/booking-document-renderer.mjs";
import { RequestError } from "./bookingValidation";
import { customerPayment, gatewayOrderSummary } from "./payments/customerPayments";

/**
 * The booking document is a projection of records the server trusts: the
 * booking itself plus the payment Worker's order, verification and settlement
 * records. Browser state never reaches this module, and it never decides that a
 * payment succeeded.
 */

const STATUS_BANDS: Record<BookingPaymentStatus, string> = {
  pending: "payment_pending",
  verified: "payment_verified",
  failed: "payment_failed",
  expired: "payment_expired",
  refunded: "payment_refunded",
  cancelled: "booking_cancelled",
  rejected: "payment_under_review",
  review_required: "payment_under_review",
  not_required: "no_payment_required"
};

const MODE_LABELS: Record<string, string> = {
  in_person: "In person",
  online_text: "Online (text)"
};

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  email: "Email"
};

const METHOD_LABELS: Record<string, string> = {
  payment_gateway_verified: "Payment gateway (verified)",
  manual_upi_reconciled: "Bank transfer (reconciled)"
};

/** Stable per booking and document kind, so a retried download keeps one identity. */
export function bookingDocumentNumber(bookingId: string, kind: string): string {
  return "PFD-" + createHash("sha256").update(kind + ":" + bookingId).digest("hex").slice(0, 12).toUpperCase();
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export interface BookingDocumentResult {
  kind: "paid" | "pending" | "free";
  document: Record<string, unknown>;
  filename: string;
}

export async function bookingDocumentForOwner(
  db: Firestore,
  uid: string,
  bookingId: string,
  now: Date = new Date()
): Promise<BookingDocumentResult> {
  const view = await customerPayment(db, uid, bookingId);
  const snapshot = await db.doc("bookings/" + view.bookingId).get();
  if (!snapshot.exists) throw new RequestError(404, "Booking unavailable.");
  const booking = snapshot.data() as Record<string, unknown>;
  if (booking.clientId !== uid) throw new RequestError(404, "Booking unavailable.");

  const kind = bookingDocumentKind(view) as "paid" | "pending" | "free";
  const order = kind === BOOKING_DOCUMENT_KINDS.FREE
    ? null
    : await gatewayOrderSummary(db, view.bookingId);
  const reference = text(view.publicReference) || text(booking.publicReference);
  if (!reference) throw new RequestError(409, "This booking needs a reference before a document can be issued.");

  const verifiedAt = text(view.verification?.verifiedAt);
  if (kind === BOOKING_DOCUMENT_KINDS.PAID && !verifiedAt)
    throw new RequestError(409, "Receipt information is incomplete. Contact support.");

  const method = text(view.verification?.method);
  const amountPaise = view.amountPaise;
  const paid = kind === BOOKING_DOCUMENT_KINDS.PAID;
  const document = {
    kind,
    statusKey: STATUS_BANDS[view.status] ?? "payment_pending",
    documentNumber: bookingDocumentNumber(view.bookingId, kind),
    bookingReference: reference,
    issuedAt: now.toISOString(),
    customer: { name: text(booking.clientName) || "Client" },
    service: {
      name: text(view.serviceName) || text(booking.serviceName),
      mode: MODE_LABELS[text(booking.consultationMode)] ?? "",
      channel: CHANNEL_LABELS[text(booking.communicationChannel)] ?? ""
    },
    appointment: {
      date: text(view.preferredDate),
      time: text(view.preferredTime),
      timezone: text(view.timezone),
      status: text(view.appointmentStatus)
    },
    amount: {
      currency: "INR",
      totalPaise: amountPaise,
      discountPaise: 0,
      paidPaise: paid ? amountPaise : 0
    },
    payment: paid
      ? {
          status: "verified",
          paidAt: verifiedAt,
          method: METHOD_LABELS[method] ?? "Verified payment",
          orderReference: text(order?.orderId),
          providerReference: text(order?.paymentReference) || text(order?.providerReference)
        }
      : kind === BOOKING_DOCUMENT_KINDS.PENDING
        ? {
            status: view.status,
            orderReference: text(order?.orderId),
            message: text(view.message)
          }
        : null
  };
  if (paid && !document.payment?.orderReference)
    throw new RequestError(409, "Receipt information is incomplete. Contact support.");

  return {
    kind,
    document,
    filename: "PurvaPhalguni_" + reference + "_" + (paid ? "receipt" : "acknowledgement") + ".pdf"
  };
}

export async function bookingDocumentPdf(result: BookingDocumentResult): Promise<Buffer> {
  return bookingDocumentRender(result.document);
}
