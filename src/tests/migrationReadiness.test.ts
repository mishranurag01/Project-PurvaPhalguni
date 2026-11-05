import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { migrationFetch, type MigrationEnvironment } from '../../deploy/migration/worker';
import { migrationPagesConfig } from '../../deploy/migration/config';
import { nodeFirebaseIdentity } from '../server/firebaseIdentity';
import { RequestError as PortableError, normalizeRequest } from '../domain/bookingValidation';
import { RequestError } from '../server/bookingValidation';
import { ApiRequestBudget } from '../domain/requestBudget';
const base = 'https://studio-stage.example.com';
const env: MigrationEnvironment = { MIGRATION_MODE: 'node-fallback', MIGRATION_ENABLED: 'true',
  STAGING_API_ORIGIN: 'https://api-stage.example.com', STAGING_FRONTEND_ORIGINS: 'https://website-stage.example.com,' + base,
  STAGING_PROXY_TOKEN: 'x'.repeat(48), ASSETS: { fetch: async () => new Response('static') } };
test('edge modes, credentials, background jobs and unknown bindings fail closed without upstream calls', async () => {
  let calls = 0;
  const upstream = async () => { calls++; return Response.json({ ok: true }); };
  for (const change of [{ MIGRATION_ENABLED: 'false' }, { MIGRATION_MODE: 'worker-only' },
    { FIREBASE_SERVICE_ACCOUNT_JSON: '{}' }, { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
    { RAZORPAY_ENABLED: 'true' }, { UNKNOWN_PROVIDER_SECRET: 'synthetic' }]) {
    const response = await migrationFetch(new Request(base + '/api/studio/session'), { ...env, ...change }, upstream);
    assert.equal(response.status, 503); assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  assert.equal(calls, 0);
  assert.throws(() => worker.scheduled(), /disabled/);
  assert.throws(() => worker.queue(), /disabled/);
  assert.equal(await (await worker.fetch(new Request(base + '/'), { ...env, MIGRATION_ENABLED: 'false' })).text(), 'static');
});
test('hybrid forwards exact selective queries and idempotent operations without forwarding untrusted ingress/cookies', async () => {
  const query = '/api/studio/administration?resources=users&userIds=%5B%22synthetic%22%5D';
  for (const [path, method] of [[query, 'GET'], ['/api/studio/bookings/synthetic/manual-upi', 'POST'], ['/api/studio/bookings/synthetic/confirm', 'POST']]) {
    const body = method === 'POST' ? JSON.stringify({ operationId: 'synthetic-stable-operation' }) : undefined;
    const response = await migrationFetch(new Request(base + path, { method, body,
      headers: { authorization: 'Bearer synthetic', cookie: 'private=do-not-forward', 'content-type': 'application/json', 'x-staging-proxy-token': 'untrusted' } }), env,
      async (url, init) => {
        assert.equal(String(url), env.STAGING_API_ORIGIN + path);
        const headers = new Headers(init!.headers);
        assert.equal(headers.get('cookie'), null); assert.equal(headers.get('x-staging-proxy-token'), env.STAGING_PROXY_TOKEN);
        assert.equal(headers.get('authorization'), 'Bearer synthetic'); assert.equal(init!.redirect, 'manual');
        if (body) assert.equal(new TextDecoder().decode(init!.body as Uint8Array), body);
        return Response.json({ ok: true });
      });
    assert.equal(response.status, 200);
  }
});
test('Node identity boundary checks revocation on every invocation and propagates disabled/revoked failures', async () => {
  let calls = 0;
  const access = nodeFirebaseIdentity({ verifyIdToken: async (_token: string, revoked?: boolean) => {
    calls++; assert.equal(revoked, true);
    if (calls > 2) throw new Error('disabled or revoked');
    return { uid: 'synthetic', email: 'synthetic@example.test', privateClaim: 'not-returned' } as any;
  } });
  assert.deepEqual(await access.verifyFreshIdentity('synthetic'), { uid: 'synthetic', email: 'synthetic@example.test' });
  await access.verifyFreshIdentity('synthetic'); await assert.rejects(access.verifyFreshIdentity('synthetic'));
  assert.equal(calls, 3);
});
test('module fetch entry ignores the Cloudflare ExecutionContext instead of treating it as fetch', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ ok: true }); };
  try {
    const response = await Reflect.apply(worker.fetch, worker, [new Request(base + '/api/studio/session'), env, { waitUntil() {} }]);
    assert.equal(response.status, 200); assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});
test('portable contracts preserve error identity, validation, bounded budgets and disabled staging config', () => {
  assert.equal(RequestError, PortableError);
  assert.throws(() => normalizeRequest({ paymentStatus: 'paid' }), RequestError);
  const budget = new ApiRequestBudget({ ip: 1, read: 1, write: 1, public: 1 }, () => 0);
  assert.equal(budget.consume('write', 'synthetic'), 0); assert.equal(budget.consume('write', 'synthetic'), 60);
  const config = migrationPagesConfig('synthetic', env.STAGING_API_ORIGIN, env.STAGING_FRONTEND_ORIGINS);
  assert.equal(config.vars.MIGRATION_ENABLED, 'false'); assert.deepEqual(config.compatibility_flags, []);
  assert.ok(!JSON.stringify(config).includes(env.STAGING_PROXY_TOKEN));
});
