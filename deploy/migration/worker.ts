import { API_SECURITY_HEADERS } from '../../src/shared/browserSecurity';
/** Edge ingress only. All privileged Firebase operations stay on the guarded Node API. */
import { stagingProxy, type ProxyEnvironment } from '../staging/proxy';
export interface MigrationEnvironment extends ProxyEnvironment {
  MIGRATION_MODE?: string;
  MIGRATION_ENABLED?: string;
}
export function validMigrationEnvironment(env: MigrationEnvironment) {
  if (env.MIGRATION_MODE !== 'node-fallback' || env.MIGRATION_ENABLED !== 'true') return false;
  // Edge needs only the ingress secret. No Admin SDK credentials, emulator
  // routing, payment activation, notification provider or background bindings.
  return Object.keys(env).every(key => ['ASSETS', 'MIGRATION_MODE', 'MIGRATION_ENABLED',
    'STAGING_API_ORIGIN', 'STAGING_FRONTEND_ORIGINS', 'STAGING_PROXY_TOKEN', 'WAKE_RATE_LIMIT'].includes(key));
}
export async function migrationFetch(request: Request, env: MigrationEnvironment, fetcher: typeof fetch = fetch) {
  const path = new URL(request.url).pathname;
  if (path !== '/api' && !path.startsWith('/api/')) return env.ASSETS.fetch(request);
  if (!validMigrationEnvironment(env)) return new Response('{"error":"Migration ingress disabled."}', {
    status: 503, headers: { ...API_SECURITY_HEADERS, 'Strict-Transport-Security':'max-age=86400', 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' },
  });
  return stagingProxy(request, env, fetcher);
}
function backgroundDisabled(): never { throw new Error('Background processing requires the retained Node worker; edge dispatch is disabled.'); }
export default { fetch: (request: Request, env: MigrationEnvironment) => migrationFetch(request, env),
  scheduled: backgroundDisabled, queue: backgroundDisabled };
