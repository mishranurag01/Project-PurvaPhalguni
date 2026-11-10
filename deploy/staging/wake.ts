import type { ProxyEnvironment } from './proxy';
import { stagingOrigins } from './policy';
import { RENDER_STAGING_ORIGIN } from '../migration/healthConfig';
export interface WakeEnvironment extends ProxyEnvironment {
  STAGING_STUDIO_ORIGIN?: string;
  WAKE_RATE_LIMIT?: { fetch(request: Request): Promise<Response> };
}
function reply(status: number, body: object, retry = false) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...(retry ? { 'Retry-After': '10' } : {}),
  } });
}
export async function wakeRequest(request: Request, env: WakeEnvironment, fetcher: typeof fetch = fetch, options: { studio?: boolean } = {}): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/wake' || request.method !== 'GET') return reply(404, { error: 'Endpoint unavailable' });
  if (url.protocol !== 'https:' || url.search ||
      (request.headers.get('origin') && request.headers.get('origin') !== url.origin) ||
      request.headers.get('sec-fetch-site') === 'cross-site') return reply(403, { error: 'Origin denied' });
  if (env.STAGING_API_ORIGIN !== RENDER_STAGING_ORIGIN || !env.WAKE_RATE_LIMIT) return reply(503, { error: 'Wake unavailable' });
  try {
    const approved = options.studio
      ? env.STAGING_STUDIO_ORIGIN === 'https://studio-purvaphalguni.pages.dev' &&
        ['https://studio-purvaphalguni.pages.dev', 'https://studio.purvaphalguni.com'].includes(url.origin)
      : stagingOrigins(env.STAGING_FRONTEND_ORIGINS, true).includes(url.origin);
    if (!approved || !/^[a-zA-Z0-9_-]{32,256}$/.test(env.STAGING_PROXY_TOKEN || ''))
      return reply(503, { error: 'Wake unavailable' });
    // Cloudflare-provided IP only; no client-controlled forwarding header. The
    // binding enforces the budget across concurrent requests, not an isolate Map.
    const budget = await env.WAKE_RATE_LIMIT.fetch(new Request('https://wake-budget/limit', {
      method: 'POST', headers: { 'X-Wake-Client': request.headers.get('CF-Connecting-IP') || 'unknown' },
      signal: AbortSignal.timeout(3000),
    }));
    if (budget.status === 429) return reply(429, { error: 'Please retry shortly' }, true);
    if (budget.status !== 204) return reply(503, { error: 'Wake unavailable' });
    // Dedicated health-only fetch: no URL selection, credentials, query or mutation.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const health = await fetcher(RENDER_STAGING_ORIGIN + '/healthz', {
        method: 'GET', redirect: 'manual', cache: 'no-store', signal: controller.signal,
        headers: { Origin: url.origin, 'X-Staging-Proxy-Token': env.STAGING_PROXY_TOKEN },
      });
      if (!health.ok || !/^application\/json(?:\s*;|$)/i.test(health.headers.get('content-type') || ''))
        return reply(502, { error: 'Backend unavailable' });
      const reader = health.body?.getReader();
      if (!reader) return reply(502, { error: 'Invalid health response' });
      let text = ''; let size = 0;
      const decoder = new TextDecoder();
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 4096) { await reader.cancel(); return reply(502, { error: 'Invalid health response' }); }
        text += decoder.decode(part.value, { stream: true });
      }
      text += decoder.decode();
      const data = JSON.parse(text);
      return data?.status === 'process-ready' ? reply(200, { status: 'process-ready' }) : reply(502, { error: 'Invalid health response' });
    } catch { return reply(controller.signal.aborted ? 504 : 502, { error: 'Backend unavailable' }); }
    finally { clearTimeout(timer); }
  } catch { return reply(502, { error: 'Backend unavailable' }); }
}
