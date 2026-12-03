import { auth } from '../firebase';

export async function submitServiceDecision(input: {
  bookingId: string; decision: 'accept' | 'decline'; version: number; operationId: string; reason: string;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Administrator sign-in required.');
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new Error('Sign-in changed.');
  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  const response = await fetch(`${base}/api/bookings/${encodeURIComponent(input.bookingId)}/service-acceptance`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: input.decision, version: input.version, operationId: input.operationId, reason: input.reason }),
    cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Service decision could not be saved.');
  return result as { success: true; acceptance: 'accepted' | 'declined'; decidedAt: string; replay: boolean };
}
