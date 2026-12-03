/**
 * Public route and homepage-scroll regression, run against the built `dist/`.
 * The server applies the generated `_redirects` the way Cloudflare Pages does:
 * a destination of `/index.html` is normalised to a 308 back to `/`, which is
 * what sent every nested route to the Hero before this test existed.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { PUBLIC_APP_PATHS, cloudflareAppRedirects } from '../src/shared/appRoutes';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || '../tools/browser/node_modules/playwright');
const root = path.resolve('dist');
const generated = readFileSync(path.join(root, '_redirects'), 'utf8');
assert.equal(generated, cloudflareAppRedirects(), 'dist/_redirects must match the route table');
assert.ok(!generated.includes('/index.html 200'), 'Pages normalises /index.html to a 308 back to /');

const rewrites = new Map(
  generated.trim().split('\n').map(line => {
    const [from, to, status] = line.split(' ');
    return [from, { to, status }];
  })
);

const EXPECTED: Record<string, string> = {
  '/': 'The sky is a map.',
  '/about': 'Where Ancient Wisdom Meets Modern Curiosity',
  '/feedback': 'YOUR VOICE MATTERS',
  '/login': 'Welcome!',
  '/policy': 'Policy Information',
  '/policy/privacy': 'Policy Information',
  '/policy/terms': 'Policy Information',
  '/privacy-policy': 'Privacy Policy',
  '/refund-policy': 'Refund Cancellation and Rescheduling',
  '/terms-and-conditions': 'Terms and Conditions',
  '/audio-library': 'Audio Library',
  '/gallery': 'Celestial Gallery',
  '/wishlist': "The Founder's Wishlist",
  '/client': 'You must be signed in to view the Client Health Portal',
  '/affiliate': 'Sign In Required',
  '/affiliated': 'Sign In Required',
  '/ram-shalaka': 'Ram Shalaka',
  '/ayurveda/kapha': 'Kapha',
  '/ayurveda/pitta': 'Pitta',
  '/ayurveda/vata': 'Vata',
};

const app = express();
app.use('/api', (_req, res) => res.status(503).json({ error: 'Offline test backend' }));
app.use((req, res, next) => {
  const rule = rewrites.get(req.path);
  if (!rule) return next();
  if (rule.to === '/index.html') return res.redirect(308, '/');
  return res.status(200).sendFile(path.join(root, 'index.html'));
});
app.use(express.static(root, { index: 'index.html', extensions: [] }));
app.get('*', (_req, res) => res.status(404).sendFile(path.join(root, '404.html')));
const server = app.listen(4199, '127.0.0.1');
const origin = 'http://127.0.0.1:4199';
const localOnly = (route: any) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

async function openPage(context: any) {
  await context.route('**/*', localOnly);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  return page;
}
async function expectText(page: any, text: string, message: string) {
  await page.waitForFunction((value: string) => document.body.innerText.replace(/\s+/g, ' ').includes(value), text, { timeout: 20000 })
    .catch(async () => {
      const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 240);
      throw new Error(`${message} (missing "${text}") | got: ${body}`);
    });
}
async function leaveIntro(page: any) {
  if (await page.locator('#intro').count()) {
    await page.keyboard.press('Escape');
    await page.locator('#intro').waitFor({ state: 'detached' });
  }
}
async function acceptConsent(page: any) {
  for (const label of ['Necessary Only', 'Yes ✓', 'Yes']) {
    const button = page.getByRole('button', { name: label, exact: true });
    if (await button.count() && await button.isVisible().catch(() => false)) { await button.click().catch(() => {}); return; }
  }
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await openPage(desktop);

  for (const route of PUBLIC_APP_PATHS.filter(route => route !== '/admin')) {
    const response = await page.goto(origin + route, { waitUntil: 'load' });
    assert.equal(response?.status(), 200, `${route} must be served by the SPA rewrite`);
    assert.equal(new URL(page.url()).pathname, route, `${route} must stay in the address bar`);
    await leaveIntro(page);
    const expected = EXPECTED[route];
    if (expected) await expectText(page, expected, `${route} must render its own page`);
    const body = await page.locator('body').innerText();
    assert.ok(!body.includes('Lost among the stars'), `${route} must not show the 404 page`);
    assert.notEqual((await page.locator('h1').first().innerText().catch(() => '')).trim(), 'The sky is a map.', `${route} must not fall back to the homepage hero`);
  }

  // Trailing slash aliases resolve to the same page.
  for (const route of ['/about/', '/privacy-policy/', '/policy/privacy/', '/gallery/']) {
    const response = await page.goto(origin + route, { waitUntil: 'load' });
    assert.equal(response?.status(), 200, `${route} must be served`);
    await expectText(page, EXPECTED[route.replace(/\/$/, '')], `${route} must render its page`);
  }

  // Refresh and history navigation on a nested route.
  await page.goto(origin + '/about', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await leaveIntro(page);
  assert.equal(new URL(page.url()).pathname, '/about', 'refresh must not redirect to /');
  await expectText(page, EXPECTED['/about'], 'refreshing /about must render the About page');
  await page.goto(origin + '/gallery', { waitUntil: 'load' });
  await page.goBack({ waitUntil: 'load' });
  await leaveIntro(page);
  assert.equal(new URL(page.url()).pathname, '/about', 'history back must return to /about');
  await page.goForward({ waitUntil: 'load' });
  assert.equal(new URL(page.url()).pathname, '/gallery', 'history forward must return to /gallery');
  await page.goto(origin + '/definitely-not-a-route', { waitUntil: 'load' });
  await expectText(page, 'Lost among the stars', 'unknown routes show the 404 page');

  // Homepage: every section mounted, wheel and keyboard scrolling reach the bottom.
  for (const [label, viewport] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]] as const) {
    const context = await browser.newContext(viewport as any);
    const home = await openPage(context);
    await home.goto(origin + '/', { waitUntil: 'load' });
    await leaveIntro(home);
    await acceptConsent(home);
    await home.locator('main section').first().waitFor();
    await home.waitForFunction(() => document.querySelectorAll('main section').length >= 10, null, { timeout: 25000 })
      .catch(async () => { throw new Error(`${label}: homepage mounted only ${await home.evaluate(() => document.querySelectorAll('main section').length)} sections`); });
    const mounted = await home.evaluate(() => ({
      sections: document.querySelectorAll('main section').length,
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: innerHeight,
      overflowY: getComputedStyle(document.body).overflowY,
    }));
    assert.ok(mounted.sections >= 10, `${label}: homepage must mount every section (got ${mounted.sections})`);
    assert.ok(mounted.scrollHeight > mounted.viewportHeight + 1000, `${label}: homepage must be taller than the viewport`);
    assert.notEqual(mounted.overflowY, 'hidden', `${label}: the page must not be scroll-locked`);
    if (label === 'desktop') {
      await home.mouse.move(200, 400);
      await home.mouse.wheel(0, 2500);
      await home.waitForTimeout(700);
      assert.ok(await home.evaluate(() => scrollY) > 0, `${label}: wheel scrolling must move the page`);
      // Lazy sections keep growing the document, so press End until the bottom holds.
      for (let attempt = 0; attempt < 6; attempt++) {
        await home.keyboard.press('End');
        await home.waitForTimeout(800);
        if (await home.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 8)) break;
      }
      assert.ok(await home.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 8), `${label}: keyboard must reach the bottom`);
      const headerPosition = await home.evaluate(() => getComputedStyle(document.querySelector('header')!).position);
      assert.ok(['sticky', 'fixed'].includes(headerPosition), `${label}: header must stay sticky (got ${headerPosition})`);
    } else {
      const cdp = await context.newCDPSession(home);
      const before = await home.evaluate(() => scrollY);
      // A real touch swipe: Chromium's Input.synthesizeScrollGesture does not
      // deliver touch scrolling in headless mode, but touch events do.
      const steps = 12;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 680 }] });
      for (let step = 1; step <= steps; step++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 680 - (520 * step) / steps }] });
        await home.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await home.waitForTimeout(700);
      assert.ok(await home.evaluate(() => scrollY) > before, `${label}: touch scrolling must move the page`);
    }
    await context.close();
  }

  // Footer navigation reaches the legal and library pages.
  const footer = await openPage(desktop);
  await footer.goto(origin + '/', { waitUntil: 'load' });
  await leaveIntro(footer);
  await acceptConsent(footer);
  for (const [label, route] of [['Privacy Policy', '/privacy-policy'], ['Terms and Conditions', '/terms-and-conditions'], ['Refund Policy', '/refund-policy'], ['Audio Library', '/audio-library'], ['Gallery', '/gallery'], ["Founder's Wishlist", '/wishlist']] as const) {
    await footer.goto(origin + '/', { waitUntil: 'load' });
    await leaveIntro(footer);
    await acceptConsent(footer);
    await Promise.all([footer.waitForURL((url: URL) => !url.pathname.endsWith('/') || url.pathname === '/', { timeout: 20000 }), footer.locator('footer button', { hasText: label }).first().click()]);
    await footer.waitForTimeout(1200);
    assert.equal(new URL(footer.url()).pathname, route, `footer link ${label} must open ${route}`);
    await expectText(footer, EXPECTED[route], `footer link ${label} must render ${route}`);
  }
  await desktop.close();
  console.log('PASS: every public route renders directly, on refresh and through history; footer links resolve; homepage mounts and scrolls on desktop and phone; unknown routes show the 404 page');
} finally {
  await browser.close();
  server.close();
}
