import { auth } from '../firebase';
import { InFlightReads } from '../inFlightReads';
import type { StudioTemplate } from './messageTemplates';
const authorizationFailures = new Set<() => void>();
const reads = new InFlightReads();
export type StudioSessionConnectionStage = 'connecting' | 'waking' | 'awake';
const sessionProgressListeners = new Set<(stage: StudioSessionConnectionStage) => void>();
export function onStudioSessionConnectionProgress(listener: (stage: StudioSessionConnectionStage) => void): () => void {
  sessionProgressListeners.add(listener);
  return () => { sessionProgressListeners.delete(listener); };
}
export function onStudioAuthorizationFailure(listener: () => void): () => void { authorizationFailures.add(listener); return () => { authorizationFailures.delete(listener); }; }
export type SavedTemplate = StudioTemplate & { version: number };
export class StudioApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function studioRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new StudioApiError('Administrator sign-in required.', 401);
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new StudioApiError('Sign-in changed.', 401);
  const read = async (): Promise<T> => {
  let wakeTimer: ReturnType<typeof setTimeout> | undefined;
  if (path === 'session') {
    sessionProgressListeners.forEach(listener => listener('connecting'));
    // The first trusted session request also wakes a sleeping Render instance.
    wakeTimer = setTimeout(() => sessionProgressListeners.forEach(listener => listener('waking')), 3000);
  }
  const response = await fetch(`/api/studio/${path}`, { method, headers: {
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
  }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(path === 'session' ? 120000 : 15000) }).catch(error => {
    if (wakeTimer) clearTimeout(wakeTimer);
    const name = (error as { name?: string })?.name;
    if (name === 'TimeoutError' || name === 'AbortError')
      throw new StudioApiError(path === 'session' ? 'Studio backend did not respond within 120 seconds. Render may still be waking; wait briefly and retry.' : 'Studio API request timed out.', 504);
    throw new StudioApiError('Studio API request received no response.', 0);
  });
  if (wakeTimer) clearTimeout(wakeTimer);
  if (path === 'session' && response.ok)
    sessionProgressListeners.forEach(listener => listener('awake'));
  const data = await response.json().catch(() => null);
  if (path !== 'session' && (response.status === 401 || response.status === 403)) authorizationFailures.forEach(listener => listener());
  if (!response.ok) throw new StudioApiError(data?.error || (data ? 'Studio backend unavailable.' : `Studio API returned a non-JSON response (HTTP ${response.status}).`), response.status);
  if (!data) throw new StudioApiError('Studio API returned an invalid JSON response.', 502);
  return data as T;
  };
  // Token is part of the private in-memory key, never logged. A refreshed token
  // or another account cannot join an older identity's pending request.
  // Every session probe performs its own fresh server authorization check.
  return method === 'GET' && path !== 'session' ? reads.run(user.uid + ':' + token + ':' + path, read) : read();
}
