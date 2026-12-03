/** V-003: all network calls intercepted in memory; no visitor/provider data. */
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { acceptAll, rejectOptional, clearConsentRecord, canUseFunctional, getThirdPartyServices, saveCustomPreferences } from '../services/consentManagerService';
import { getIPLocation, resolveLocation } from '../services/locationService';

const original = { fetch: globalThis.fetch, window: Object.getOwnPropertyDescriptor(globalThis, 'window'), storage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
const storage = new Map<string, string>();
const events = new EventTarget();
let calls: { url: string; init?: RequestInit }[] = [];
const ipResponse = () => Response.json({ ip: '192.0.2.1', country: 'IN', region: 'DL', loc: '28.6,77.2' });
Object.defineProperty(globalThis, 'window', { configurable: true, value: events });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
} });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: {
  getCurrentPosition: (_ok: unknown, fail: (error: unknown) => void) => fail({ code: 1, PERMISSION_DENIED: 1 }),
} } });
beforeEach(() => {
  clearConsentRecord(); storage.clear(); calls = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    assert.equal(String(input), 'https://ipinfo.io/json');
    return ipResponse();
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = original.fetch;
  for (const [key, descriptor] of [['window', original.window], ['localStorage', original.storage], ['navigator', original.navigator]] as const) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

for (const state of ['first visit', 'rejected', 'withdrawn']) {
  test(`V003 ${state}: direct IP lookup and browser-denied fallback send no optional requests`, async () => {
    if (state === 'rejected') rejectOptional();
    if (state === 'withdrawn') { acceptAll(); clearConsentRecord(); }
    await assert.rejects(getIPLocation(), /consent/i);
    await assert.rejects(resolveLocation(), { code: 'LOCATION_REQUIRED' });
    assert.equal(calls.length, 0);
  });
}

test('V003 functional acceptance permits IP fallback; rejecting it again blocks subsequent calls', async () => {
  saveCustomPreferences({ functional: true });
  const result = await resolveLocation({ skipBrowserLocation: true });
  assert.equal(result.source, 'ip');
  assert.equal(result.place, 'New Delhi, India');
  assert.equal(calls.length, 1);
  rejectOptional();
  await assert.rejects(getIPLocation(), /consent/i);
  assert.equal(calls.length, 1);
});

for (const record of [
  { version: 'old', timestamp: Date.now(), preferences: { necessary: true, functional: true, analytics: false, marketing: false } },
  { version: '1.0', timestamp: 'invalid', preferences: { necessary: true, functional: true, analytics: false, marketing: false } },
  { version: '1.0', timestamp: Date.now(), preferences: { necessary: true, functional: 'true', analytics: false, marketing: false } },
  { version: '1.0', timestamp: Date.now(), preferences: { necessary: true, functional: true } },
  { version: '1.0', timestamp: Date.now(), preferences: { necessary: false, functional: true, analytics: false, marketing: false } },
]) {
  test(`V003 invalid/stale consent fails closed: ${JSON.stringify(record)}`, async () => {
    storage.set('purva_cookie_consent', JSON.stringify(record));
    assert.equal(canUseFunctional(), false);
    await assert.rejects(getIPLocation(), /consent/i);
    assert.equal(calls.length, 0);
  });
}

for (const crossTab of [false, true]) {
  test(`V003 withdrawal cancels an in-flight lookup and ignores stale results (${crossTab ? 'storage' : 'local event'})`, async () => {
    acceptAll();
    let complete!: (response: Response) => void;
    let signal: AbortSignal | null | undefined;
    globalThis.fetch = ((_input, init) => { signal = init?.signal; return new Promise<Response>(resolve => { complete = resolve; }); }) as typeof fetch;
    const pending = getIPLocation();
    if (crossTab) { storage.clear(); events.dispatchEvent(new Event('storage')); }
    else rejectOptional();
    complete(ipResponse()); // The interceptor deliberately ignores abort.
    await assert.rejects(pending, /consent|abort/i);
    assert.equal(signal?.aborted, true);
  });
}

test('V003 browser geolocation and preferred manual city remain available without functional consent', async () => {
  rejectOptional();
  const manual = { latitude: 28.6, longitude: 77.2, place: 'Synthetic City', timezone: 5.5, source: 'manual' as const };
  assert.deepEqual(await resolveLocation({ preferredLocation: manual }), manual);
  const nav = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: {
    getCurrentPosition: (ok: (position: unknown) => void) => ok({ coords: { latitude: 28.6, longitude: 77.2 } }),
  } } });
  try { assert.equal((await resolveLocation()).source, 'browser'); }
  finally { Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav }); }
  assert.equal(calls.length, 0);
});

