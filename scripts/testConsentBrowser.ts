/** Loopback-only V-003 browser regression. All nonlocal requests are intercepted. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || '../tools/browser/node_modules/playwright');
const vite = await createServer({ configFile: false, plugins: [react(), tailwindcss()], server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await vite.listen();
const origin = `http://127.0.0.1:${(vite.httpServer!.address() as { port: number }).port}`;
const html = await vite.transformIndexHtml('/__consent_fixture', readFileSync('index.html', 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ''));
const fixture = '/scripts/fixtures/consentBrowser.tsx';
const browser = await chromium.launch({ headless: true, args: ['--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'] });
let passed = 0, failed = 0;
async function check(name: string, run: (page: any, requests: string[]) => Promise<void>) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const requests: string[] = [];
  await context.route('**/*', async (route: any) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) {
      if (url.pathname === '/__consent_fixture') return route.fulfill({ status: 200, contentType: 'text/html', body: html });
      return route.continue();
    }
    requests.push(url.hostname);
    if (url.hostname === 'ipinfo.io') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '192.0.2.1', country: 'IN', region: 'DL', loc: '28.6,77.2' }) });
    if (url.hostname === 'jagannatha-hora-359167915530.europe-west1.run.app') {
      const bodies = ['Lagna','Sun','Moon','Mars','Mercury','Jupiter','Venus','Saturn','Rahu','Ketu'];
      const d1 = Object.fromEntries(bodies.map((name, i) => [name, { sign: 'Aries', longitude: i * 2 }]));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        birth_details: { request_settings: { ayanamsa_mode: 'LAHIRI' } },
        horoscope: { divisional_charts: { 'D-1_rasi': d1 } }, engine_revision: 2,
      }) });
    }
    // No real provider is contacted, including Fonts/CDNs on the baseline.
    return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
  });
  await context.addInitScript(() => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition: (_ok: unknown, fail: (e: unknown) => void) => fail({ code: 1, PERMISSION_DENIED: 1 }),
  } }));
  const page = await context.newPage();
  page.on('dialog', (dialog: any) => dialog.accept());
  try {
    await page.goto(origin + '/__consent_fixture');
    await page.evaluate(async (url: string) => (await import(url)).mount(), fixture);
    await page.getByRole('button', { name: 'Accept All', exact: true }).waitFor();
    await run(page, requests);
    console.log(`PASS ${name}`); passed++;
  } catch (error) { console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`); failed++; }
  finally { await context.close(); }
}
async function resolve(page: any) {
  return page.evaluate(async (url: string) => {
    const { location } = await import(url);
    try { return (await location.resolveLocation({ skipBrowserLocation: true })).source; }
    catch (error) { return (error as { code?: string }).code; }
  }, fixture);
}
try {
  for (const state of ['first visit', 'rejected', 'accepted', 'withdrawn']) {
    await check(state, async (page, requests) => {
      if (state === 'rejected') await page.getByRole('button', { name: 'Necessary Only', exact: true }).click();
      if (state === 'accepted' || state === 'withdrawn') await page.getByRole('button', { name: 'Accept All', exact: true }).click();
      if (state === 'withdrawn') {
        assert.equal(await resolve(page), 'ip');
        await page.getByRole('button', { name: 'Open cookie settings', exact: true }).click();
        await page.getByRole('button', { name: 'Withdraw Consent', exact: true }).click();
        await page.getByRole('button', { name: 'Accept All', exact: true }).waitFor();
      }
      const before = requests.filter(h => h === 'ipinfo.io').length;
      assert.equal(await resolve(page), state === 'accepted' ? 'ip' : 'LOCATION_REQUIRED');
      assert.equal(requests.filter(h => h === 'ipinfo.io').length - before, state === 'accepted' ? 1 : 0);
      if (state === 'accepted' || state === 'rejected') {
        await page.reload();
        await page.evaluate(async (url: string) => (await import(url)).mount(), fixture);
        await page.getByRole('button', { name: 'Open cookie settings', exact: true }).waitFor();
        assert.equal(await resolve(page), state === 'accepted' ? 'ip' : 'LOCATION_REQUIRED');
      }
      assert.ok(!requests.some(h => /^fonts\.(googleapis|gstatic)\.com$/.test(h)));
    });
  }
  await check('all five local typefaces load, including Devanagari and italic', async (page, requests) => {
    const loaded = await page.evaluate(async () => {
      const specs = ['400 20px "Inter"', '400 20px "Cormorant Garamond"', 'italic 400 20px "Cormorant Garamond"', '400 20px "Noto Serif Devanagari"', '400 20px "JetBrains Mono"', '400 20px "Plus Jakarta Sans"'];
      return Promise.all(specs.map(async spec => (await document.fonts.load(spec, spec.includes('Devanagari') ? 'ज्योतिष' : 'Sample')).length > 0));
    });
    assert.deepEqual(loaded, Array(6).fill(true));
    assert.deepEqual(requests, []);
  });
  await check('manual city selection works after rejection without IP lookup', async (page, requests) => {
    await page.getByRole('button', { name: 'Necessary Only', exact: true }).click();
    await page.getByRole('button', { name: 'Choose manual city', exact: true }).click();
    await page.getByRole('button', { name: 'New Delhi, India', exact: true }).click();
    const result = await page.evaluate(async (url: string) => {
      const { chart } = await import(url);
      const result = await chart.generateCurrentSkyChart({ preferredLocation: (window as any).syntheticLocation });
      return { ...result.location, validChart: result.normalized.isValid };
    }, fixture);
    assert.equal(result.source, 'manual');
    assert.equal(result.validChart, true);
    assert.equal(result.place, 'New Delhi, India');
    assert.ok(!requests.includes('ipinfo.io'));
  });
} finally { await browser.close(); await vite.close(); }
console.log(JSON.stringify({ passed, failed, hostedRequests: 0 }));
if (failed) process.exitCode = 1;
