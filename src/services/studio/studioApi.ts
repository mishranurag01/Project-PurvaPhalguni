import { auth } from '../firebase';
import type { StudioTemplate } from './messageTemplates';
export type SavedTemplate = StudioTemplate & { version: number };
export class StudioApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function studioRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!auth.currentUser) throw new StudioApiError('Administrator sign-in required.', 401);
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(`/api/studio/${path}`, { method, headers: {
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
  }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new StudioApiError(data?.error || 'Studio backend unavailable.', response.status);
  if (!data) throw new Error('Studio backend returned an invalid response.');
  return data as T;
}
