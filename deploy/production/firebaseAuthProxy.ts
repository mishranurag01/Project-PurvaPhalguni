/**
 * Transparent same-origin proxy for Firebase's OAuth helper endpoints.
 * Firebase documents this reverse-proxy pattern for apps hosted outside Firebase Hosting.
 */
export const FIREBASE_AUTH_PROXY_UPSTREAM = 'https://purvaphalguni-production.firebaseapp.com';

export async function proxyFirebaseAuthRequest(request: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  const incomingUrl = new URL(request.url);
  if (!(incomingUrl.pathname === '/__/auth' || incomingUrl.pathname.startsWith('/__/auth/'))) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, FIREBASE_AUTH_PROXY_UPSTREAM);
  const upstreamRequest = new Request(upstreamUrl, request);
  const upstreamResponse = await fetcher(upstreamRequest, { redirect: 'manual' });
  const headers = new Headers(upstreamResponse.headers);
  const location = headers.get('location');
  if (location) {
    const destination = new URL(location, FIREBASE_AUTH_PROXY_UPSTREAM);
    if (destination.origin === FIREBASE_AUTH_PROXY_UPSTREAM) {
      headers.set('Location', incomingUrl.origin + destination.pathname + destination.search + destination.hash);
    }
  }
  headers.set('Cache-Control', 'no-store');
  headers.delete('Content-Length');
  headers.delete('Content-Encoding');
  const body = [204, 205, 304].includes(upstreamResponse.status) ? null : upstreamResponse.body;
  return new Response(body, { status: upstreamResponse.status, statusText: upstreamResponse.statusText, headers });
}
