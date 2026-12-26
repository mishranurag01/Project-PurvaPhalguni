import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { createRenderWake, wakeElapsed, wakeStatusLabel } from '../services/renderWake';
import { affirmationDay, dailyAffirmation, millisecondsUntilNextAffirmation } from '../utils/dailyAffirmation';
import { DailyAffirmation } from '../components/public/DailyAffirmation';
import { RenderWakeControl, renderWakeTimerStyle } from '../../studio/src/RenderWakeControl';
import { wakeRequest } from '../../deploy/staging/wake';
import { stagingProxy } from '../../deploy/staging/proxy';
import { RENDER_STAGING_ORIGIN } from '../../deploy/migration/healthConfig';
const origin = 'https://test.purvaphalguni.com';
const env = { STAGING_API_ORIGIN: RENDER_STAGING_ORIGIN, STAGING_FRONTEND_ORIGINS: origin,
  STAGING_PROXY_TOKEN: 'x'.repeat(48), ASSETS: { fetch: async () => new Response('asset') },
  WAKE_RATE_LIMIT: { fetch: async () => new Response(null, { status: 204 }) } };
const request = () => new Request(origin + '/api/wake');
test('same-tab activations join one in-flight request; failed checks can retry after bounded cooldown', async () => {
  let count = 0, time = 0;
  let resolve!: (r: Response) => void;
  const wake = createRenderWake(async (_url, init) => {
    count++; assert.equal(init?.credentials, 'omit'); assert.equal(init?.method, 'GET');
    return new Promise<Response>(r => { resolve = r; });
  }, () => time);
  const first = wake(); const second = wake(); assert.equal(first, second); assert.equal(count, 1);
  resolve(Response.json({ status: 'process-ready' })); assert.equal(await first, 'online');
  assert.equal(await wake(), 'limited'); time = 5000;
  const retry = wake(); resolve(Response.json({ status: 'wrong' })); assert.equal(await retry, 'unavailable');
  time = 10000; const third = wake(); resolve(new Response('bad', { status: 503 })); assert.equal(await third, 'proxy-error');
});
test('timeouts do not imply readiness and retries are manual', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let count = 0;
  const wake = createRenderWake(async (_url, init) => { count++; return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('timeout')));
  }); });
  const result = wake(); t.mock.timers.tick(65000); assert.equal(await result, 'timeout'); assert.equal(count, 1);
});
test('network, non-JSON, redirects and rate limit failures never become online', async () => {
  for (const response of [new Response('html'), Response.json({ status: 'online' }), Response.json({}, { status: 429 })]) {
    assert.notEqual(await createRenderWake(async () => response)(), 'online');
  }
  assert.equal(await createRenderWake(async () => { throw Error('network'); })(), 'unavailable');
  assert.equal(await createRenderWake(async () => Response.json({}, { status: 504 }))(), 'timeout');
});
test('Render status stays neutral until a request, transitions checking to waking, and only a verified result reports online', () => {
  assert.equal(wakeStatusLabel('unchecked', 0), 'Not checked');
  assert.doesNotMatch(wakeStatusLabel('unchecked', 0), /error|offline|online/i);
  assert.equal(wakeStatusLabel('checking', 0), 'Sending a secure health check to Render…');
  assert.match(wakeStatusLabel('checking', 30), /Still waking Render/);
  assert.match(wakeStatusLabel('checking', 50), /taking longer than usual/);
  assert.equal(wakeStatusLabel('online', 4, 'online'), 'Render is online and responding.');
  assert.match(wakeStatusLabel('error', 60, 'timeout'), /did not respond within 65 seconds/i);
  assert.match(wakeStatusLabel('error', 3, 'unavailable'), /could not be verified/i);
  assert.match(wakeStatusLabel('limited', 0, 'limited'), /wait/i);
});
test('timer continues through the full bounded wake request; initial UI is accessible', () => {
  assert.equal(wakeElapsed(1000, 1000), 0); assert.equal(wakeElapsed(0, 29000), 29);
  assert.equal(wakeElapsed(0, 30000), 30); assert.equal(wakeElapsed(0, 99000), 65);
  const html = renderToStaticMarkup(<RenderWakeControl />);
  assert.match(html, /Recheck Render/); assert.match(html, /Checking/); assert.doesNotMatch(html, /Online/);
  assert.equal(renderWakeTimerStyle.fontSize, 14);
  // The current contract is a one-way reveal, not an expandable/collapsible panel.
  const affirmation = renderToStaticMarkup(<DailyAffirmation />);
  assert.match(affirmation, /<button\b/);
  assert.match(affirmation, /type="button"/);
  assert.doesNotMatch(affirmation, /aria-label="Reveal your Affirmation of the Day"/);
  assert.match(affirmation, /aria-label="Affirmation of the Day"/);
  assert.match(affirmation, /A message waiting for you/);
  assert.match(affirmation, /Affirmation of the Day/);
  assert.doesNotMatch(affirmation, /role="status"/);
  const component = readFileSync('src/components/public/DailyAffirmation.tsx', 'utf8');
  assert.match(component, /role="status" aria-live="polite"/);
  assert.match(component, /A little reminder, just for you\./);
});
test('affirmations rotate exactly at 04:00 IST and remain stable without browser storage', () => {
  const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let randomCalls = 0;
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues: (values: Uint32Array) => {
        values[0] = randomCalls++ === 0 ? 0 : 0xffffffff;
        return values;
      },
    } as unknown as Crypto,
  });
  if (windowDescriptor?.configurable) Reflect.deleteProperty(globalThis, 'window');

  try {
    const beforeRollover = new Date('2026-11-09T22:29:59Z');
    const rollover = new Date('2026-11-09T22:30:00Z');
    const laterThatDay = new Date('2026-11-10T22:29:59Z');
    assert.equal(affirmationDay(rollover), affirmationDay(beforeRollover) + 1);
    assert.equal(millisecondsUntilNextAffirmation(beforeRollover), 1000);
    assert.equal(millisecondsUntilNextAffirmation(rollover), 86400000);
    const currentDayText = dailyAffirmation(new Date('2026-11-09T00:00:00Z'));
    assert.equal(dailyAffirmation(beforeRollover), currentDayText);
    const nextDayText = dailyAffirmation(rollover);
    assert.notEqual(nextDayText, currentDayText);
    assert.equal(dailyAffirmation(laterThatDay), nextDayText);
    assert.equal(randomCalls, 2);
  } finally {
    if (cryptoDescriptor) Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
    else Reflect.deleteProperty(globalThis, 'crypto');
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
  }
});
test('edge reaches only pinned healthz, drops credentials and strips release metadata under concurrent load', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    calls++; assert.equal(url, RENDER_STAGING_ORIGIN + '/healthz'); assert.equal(init?.method, 'GET');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('authorization'), null); assert.equal(headers.get('cookie'), null);
    assert.equal(headers.get('x-staging-proxy-token'), env.STAGING_PROXY_TOKEN);
    return Response.json({ status: 'process-ready', releaseId: 'PRIVATE', adminContract: 'PRIVATE' });
  };
  const responses = await Promise.all(Array.from({ length: 20 }, () => stagingProxy(new Request(origin + '/api/wake', {
    headers: { authorization: 'Bearer private', cookie: 'private' },
  }), env, fetcher)));
  for (const r of responses) { assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.deepEqual(await r.json(), { status: 'process-ready' }); }
  assert.equal(calls, 20); // no unsafe cross-isolate shared promise or cached online claim
});
test('edge denies wrong methods, origins, backends, absent limits and exhausted limits', async () => {
  let calls = 0; const fetcher = async () => { calls++; return Response.json({ status: 'process-ready' }); };
  for (const [req, config, status] of [
    [new Request(origin + '/api/wake', { method: 'POST' }), env, 404],
    [new Request(origin + '/api/wake', { headers: { origin: 'https://evil.example.com' } }), env, 403],
    [new Request(origin + '/api/wake', { headers: { 'sec-fetch-site': 'cross-site' } }), env, 403],
    [request(), { ...env, STAGING_API_ORIGIN: 'https://evil.example.com' }, 503],
    [request(), { ...env, WAKE_RATE_LIMIT: undefined }, 503],
    [request(), { ...env, WAKE_RATE_LIMIT: { fetch: async () => new Response(null, { status: 429 }) } }, 429],
    [new Request('https://evil.example.com/api/wake'), env, 503],
    [new Request(origin + '/api/wake?target=evil'), env, 403],
  ] as const) assert.equal((await wakeRequest(req, config, fetcher)).status, status);
  assert.equal(calls, 0);
});
test('edge validates actual health payload and never follows redirect or HTML fallback', async () => {
  for (const r of [Response.json({ status: 'other' }), new Response('html'), new Response(null, { status: 302 }), Response.json({}, { status: 503 })])
    assert.notEqual((await wakeRequest(request(), env, async () => r)).status, 200);
});
test('public activation wiring is fire-and-forget and every service opens its booking context', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  assert.match(read('src/components/public/HeroSection.tsx'), /<DailyAffirmation/);
  const affirmation = read('src/components/public/DailyAffirmation.tsx');
  assert.match(affirmation, /onClick=\{\(\) => \{[^}]*\bvoid wakeRender\(\);/);
  assert.match(read('src/App.tsx'), /const openSignIn = \(\) => \{\s*void wakeRender/);
  assert.match(read('src/components/auth/UnifiedLoginPage.tsx'), /void wakeRender\(\);\s*setAuthMode\('register'\)/);
  const context = read('src/context/PracticeContext.tsx');
  assert.match(context, /setPreselectedService\(service\);\s*navigateTo\('\/booking'\)/);
  assert.doesNotMatch(context, /if \(!service\.isActive\) return/);
  assert.match(context, /if \(target === '\/login' \|\| target === '\/booking'\) void wakeRender\(\)/);
  assert.doesNotMatch(read('src/components/public/ServicesPage.tsx'), /if \(service\.isActive\) onBookService/);
  assert.match(read('src/components/public/ServicesSection.tsx'), /data-service-action=\{published \? `Open/);
  assert.doesNotMatch(read('src/components/public/ServicesSection.tsx'), /Locked — coming soon|LockKeyhole/);
  assert.match(read('studio/src/StudioWorkspace.tsx'), /<RenderWakeControl/);
  assert.doesNotMatch(read('src/components/admin/AdminAccessGate.tsx'), /RenderWakeControl|wakeRender/);
  assert.match(read('src/services/studio/studioApi.ts'), /first trusted session request also wakes a sleeping Render instance/);
});

test('private budget service bounds per-client and total requests and fails closed', async () => {
  const { wakeBudget } = await import('../../deploy/staging/wakeBudget');
  let total = 0, client = 0;
  const budget = { PER_CLIENT: { limit: async () => ({ success: ++client <= 3 }) },
    TOTAL: { limit: async () => ({ success: ++total <= 2 }) } };
  const checks = await Promise.all(Array.from({ length: 20 }, () => wakeBudget(new Request('https://wake-budget/limit', { method: 'POST' }), budget)));
  assert.equal(checks.filter(r => r.status === 204).length, 2);
  assert.equal(checks.filter(r => r.status === 429).length, 18);
  assert.equal((await wakeBudget(new Request('https://wake-budget/limit', { method: 'POST' }), {
    ...budget, PER_CLIENT: { limit: async () => { throw Error('private'); } },
  })).status, 503);
});

test('edge health timeout stays bounded and returns failure without retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const pending = wakeRequest(request(), env, async (_url, init) => {
    calls++;
    return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(Error('timeout'))));
  });
  // Let the budget service resolve and the health request start.
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  t.mock.timers.tick(60000);
  const response = await pending;
  assert.equal(response.status, 504); assert.equal(calls, 1);
});

test('independent Studio health profile preserves its exact two approved hostnames and configuration', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json({ status: 'process-ready' }); };
  const studio = { ...env, STAGING_STUDIO_ORIGIN: 'https://studio-purvaphalguni.pages.dev' };
  for (const hostname of ['https://studio-purvaphalguni.pages.dev', 'https://studio.purvaphalguni.com'])
    assert.equal((await wakeRequest(new Request(hostname + '/api/wake'), studio, fetcher, { studio: true })).status, 200);
  for (const hostname of ['https://purvaphalguni.com', origin, 'https://evil.example.com'])
    assert.equal((await wakeRequest(new Request(hostname + '/api/wake'), studio, fetcher, { studio: true })).status, 503);
  assert.equal((await wakeRequest(new Request('https://studio.purvaphalguni.com/api/wake'), {
    ...studio, STAGING_STUDIO_ORIGIN: 'https://evil.example.com',
  }, fetcher, { studio: true })).status, 503);
  assert.equal(calls, 2);
});
