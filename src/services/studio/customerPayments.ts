import { auth } from "../firebase";
import { isPublicBookingReference } from "../../shared/bookingPayment";
import type { BookingPaymentView } from "../../shared/bookingPayment";
export const paymentRecoveryKey = (uid: string) =>
  "purva-booking-reference:" + uid;
export class CustomerPaymentError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function paymentRequest<T>(
  path: string,
  body?: unknown,
): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to resume this booking.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new CustomerPaymentError("Account changed. Sign in again to recover your booking.", 401);
  const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  const result = await fetch(base + "/api/bookings/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await result.json().catch(() => null);
  if (auth.currentUser?.uid !== user.uid) throw new CustomerPaymentError("Account changed. Sign in again to recover your booking.", 401);
  if (!result.ok)
    throw new CustomerPaymentError(
      data?.error ||
        "Payment request could not be checked. Keep your booking reference and retry.",
      result.status,
    );
  if (/^[a-zA-Z0-9_-]{1,128}\/payment(?:\/(?:initiate|claim))?$/.test(path) && !isPublicBookingReference(data?.publicReference))
    throw new CustomerPaymentError('Your public booking reference could not be recovered. Refresh payment status or contact support. Do not pay again while status is unavailable.',503);
  return data;
}
export const loadCustomerPayment = (id: string) =>
  paymentRequest<BookingPaymentView>(encodeURIComponent(id) + "/payment");
export const initiateCustomerPayment = (id: string) =>
  paymentRequest<BookingPaymentView>(
    encodeURIComponent(id) + "/payment/initiate",
    {},
  );
export interface ResumableBooking {
  id: string;
  publicReference?: string;
  serviceName: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
}
