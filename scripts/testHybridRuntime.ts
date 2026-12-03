/** Local native workerd -> loopback Node integration. No cloud or Firebase access. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { createStagingApp } from '../src/server/stagingApp';

const modulePath = process.env.MINIFLARE_MODULE_PATH;
if (!modulePath) throw new Error('Set MINIFLARE_MODULE_PATH to the approved, pinned local Miniflare package.');
const require = createRequire(import.meta.url);
const { Miniflare, Response: RuntimeResponse, convertV4MiniflareOptions } = require(modulePath);
const origin = 'https://studio-stage.example.com';
const api = 'https://api-stage.example.com';
let allowedApi = api;
const token = 'SYNTHETIC_LOCAL_ONLY_'.padEnd(48, 'x');
const previousGate = process.env.STUDIO_BACKEND_ENABLED;
process.env.STUDIO_BACKEND_ENABLED = 'false';
const app = createStagingApp(token, ['https://website-stage.example.com', origin, 'https://test.purvaphalguni.com']);
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const local = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const bundle = await build({ entryPoints: ['deploy/migration/worker.ts'], bundle: true,
  platform: 'browser', target: 'es2022', format: 'esm', write: false });
let calls = 0, lastPath = '', lastBody = '', lastHeaders = new Headers();
let reply = 'node';
const checks: string[] = [];
const pass = (name: string) => { checks.push(name); console.log('PASS ' + name); };
const options = {
  name: 'phase74-local-edge',
  script: bundle.outputFiles[0].text, modules: true, compatibilityDate: '2026-11-02',
  bindings: { MIGRATION_MODE: 'node-fallback', MIGRATION_ENABLED: 'true',
    STAGING_API_ORIGIN: api, STAGING_FRONTEND_ORIGINS: 'https://website-stage.example.com,' + origin,
    STAGING_PROXY_TOKEN: token },
  serviceBindings: { ASSETS: async () => new RuntimeResponse('public-static-canary') },
  // Every Worker outbound request is intercepted. No DNS/TLS call to example
  // hosts or external providers can occur. Only this explicit loopback bridge runs.
  outboundService: async (request: any) => {
    const url = new URL(request.url);
    assert.equal(url.origin, allowedApi, 'Unexpected outbound destination');
    calls++; lastPath = url.pathname + url.search;
    lastHeaders = new Headers(request.headers);
    lastBody = ['GET', 'HEAD'].includes(request.method) ? '' : await request.text();
    if (reply === 'redirect') return new RuntimeResponse('', { status: 302, headers: { location: 'https://unapproved.example.com' } });
    if (reply === 'html') return new RuntimeResponse('<html>not API</html>', { headers: { 'content-type': 'text/html' } });
    if (reply === 'large') return new RuntimeResponse('x'.repeat(4 * 1024 * 1024 + 1), { headers: { 'content-type': 'application/json' } });
    const response = await fetch(local + lastPath, { method: request.method, headers: lastHeaders,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : lastBody, redirect: 'manual' });
    return new RuntimeResponse(await response.arrayBuffer(), { status: response.status, headers: response.headers });
  },
};
const shared = { host: '127.0.0.1', port: 0, inspectorHost: '127.0.0.1', inspectorPort: 0,
  cf: false, telemetry: { enabled: false } };
// Wrangler 4.156.2 pins Miniflare 5 beta, which provides this public converter
// for the documented v4 simulator options. No install-script policy is changed.
const runtime = new Miniflare(convertV4MiniflareOptions({ ...shared, workers: [options] }));
try {
  await runtime.ready;
  const dispatch = (path: string, init?: RequestInit) => runtime.dispatchFetch(origin + path, init);
  assert.equal((await fetch(local + '/api/studio/session')).status, 403);
  pass('direct loopback Node ingress denied without the proxy secret');
  assert.equal(await (await dispatch('/')).text(), 'public-static-canary');
  pass('native runtime serves static assets independently');
  assert.equal((await dispatch('/api/studio/session')).status, 503);
  assert.equal(lastHeaders.get('x-staging-proxy-token'), token);
  assert.equal(lastHeaders.get('origin'), origin);
  pass('native Worker reaches the real guarded Node app with exact ingress headers and closed backend gate');
  process.env.STUDIO_BACKEND_ENABLED = 'true';
  assert.equal((await dispatch('/api/studio/session')).status, 401);
  process.env.STUDIO_BACKEND_ENABLED = 'false';
  pass('Node requires Firebase identity after ingress passes; no Firebase lookup or token used');
  const before = calls;
  assert.equal((await dispatch('/api/studio/session', { headers: { origin: 'https://outside.example.com' } })).status, 403);
  assert.equal((await dispatch('/api/private-unapproved')).status, 404);
  assert.equal(calls, before);
  pass('origin and route denial occurs before outbound dispatch');
  const path = '/api/studio/administration?resources=users&userIds=%5B%22synthetic%22%5D';
  assert.equal((await dispatch(path, { headers: { cookie: 'synthetic=not-forwarded', 'x-staging-proxy-token': 'untrusted' } })).status, 503);
  assert.equal(lastPath, path); assert.equal(lastHeaders.get('cookie'), null);
  assert.equal(lastHeaders.get('x-staging-proxy-token'), token);
  pass('selective query is preserved; caller cookies and ingress token are discarded');
  const body = JSON.stringify({ operationId: 'synthetic-stable-operation' });
  const paymentStart = calls;
  assert.equal((await dispatch('/api/studio/bookings/synthetic/manual-upi', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body })).status, 503);
  assert.equal(lastBody, body); assert.equal(calls, paymentStart + 1);
  pass('synthetic payment operation body survives one dispatch without automatic retry or database mutation');
  const sizeStart = calls;
  assert.equal((await dispatch('/api/bookings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(1024 * 1024 + 1) })).status, 413);
  assert.equal(calls, sizeStart);
  pass('oversized upload is denied before Node');
  for (reply of ['redirect', 'html', 'large']) {
    const start = calls;
    const response = await dispatch('/api/studio/session');
    assert.equal(response.status, 502); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(calls, start + 1);
  }
  pass('redirect, HTML and oversized upstream responses fail closed without following or retrying');
  await runtime.setOptions(convertV4MiniflareOptions({ ...shared, workers: [{ ...options, bindings: { ...options.bindings, MIGRATION_ENABLED: 'false' } }] }));
  const disabledCalls = calls;
  assert.equal((await dispatch('/api/studio/session')).status, 503);
  assert.equal(calls, disabledCalls);
  assert.equal(await (await dispatch('/')).text(), 'public-static-canary');
  pass('edge rollback gate stops new API dispatch while static assets remain available');
  const healthCode = await build({ entryPoints: ['deploy/migration/healthIngress.ts'], bundle: true,
    platform: 'browser', target: 'es2022', format: 'esm', write: false });
  const healthOrigin = 'https://test.purvaphalguni.com';
  allowedApi = 'https://purvaphalguni-api-staging-v2.onrender.com';
  reply = 'node';
  await runtime.setOptions(convertV4MiniflareOptions({ ...shared, workers: [{ ...options,
    script: healthCode.outputFiles[0].text, serviceBindings: {}, bindings: {
      MIGRATION_MODE: 'health-only', MIGRATION_ENABLED: 'true', STAGING_API_ORIGIN: allowedApi,
      STAGING_FRONTEND_ORIGINS: healthOrigin, STAGING_PROXY_TOKEN: token,
    } }] }));
  const health = await runtime.dispatchFetch(healthOrigin + '/api/staging/health');
  assert.equal(health.status, 200); assert.equal(lastPath, '/healthz');
  assert.equal((await health.json()).status, 'process-ready');
  pass('standalone native health ingress maps the pinned Render origin to local Node liveness without touching website assets');
  assert.equal((await runtime.dispatchFetch(healthOrigin + '/api/studio/session')).status, 503);
  assert.equal(lastHeaders.get('origin'), healthOrigin);
  pass('single-origin health profile authenticates ingress but preserves the disabled backend');
  const blockedStart = calls;
  for (const path of ['/api/bookings', '/api/studio/bookings/synthetic/manual-upi', '/api/studio/notification-devices'])
    assert.equal((await runtime.dispatchFetch(healthOrigin + path, { method: 'POST' })).status, 404);
  assert.equal((await runtime.dispatchFetch(healthOrigin + '/api/studio/administration')).status, 404);
  assert.equal(calls, blockedStart);
  pass('native health profile never forwards bookings, payments, notification writes or administration reads');
  mkdirSync('build/migration', { recursive: true });
  writeFileSync('build/migration/native-runtime.json', JSON.stringify({
    classification: 'LOCAL WORKERD WITH LOOPBACK NODE; NOT DEPLOYED STAGING',
    passed: checks.length, checks, cloudAccess: false, firebaseAccess: false,
    cpuQuotaVerified: false, httpsUpstreamVerified: false,
  }, null, 2));
} finally {
  await runtime.dispose();
  await new Promise<void>(resolve => server.close(() => resolve()));
  if (previousGate === undefined) delete process.env.STUDIO_BACKEND_ENABLED;
  else process.env.STUDIO_BACKEND_ENABLED = previousGate;
}
