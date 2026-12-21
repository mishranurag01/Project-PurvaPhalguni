/** Event-driven only: one user-initiated request, no credentials or automatic retries. */
export type WakeResult = 'online' | 'unavailable' | 'timeout' | 'limited' | 'not-configured' | 'proxy-error';
export type WakeUiState = 'unchecked' | 'checking' | 'online' | 'error' | 'limited';

export function wakeStatusLabel(state: WakeUiState, elapsed: number, result?: WakeResult): string {
  if (state === 'unchecked') return 'Not checked';
  if (state === 'checking') {
    if (elapsed >= 50) return 'Render is taking longer than usual. Waiting for its health response…';
    if (elapsed >= 30) return 'Still waking Render. Please keep this screen open…';
    if (elapsed >= 8) return 'Render is waking up. The first request can take a little longer…';
    if (elapsed >= 3) return 'Render may be sleeping. Sending a request to wake it…';
    return 'Sending a secure health check to Render…';
  }
  if (state === 'online') return 'Render is online and responding.';
  if (state === 'limited') return 'A recent check is still within the safety cooldown. Please wait a few seconds.';
  if (result === 'timeout') return 'Render did not respond within 65 seconds. It may still be starting; you can manually recheck.';
  if (result === 'not-configured') return 'The Studio wake route is not configured correctly. Production API configuration needs checking.';
  if (result === 'proxy-error') return 'Studio could not reach the Render health endpoint. The Cloudflare-to-Render connection needs checking.';
  return 'The Render health response could not be verified. Please try a manual recheck.';
}

export function createRenderWake(fetcher: typeof fetch = fetch, now = Date.now) {
  let pending: Promise<WakeResult> | undefined;
  let nextAttempt = 0;
  return function wake(): Promise<WakeResult> {
    if (pending) return pending;
    if (now() < nextAttempt) return Promise.resolve('limited');
    nextAttempt = now() + 5000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    pending = (async (): Promise<WakeResult> => {
      try {
        const response = await fetcher('/api/wake', { method: 'GET', credentials: 'omit',
          cache: 'no-store', redirect: 'error', signal: controller.signal });
        if (response.status === 429) return 'limited';
        if (response.status === 504) return 'timeout';
        if (!response.ok) {
          if (response.status === 503) {
            let code = '';
            try { code = String((await response.clone().json())?.error?.code || ''); } catch { /* status is sufficient */ }
            if (code === 'PRODUCTION_API_NOT_CONFIGURED') return 'not-configured';
            return 'proxy-error';
          }
          return 'unavailable';
        }
        if (!response.headers.get('content-type')?.includes('application/json')) return 'unavailable';
        const data = await response.json();
        return data?.status === 'process-ready' ? 'online' : 'unavailable';
      } catch { return controller.signal.aborted ? 'timeout' : 'unavailable'; }
      finally { clearTimeout(timer); pending = undefined; }
    })();
    return pending;
  };
}
export const wakeRender = createRenderWake();
export function wakeElapsed(start: number, now: number) {
  return Math.min(65, Math.max(0, Math.floor((now - start) / 1000)));
}