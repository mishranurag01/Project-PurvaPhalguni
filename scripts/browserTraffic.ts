/** Synthetic browser tests only: no URLs, headers, identities or body contents retained in results. */
export function browserTraffic(context: any) {
  const stats = { apiRequests: 0, concurrentDuplicateGets: 0, apiResponseBytes: 0, apiDurationMs: 0, externalJHoraAttempts: 0, firestoreTransportRequests: 0 };
  const active = new Map<string, number>();
  // Count only calls to the local application API, not third-party /api/ paths.
  const isLocalApi = (rawUrl: string) => {
    const url = new URL(rawUrl);
    return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.pathname.startsWith('/api/');
  };
  const apiKey = (request: any) => request.method() + ' ' + request.url();
  context.on('request', (request: any) => {
    const url = new URL(request.url());
    if (isLocalApi(request.url())) {
      stats.apiRequests++;
      const key = apiKey(request);
      if (request.method() === 'GET' && active.get(key)) stats.concurrentDuplicateGets++;
      active.set(key, (active.get(key) || 0) + 1);
    }
    if (url.hostname === 'jagannatha-hora-359167915530.europe-west1.run.app') stats.externalJHoraAttempts++;
    if (url.pathname.includes('google.firestore.v1.Firestore')) stats.firestoreTransportRequests++;
  });
  context.on('response', (response: any) => {
    if (isLocalApi(response.url()))
      stats.apiResponseBytes += Number(response.headers()['content-length'] || 0);
  });
  const finished = (request: any) => {
    if (!isLocalApi(request.url())) return;
    const key = apiKey(request), count = active.get(key) || 0;
    if (count <= 1) active.delete(key); else active.set(key, count - 1);
    stats.apiDurationMs += Math.max(0, request.timing().responseEnd);
  };
  context.on('requestfinished', finished);
  context.on('requestfailed', finished);
  return stats;
}
