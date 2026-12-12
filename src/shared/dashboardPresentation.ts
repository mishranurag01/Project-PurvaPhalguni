import type { BookingSession } from "../types/practice";
import type { BookingPaymentView } from "./bookingPayment";

/**
 * Shared, read-only presentation rules for the client and admin dashboards.
 * Nothing in this module changes a booking or a payment: it only derives what a
 * stored record may truthfully say. A payment is never shown as verified unless
 * the stored verification method (or the server's payment view) says so.
 */

export type BookingPhase =
  | "upcoming"
  | "active"
  | "overdue"
  | "completed"
  | "cancelled"
  | "awaiting_confirmation";

export const bookingPhaseLabel: Record<BookingPhase, string> = {
  upcoming: "Upcoming",
  active: "Today",
  overdue: "Past — completion not recorded",
  completed: "Completed",
  cancelled: "Cancelled",
  awaiting_confirmation: "Awaiting confirmation",
};

export function bookingPhase(
  booking: Pick<BookingSession, "status" | "date">,
  today: string,
): BookingPhase {
  if (booking.status === "cancelled") return "cancelled";
  if (booking.status === "completed") return "completed";
  if (booking.status === "pending_verification") return "awaiting_confirmation";
  if (booking.date === today) return "active";
  if (booking.date && booking.date < today) return "overdue";
  return "upcoming";
}

export type PaymentTone = "positive" | "pending" | "negative" | "neutral";

export type PaymentKey =
  | "verified"
  | "legacy_paid"
  | "unverified_paid"
  | "pending"
  | "failed"
  | "expired"
  | "refunded"
  | "free"
  | "review"
  | "cancelled"
  | "rejected";

export interface PaymentStatusPresentation {
  key: PaymentKey;
  label: string;
  detail: string;
  /** True only when trusted verification evidence exists for a positive amount. */
  verified: boolean;
  tone: PaymentTone;
}

const serverStatusPresentation: Record<string, PaymentStatusPresentation> = {
  verified: {
    key: "verified",
    label: "Paid — verified by the payment provider",
    detail: "The payment provider confirmed this payment on the server.",
    verified: true,
    tone: "positive",
  },
  pending: {
    key: "pending",
    label: "Payment pending",
    detail: "No verified payment has been recorded yet.",
    verified: false,
    tone: "pending",
  },
  failed: {
    key: "failed",
    label: "Payment failed — no payment verified",
    detail: "The payment provider did not confirm a successful payment.",
    verified: false,
    tone: "negative",
  },
  expired: {
    key: "expired",
    label: "Payment window closed — no payment verified",
    detail: "The payment deadline has passed without a verified payment.",
    verified: false,
    tone: "negative",
  },
  refunded: {
    key: "refunded",
    label: "Refund recorded",
    detail: "A refund is recorded against this booking.",
    verified: false,
    tone: "neutral",
  },
  not_required: {
    key: "free",
    label: "No payment required",
    detail: "No payment is required for this booking.",
    verified: false,
    tone: "neutral",
  },
  cancelled: {
    key: "cancelled",
    label: "Payment cancelled",
    detail: "This payment attempt was cancelled.",
    verified: false,
    tone: "neutral",
  },
  review_required: {
    key: "review",
    label: "Payment needs review",
    detail: "The payment state needs administrator review.",
    verified: false,
    tone: "pending",
  },
  rejected: {
    key: "rejected",
    label: "Payment not accepted",
    detail: "The recorded payment was not accepted.",
    verified: false,
    tone: "negative",
  },
};

function withDetail(
  base: PaymentStatusPresentation,
  detail: string,
): PaymentStatusPresentation {
  return { ...base, detail };
}

/**
 * The server's payment view is authoritative. Only fall back to the booking
 * record when no view has been loaded, and mark what cannot be proven.
 */
export function paymentStatusPresentation(
  booking: Pick<
    BookingSession,
    "amount" | "paymentStatus" | "paymentVerification" | "paymentChannel"
  >,
  view?: BookingPaymentView | null,
): PaymentStatusPresentation {
  if (view) {
    const base = serverStatusPresentation[view.status];
    if (base) {
      const verifiedAt = view.verification?.verifiedAt;
      const orderId = view.gateway?.orderId;
      const detail =
        view.status === "verified" && verifiedAt
          ? `Verified ${verifiedAt.slice(0, 10)}${orderId ? ` · order ${orderId}` : ""}.`
          : base.detail;
      return withDetail(base, detail);
    }
    if (view.amountPaise === 0) return serverStatusPresentation.not_required;
    return withDetail(
      serverStatusPresentation.review_required,
      "The stored payment state is not recognised and needs administrator review.",
    );
  }

  const amount = Number(booking.amount) || 0;
  const verification = booking.paymentVerification;
  if (amount === 0 || booking.paymentStatus === "not_required")
    return serverStatusPresentation.not_required;
  if (booking.paymentStatus === "refunded")
    return serverStatusPresentation.refunded;
  if (booking.paymentStatus === "paid") {
    if (verification?.method === "payment_gateway_verified")
      return withDetail(
        serverStatusPresentation.verified,
        verification.verifiedAt
          ? `Verified ${verification.verifiedAt.slice(0, 10)}${verification.gatewayOrderId ? ` · order ${verification.gatewayOrderId}` : ""}.`
          : serverStatusPresentation.verified.detail,
      );
    if (verification?.method === "manual_upi_reconciled")
      return {
        key: "legacy_paid",
        label: "Recorded paid under the retired UPI workflow",
        detail:
          "This historical record is not a payment-provider receipt. Open the booking document to see what the server can evidence.",
        verified: false,
        tone: "neutral",
      };
    return {
      key: "unverified_paid",
      label: "Recorded paid — verification evidence missing",
      detail:
        "The booking is marked paid, but no trusted verification evidence is stored. It is not shown as verified.",
      verified: false,
      tone: "pending",
    };
  }
  if (booking.paymentStatus === "pending")
    return serverStatusPresentation.pending;
  return serverStatusPresentation.review_required;
}

