import { auth } from '../firebase';
import { normalizeClientProfile, type ClientProfileFields } from '../../shared/clientProfile';
async function requestProfile(update?: ClientProfileFields): Promise<ClientProfileFields> {
  if (!auth.currentUser) throw new Error('Client sign-in required.');
  const token = await auth.currentUser.getIdToken();
  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  const response = await fetch(`${base}/api/client-profile`, {
    method: update ? 'PATCH' : 'GET', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(update ? { body: JSON.stringify(update) } : {}), signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Profile request failed.');
  return normalizeClientProfile((await response.json()).profile);
}
export const loadClientProfile = () => requestProfile();
export const saveClientProfile = (profile: ClientProfileFields) => requestProfile(normalizeClientProfile(profile));
