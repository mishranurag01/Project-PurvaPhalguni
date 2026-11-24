import { auth } from './firebase';
import type { AdminBulletin, PartnerPayout } from '../types/practice';

type ApiResult<T> = { success: boolean; data?: T; error?: { message?: string } };

async function request<T>(path: string, method = 'GET'): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign-in required.');
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new Error('Sign-in changed.');
  const response = await fetch('/api/affiliate/' + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => null) as ApiResult<T> | null;
  if (!response.ok || !result?.success || result.data === undefined)
    throw new Error(result?.error?.message || 'Affiliate portal data is unavailable.');
  return result.data;
}

/** Bulletins and payouts are read from the authorized server, never from local fixtures. */
export const AffiliatePortalService = {
  bulletins: async () => (await request<{ bulletins: AdminBulletin[] }>('bulletins')).bulletins,
  payouts: async () => (await request<{ payouts: PartnerPayout[] }>('payouts')).payouts,
  acknowledgeBulletin: (id: string) => {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Invalid bulletin.');
    return request<{ acknowledged: boolean }>(`bulletins/${id}/acknowledge`, 'POST');
  },
};