export function bookingPaymentView(
  booking: BookingSession,
  view?: BookingPaymentView | null,
): { status: string; receiptReady: boolean; amountPaise: number } {
  const presentation = paymentStatusPresentation(booking, view);
  return {
    status: presentation.verified ? "verified" : "pending",
    receiptReady: presentation.verified && !!view?.receiptReady,
    amountPaise:
      view?.amountPaise ?? Number(booking.amount) * 100,
  };
}

export interface BookingSummary {
  total: number;
  upcoming: number;
  active: number;
  overdue: number;
  completed: number;
  cancelled: number;
  awaiting_confirmation: number;
  verifiedPayments: number;
  pendingPayments: number;
  freeBookings: number;
}

export function summarizeBookings(
  bookings: BookingSession[],
  today: string,
  views: Record<string, BookingPaymentView | undefined> = {},
): BookingSummary {
  const summary: BookingSummary = {
    total: bookings.length,
    upcoming: 0,
    active: 0,
    overdue: 0,
    completed: 0,
    cancelled: 0,
    awaiting_confirmation: 0,
    verifiedPayments: 0,
    pendingPayments: 0,
    freeBookings: 0,
  };
  for (const booking of bookings) {
    summary[bookingPhase(booking, today)] += 1;
    const payment = paymentStatusPresentation(booking, views[booking.id]);
    if (payment.verified) summary.verifiedPayments += 1;
    else if (payment.key === "free") summary.freeBookings += 1;
    else if (payment.key !== "refunded") summary.pendingPayments += 1;
  }
  return summary;
}

export type BookingSort = "date-asc" | "date-desc" | "recent";

export interface BookingFilterInput {
  query?: string;
  phase?: BookingPhase | "all";
  sort?: BookingSort;
}

export function filterBookings<T extends BookingSession>(
  bookings: T[],
  { query = "", phase = "all", sort = "recent" }: BookingFilterInput,
  today: string,
): T[] {
  const needle = query.trim().toLowerCase();
  const matches = bookings.filter((booking) => {
    if (phase !== "all" && bookingPhase(booking, today) !== phase) return false;
    if (!needle) return true;
    return [
      booking.publicReference,
      booking.serviceName,
      booking.clientName,
      booking.affiliateName,
      booking.status,
      booking.date,
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle));
  });
  return matches.sort((a, b) => {
    if (sort === "date-asc") return a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot);
    if (sort === "date-desc") return b.date.localeCompare(a.date) || b.timeSlot.localeCompare(a.timeSlot);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export interface BookingWarning {
  bookingId: string;
  reference: string;
  message: string;
}

/** Warnings are derived only from stored records; nothing here is inferred. */
export function bookingWarnings(
  bookings: BookingSession[],
  today: string,
  now: Date = new Date(),
): BookingWarning[] {
  const warnings: BookingWarning[] = [];
  for (const booking of bookings) {
    const reference = booking.publicReference || booking.id;
    const verification = booking.paymentVerification;
    if (booking.paymentStatus === "paid" && !verification?.verifiedAt)
      warnings.push({
        bookingId: booking.id,
        reference,
        message: "Marked paid without dated verification evidence.",
      });
    else if (
      booking.paymentStatus === "paid" &&
      verification?.method === "payment_gateway_verified" &&
      !verification.gatewayOrderId
    )
      warnings.push({
        bookingId: booking.id,
        reference,
        message: "Gateway-verified payment has no order reference.",
      });
    if (
      booking.paymentStatus === "pending" &&
      Number(booking.amount) > 0 &&
      booking.paymentExpiresAt &&
      Date.parse(booking.paymentExpiresAt) < now.getTime()
    )
      warnings.push({
        bookingId: booking.id,
        reference,
        message: "Payment window closed without a verified payment.",
      });
    if (
      (booking.status === "confirmed" || booking.status === "rescheduled") &&
      booking.date &&
      booking.date < today
    )
      warnings.push({
        bookingId: booking.id,
        reference,
        message: "Confirmed booking date has passed without a completion record.",
      });
    if (
      booking.status === "confirmed" &&
      (!booking.affiliateId || booking.affiliateId === "unassigned")
    )
      warnings.push({
        bookingId: booking.id,
        reference,
        message: "Confirmed booking has no practitioner assigned.",
      });
  }
  return warnings;
}

export const dashboardToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
