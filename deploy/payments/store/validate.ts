/** Shared booking/catalog validation for both stores. */
import { requestPrice } from "../../../src/domain/bookingValidation";
import type { BookingContext } from "./types";

function isActiveStatus(value: unknown): boolean {
  return value === undefined || value === "active";
}

/**
 * Mirrors the manual-payment ownership and pricing gates so the gateway can
 * never charge an amount the published catalog does not support.
 */
export function bookingContextFromDocs(
  uid: string,
  bookingId: string,
  booking: Record<string, unknown> | null,
  profile: Record<string, unknown> | null,
  catalogServices: unknown,
): BookingContext | null {
  if (!booking || !profile) return null;
  if (
    booking.clientId !== uid ||
    profile.id !== uid ||
    profile.role !== "client" ||
    !isActiveStatus(profile.activeStatus)
  )
    return null;
  const amount = booking.amount;
  const snapshot = booking.pricingSnapshot as
    | Record<string, unknown>
    | undefined;
  if (
    !Number.isSafeInteger(amount) ||
    (amount as number) <= 0 ||
    (amount as number) > 99_999_999 ||
    booking.currency !== "INR" ||
    snapshot?.source !== "publicCatalog/vision" ||
    snapshot?.amount !== amount ||
    snapshot?.currency !== "INR" ||
    typeof booking.requestDigest !== "string" ||
    typeof booking.createdAt !== "string" ||
    !Number.isFinite(Date.parse(booking.createdAt))
  )
    return null;

  let catalogAmount: number;
  try {
    catalogAmount = requestPrice(String(booking.serviceId), catalogServices)
      .amount;
  } catch {
    return null;
  }
  if (catalogAmount !== amount) return null;

  const text = (value: unknown): string =>
    typeof value === "string" ? value.trim() : "";
  const customerName =
    text(booking.clientName) || text(profile.name) || "Client";
  const customerEmail =
    text(booking.clientEmail) || text(profile.email) || null;

  return {
    bookingId,
    uid,
    version: Number(booking.version ?? 0),
    bookingStatus: String(booking.status ?? ""),
    paymentStatus: String(booking.paymentStatus ?? ""),
    amountPaise: (amount as number) * 100,
    currency: "INR",
    serviceId: String(booking.serviceId),
    createdAt: booking.createdAt,
    customer: {
      id: uid,
      name: customerName.slice(0, 100),
      email: customerEmail,
      phone: text(booking.clientPhone) || text(profile.phone),
    },
  };
}
