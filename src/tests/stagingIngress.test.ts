import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healthIngress } from '../../deploy/migration/healthIngress';
import { healthIngressConfig, RENDER_STAGING_ORIGIN, WEBSITE_STAGING_ORIGIN } from '../../deploy/migration/healthConfig';
import { stagingPermissionProbe, STAGING_REQUIRED_PERMISSIONS } from '../server/stagingPermissionProbe';
const env = { STAGING_API_ORIGIN: RENDER_STAGING_ORIGIN, STAGING_FRONTEND_ORIGINS: WEBSITE_STAGING_ORIGIN,
  STAGING_PROXY_TOKEN: 'x'.repeat(48), MIGRATION_MODE: 'health-only', MIGRATION_ENABLED: 'true' };
test('health ingress is disabled/unrouted by default and rejects foreign backends/secret bindings', async () => {
  const config = healthIngressConfig();
  assert.equal(config.vars.MIGRATION_ENABLED, 'false'); assert.deepEqual(config.routes, []);
  assert.equal(config.workers_dev, false); assert.equal(config.preview_urls, false);
  let calls = 0; const fetcher = async () => { calls++; return Response.json({}); };
  for (const change of [{ MIGRATION_ENABLED: 'false' }, { MIGRATION_MODE: 'node-fallback' },
    { STAGING_API_ORIGIN: 'https://unapproved.example.com' }, { STAGING_FRONTEND_ORIGINS: 'https://purvaphalguni.com' },
    { FIREBASE_SERVICE_ACCOUNT_JSON: '{}' }])
    assert.equal((await healthIngress(new Request(WEBSITE_STAGING_ORIGIN + '/api/staging/health'), { ...env, ...change }, fetcher)).status, 503);
  assert.equal(calls, 0);
});
test('health-only ingress preserves secret/origin, maps liveness and returns the disabled-backend status', async () => {
  for (const [path, expected, status] of [['/api/staging/health', '/healthz', 200], ['/api/studio/session', '/api/studio/session', 503]] as const) {
    const response = await healthIngress(new Request(WEBSITE_STAGING_ORIGIN + path, { headers: { cookie: 'private', 'x-staging-proxy-token': 'untrusted' } }), env,
      async (url, init) => {
        assert.equal(String(url), RENDER_STAGING_ORIGIN + expected);
        const headers = new Headers(init!.headers);
        assert.equal(headers.get('x-staging-proxy-token'), env.STAGING_PROXY_TOKEN);
        assert.equal(headers.get('origin'), WEBSITE_STAGING_ORIGIN); assert.equal(headers.get('cookie'), null);
        return Response.json({ status: 'synthetic' }, { status });
      });
    assert.equal(response.status, status); assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
test('health profile blocks booking/payment/notification/admin operations and cross-origin requests before forwarding', async () => {
  let calls = 0; const fetcher = async () => { calls++; return Response.json({}); };
  for (const [path, method] of [['/api/bookings', 'POST'], ['/api/studio/bookings/synthetic/manual-upi', 'POST'],
    ['/api/studio/notification-devices', 'PUT'], ['/api/studio/administration', 'GET'], ['/api/staging/health', 'POST']])
    assert.equal((await healthIngress(new Request(WEBSITE_STAGING_ORIGIN + path, { method }), env, fetcher)).status, 404);
  assert.equal((await healthIngress(new Request(WEBSITE_STAGING_ORIGIN + '/api/staging/health', { headers: { origin: 'https://unapproved.example.com' } }), env, fetcher)).status, 403);
  assert.equal(calls, 0);
});
test('read-only Firebase diagnostics treats a missing synthetic user as read permission and never outputs records', async () => {
  let reads = 0;
  const result = await stagingPermissionProbe({
    lookupSyntheticUser: async () => { throw { code: 'auth/user-not-found' }; },
    readDiagnosticDocument: async () => { reads++; return { privateCanary: 'NEVER_OUTPUT' }; },
    inspectOwnPermissions: async () => [...STAGING_REQUIRED_PERMISSIONS],
  });
  assert.equal(result.passed, true); assert.equal(result.writesPerformed, 0); assert.equal(reads, 1);
  assert.ok(!JSON.stringify(result).includes('NEVER_OUTPUT'));
});
test('diagnostics never claims success on unavailable IAM metadata, denied Auth, missing writes or failed document reads', async () => {
  const good = { lookupSyntheticUser: async () => ({}), readDiagnosticDocument: async () => ({}),
    inspectOwnPermissions: async () => [...STAGING_REQUIRED_PERMISSIONS] };
  for (const bad of [{ lookupSyntheticUser: async () => { throw null; } },
    { readDiagnosticDocument: async () => { throw new Error('PRIVATE_CANARY'); } },
    { inspectOwnPermissions: async () => { throw new Error('PRIVATE_CANARY'); } },
    { inspectOwnPermissions: async () => ['firebaseauth.users.get'] }]) {
    const result = await stagingPermissionProbe({ ...good, ...bad });
    assert.equal(result.passed, false); assert.equal(result.writesPerformed, 0);
    assert.ok(!JSON.stringify(result).includes('PRIVATE_CANARY'));
  }
});
