import { auth } from '../firebase';
export interface RequestReceipt {
  id: string; status: 'pending_verification'; paymentStatus: 'pending'; amount: number;
  currency: 'INR'; appointmentTimezone: string; serviceName: string; date: string; timeSlot: string; createdAt: string; message: string;
}
export class RequestSubmissionError extends Error { constructor(message: string, public canCorrect: boolean) { super(message); } }
export async function submitConsultationRequest(body: unknown): Promise<RequestReceipt> {
  if (!auth.currentUser) throw new RequestSubmissionError('Sign in to your client account before submitting a request.', true);
  const token = await auth.currentUser.getIdToken();
  const response = await fetch('/api/bookings', { method: 'POST', headers: {
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
  }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestSubmissionError(data?.error || 'Request submission is unavailable. Retry without changing the details.', [400,401,403].includes(response.status));
  if (!data || typeof data.id !== 'string' || data.status !== 'pending_verification' || data.paymentStatus !== 'pending') throw new Error('Unexpected request response. Contact the administrator before submitting again.');
  return data;
}
