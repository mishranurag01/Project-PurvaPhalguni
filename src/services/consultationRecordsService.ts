import { auth } from './firebase';
import type { PractitionerNote, ReadingSummary, UserProfile, BookingSession } from '../types/practice';

type ApiResult<T> = { success: boolean; data?: T; error?: { message?: string } };

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign-in required.');
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new Error('Sign-in changed.');
  const response = await fetch('/api/' + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => null) as ApiResult<T> | null;
  if (!response.ok || !result?.success || result.data === undefined)
    throw new Error(result?.error?.message || 'Consultation record unavailable.');
  return result.data;
}

const clientPath = (id: string) => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Invalid client.');
  return `clients/${id}`;
};

export const ConsultationRecordsService = {
  assignedClients: () => request<UserProfile[]>('affiliate/clients'),
  affiliateBookings: () => request<BookingSession[]>('affiliate/bookings'),
  clientNotes: (id: string) => request<PractitionerNote[]>(`${clientPath(id)}/notes`),
  createNote: (id: string, note: string, category: PractitionerNote['category']) =>
    request<PractitionerNote>(`${clientPath(id)}/notes`, 'POST', { note, category }),
  clientSummaries: (id: string) => request<ReadingSummary[]>(`${clientPath(id)}/summaries`),
  ownSummaries: () => request<ReadingSummary[]>('client/summaries'),
  saveSummary: (id: string, summary: Pick<ReadingSummary, 'bookingId' | 'title' | 'coreAstrologicalFocus' | 'cartomancySpreads' | 'reflectiveInsights' | 'suggestedContemplations' | 'isSharedWithClient'> & { id?: string }) =>
    request<ReadingSummary>(`${clientPath(id)}/summaries`, 'POST', summary),
};
