/** Event-driven only: no credentials, automatic retries or background polling. */
export type WakeResult = 'online' | 'unavailable' | 'timeout' | 'limited';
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
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return 'unavailable';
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
  return Math.min(30, Math.max(0, Math.floor((now - start) / 1000)));
}
