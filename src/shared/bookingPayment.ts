export type BookingPaymentStatus =
  | "pending"
  | "verified"
  | "failed"
  | "expired"
  | "not_required"
  | "cancelled"
  | "refunded"
  | "review_required"
  | "rejected";
export type PaymentGatewayOrderStatus =
  | "creating"
  | "pending"
  | "paid"
  | "failed"
  | "expired";
export interface BookingPaymentView {
  bookingId: string;
  publicReference?: string;
  /** Deadline after which the provider can no longer be paid for this booking. */
  expiresAt: string;
  paymentReference: string;
  serviceName: string;
  description: string;
  amountPaise: number;
  currency: "INR";
  appointmentStatus: string;
  preferredDate: string;
  preferredTime: string;
  timezone: string;
  version: number;
  status: BookingPaymentStatus;
  /** Recorded by trusted server-side verification only; the browser cannot write it. */
  verification: { method: string; verifiedAt: string | null } | null;
  /** Latest order bound to this booking in the payment Worker's own records. */
  gateway: {
    orderId: string;
    status: PaymentGatewayOrderStatus;
    updatedAt: string | null;
  } | null;
  /** Retired UTR claim, retained read-only for auditing historical payments. */
  legacyClaim: { reference: string; paymentDate: string; status: string } | null;
  receiptReady: boolean;
  message: string;
}
/** Receipt actions require the server's reconciled status and explicit readiness flag. */
export function verifiedPaymentReceiptAvailable(
  view: Pick<BookingPaymentView, "status" | "receiptReady" | "amountPaise" | "currency"> | null | undefined,
): boolean {
  return !!view && view.status === "verified" && view.receiptReady === true &&
    view.currency === "INR" && Number.isSafeInteger(view.amountPaise) && view.amountPaise > 0;
}
export const paymentBankToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
/** Opaque recovery references are not bearer credentials; the API still enforces ownership. */
export function bookingReferenceQuery(search: string): string {
  const id = new URLSearchParams(search).get("booking") || "";
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : "";
}

/** Public references are display identifiers; internal IDs are never a fallback. */
export function isPublicBookingReference(value: unknown): value is string {
  return typeof value === "string" && /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/.test(value);
}
