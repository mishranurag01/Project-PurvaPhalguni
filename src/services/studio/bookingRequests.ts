import type { BookingSession } from '../../types/practice';
import { auth } from '../firebase';
import { isPublicBookingReference } from '../../shared/bookingPayment';
export interface RequestReceipt {
  id: string; publicReference: string; status: BookingSession['status']; paymentStatus: BookingSession['paymentStatus']; amount: number;
  currency: 'INR'; appointmentTimezone: string; serviceName: string; date: string; timeSlot: string; createdAt: string; message: string;
}
export function parseRequestReceipt(data: any): RequestReceipt {
  if (!data || typeof data.id !== 'string' || !data.id ||
      !['pending_verification','confirmed','rescheduled','completed','cancelled'].includes(data.status) ||
      !['pending','paid','refunded','not_required'].includes(data.paymentStatus))
    throw new Error('Unexpected request response. Contact the administrator before submitting again.');
  if (!isPublicBookingReference(data.publicReference))
    throw new Error('Your request may already be saved, but the booking service did not return its public reference. Refresh booking status or contact support before submitting again.');
  return data;
}
export function requestReceiptText(receipt: RequestReceipt) {
  const pending = receipt.status === 'pending_verification' && receipt.paymentStatus === 'pending';
  return {
    heading: pending ? 'Request received — awaiting administrator review' : `Booking status: ${receipt.status.replaceAll('_',' ')}`,
    description: pending ? 'Your consultation request was received. Your appointment is not confirmed, and no payment was collected. No email or calendar invitation was sent.' : `Booking status: ${receipt.status.replaceAll('_',' ')}. Payment status: ${receipt.paymentStatus.replaceAll('_',' ')}.`,
    payment: pending ? (receipt.amount === 0 ? '₹0 quote — free eligibility awaiting review' : 'Pending — no payment collected') : receipt.paymentStatus.replaceAll('_',' '),
  };
}
export class RequestSubmissionError extends Error { constructor(message: string, public canCorrect: boolean, public catalogChanged = false, public status?: number) { super(message); } }
export async function submitConsultationRequest(body: unknown): Promise<RequestReceipt> {
  if (!auth.currentUser) throw new RequestSubmissionError('Sign in to your client account before submitting a request.', true);
  const user=auth.currentUser;
  const token = await user.getIdToken();
  if(auth.currentUser?.uid!==user.uid) throw new RequestSubmissionError('Account changed. Sign in again before submitting.',true);
  const base=(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/,'');
  const response = await fetch(base + '/api/bookings', { method: 'POST', headers: {
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
  }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestSubmissionError(data?.error || 'Request submission is unavailable. Retry without changing the details.', [400,401,403,410].includes(response.status) || data?.code === "catalog_changed", data?.code === "catalog_changed", response.status);
  if(auth.currentUser?.uid!==user.uid) throw new RequestSubmissionError('Account changed. Return to the original account to recover the booking.',false);
  return parseRequestReceipt(data);
}
