export type BookingPaymentStatus =
  | "ready"
  | "unconfigured"
  | "pending"
  | "verified"
  | "rejected"
  | "expired"
  | "not_required"
  | "cancelled"
  | "refunded"
  | "review_required";
export interface BookingPaymentView {
  bookingId: string;
  publicReference?: string;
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
  mode: "manual_upi";
  merchant: { upiId: string; name: string } | null;
  upiUri: string | null;
  qrAsset: string | null;
  attemptId: string | null;
  expiresAt: string | null;
  claim: { reference: string; paymentDate: string; status: string } | null;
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
/** Audited QR payload; its destination is public payment information, never a credential. */
export const EXISTING_UPI_QR = {
  asset: "vision-astrology-9-upi.svg",
  amountPaise: 900,
  currency: "INR",
  upiId: "mishranurag01@okicici",
  name: "Anurag Mishra",
  sha256: "605ab2262d1c9e052e0f2ddfc7f7709f56a1aaad798e9dcf8c386cc902b76ee2",
} as const;
export function qrMatches(
  amountPaise: number,
  merchant: { upiId: string; name: string } | null,
): boolean {
  return (
    amountPaise === EXISTING_UPI_QR.amountPaise &&
    !!merchant &&
    merchant.upiId === EXISTING_UPI_QR.upiId &&
    merchant.name === EXISTING_UPI_QR.name
  );
}
export function upiPaymentUri(
  merchant: { upiId: string; name: string },
  amountPaise: number,
  bookingId: string,
): string {
  if (
    !/^[a-zA-Z0-9._-]{2,128}@[a-zA-Z0-9.-]{2,64}$/.test(merchant.upiId) ||
    !merchant.name.trim() ||
    merchant.name.length > 100 ||
    /[\x00-\x1f]/.test(merchant.name) ||
    !Number.isSafeInteger(amountPaise) ||
    amountPaise <= 0 ||
    amountPaise > 9999999999 ||
    !/^[a-zA-Z0-9]{1,35}$/.test(bookingId)
  )
    throw new Error("Invalid UPI payment configuration.");
  return (
    "upi://pay?" +
    new URLSearchParams({
      pa: merchant.upiId,
      pn: merchant.name,
      am: (amountPaise / 100).toFixed(2),
      cu: "INR",
      tr: bookingId,
      tn: `Consultation ${bookingId}`,
    }).toString()
  );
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
