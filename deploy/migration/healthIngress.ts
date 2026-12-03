import { API_SECURITY_HEADERS } from '../../src/shared/browserSecurity';
/** Standalone, route-only staging ingress. Does not serve/replace website assets. */
import { stagingProxy } from '../staging/proxy';
import { RENDER_STAGING_ORIGIN, WEBSITE_STAGING_ORIGIN } from './healthConfig';
const ISOLATED_TEST_ORIGIN = 'https://purvaphalguni-staging-health-ingress.mishranurag01.workers.dev';
export interface HealthIngressEnvironment {
  STAGING_API_ORIGIN: string;
  STAGING_FRONTEND_ORIGINS: string;
  STAGING_PROXY_TOKEN: string;
  MIGRATION_MODE: string;
  MIGRATION_ENABLED: string;
}
function denied(status: number) {
  return new Response('{"error":"Staging ingress unavailable."}', { status,
    headers: { ...API_SECURITY_HEADERS, 'Strict-Transport-Security':'max-age=86400', 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
export async function healthIngress(request: Request, env: HealthIngressEnvironment, fetcher: typeof fetch = fetch) {
  const url = new URL(request.url);
  if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return denied(404);
  if (env.MIGRATION_ENABLED !== 'true' || env.MIGRATION_MODE !== 'health-only' ||
    env.STAGING_API_ORIGIN !== RENDER_STAGING_ORIGIN || env.STAGING_FRONTEND_ORIGINS !== WEBSITE_STAGING_ORIGIN ||
    Object.keys(env).some(key => !['STAGING_API_ORIGIN', 'STAGING_FRONTEND_ORIGINS',
      'STAGING_PROXY_TOKEN', 'MIGRATION_MODE', 'MIGRATION_ENABLED'].includes(key))) return denied(503);
  return stagingProxy(request, { ...env, ASSETS: { fetch: async () => denied(404) } }, fetcher, { healthOnly: true, testingOrigin: ISOLATED_TEST_ORIGIN });
}
export default { fetch: (request: Request, env: HealthIngressEnvironment) => healthIngress(request, env) };