test('V003 optional provider failure/explicit skip retains manual-location fallback', async () => {
  acceptAll();
  globalThis.fetch = (async () => { calls.push({ url: 'intercepted failure' }); return new Response('', { status: 503 }); }) as typeof fetch;
  await assert.rejects(resolveLocation({ skipBrowserLocation: true }), { code: 'LOCATION_REQUIRED' });
  await assert.rejects(resolveLocation({ skipBrowserLocation: true, skipIPLocation: true }), { code: 'LOCATION_REQUIRED' });
  assert.equal(calls.length, 1);
});

test('V003 page fonts are local, licensed and cover all existing families/styles', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/);
  assert.match(html, /fonts\/public-fonts\.css/);
  const css = readFileSync('public/fonts/public-fonts.css', 'utf8');
  assert.doesNotMatch(css, /https?:\/\//);
  for (const family of ['Cormorant Garamond', 'Inter', 'Noto Serif Devanagari', 'JetBrains Mono', 'Plus Jakarta Sans']) assert.ok(css.includes(family));
  assert.match(css, /font-style: italic/);
  for (const [, file] of css.matchAll(/url\(['"]?([^)'" ]+)['"]?\)/g)) {
    assert.ok(existsSync(path.join('public/fonts', file)), file);
    assert.equal(readFileSync(path.join('public/fonts', file)).subarray(0, 4).toString(), 'wOF2');
  }
  const manifest = JSON.parse(readFileSync('public/fonts/manifest.json', 'utf8'));
  for (const asset of manifest.assets) assert.equal(createHash('sha256').update(readFileSync(path.join('public/fonts', asset.file))).digest('hex'), asset.sha256);
  for (const family of ['cormorantgaramond', 'inter', 'notoserifdevanagari', 'jetbrainsmono', 'plusjakartasans']) assert.match(readFileSync(`public/fonts/${family}-OFL.txt`, 'utf8'), /SIL OPEN FONT LICENSE/);
});

test('V003 disclosures describe optional IP processing and omit the retired font CDN', () => {
  const services = getThirdPartyServices();
  assert.ok(!services.some(s => /Google Fonts CDN/.test(s.name)));
  assert.equal(services.find(s => s.name === 'IPinfo.io')?.category, 'functional');
  assert.match(services.find(s => s.name === 'IPinfo.io')?.purpose || '', /consent/i);
});

test('V003 malformed JSON and unavailable consent storage deny optional processing', async () => {
  storage.set('purva_cookie_consent', '{');
  await assert.rejects(getIPLocation(), /consent/i);
  const get = localStorage.getItem;
  localStorage.getItem = () => { throw new Error('Synthetic storage unavailable'); };
  try { await assert.rejects(getIPLocation(), /consent/i); }
  finally { localStorage.getItem = get; }
  assert.equal(calls.length, 0);
});

test('V003 IPinfo receives neither cookies nor a page referrer after explicit consent', async () => {
  acceptAll();
  await getIPLocation();
  assert.equal(calls[0].init?.credentials, 'omit');
  assert.equal(calls[0].init?.referrerPolicy, 'no-referrer');
});


for (const method of ['setItem', 'removeItem'] as const) {
  test(`V003 failed ${method} during rejection/withdrawal cannot retain optional authorization`, async () => {
    acceptAll();
    const original = localStorage[method];
    localStorage[method] = () => { throw new Error('Synthetic blocked consent write'); };
    try {
      if (method === 'setItem') rejectOptional();
      else clearConsentRecord();
      assert.equal(canUseFunctional(), false);
      await assert.rejects(getIPLocation(), /consent/i);
      assert.equal(calls.length, 0);
    } finally { Reflect.set(localStorage, method, original); clearConsentRecord(); }
  });
}
