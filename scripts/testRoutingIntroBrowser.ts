/** Targeted local regression: no external backend or production writes. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || '../tools/browser/node_modules/playwright');
const root = path.resolve('dist');
const redirects = readFileSync(path.join(root, '_redirects'), 'utf8');
for (const route of ['/about', '/feedback', '/ram-shalaka', '/ayurveda/vata']) {
  assert.ok(redirects.includes(`${route} / 200\n`));
}
assert.ok(!redirects.includes('/index.html 200'), 'Pages would 308 /index.html back to /');
const app = express();
app.use('/api', (_req, res) => res.status(503).json({ error: 'Offline test backend' }));
app.use(express.static(root));
app.get('*', (_req, res) => res.sendFile(path.join(root, 'index.html')));
const server = app.listen(4198, '127.0.0.1');
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const origin = 'http://127.0.0.1:4198';
const localOnly = (route: any) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route("**/*", localOnly);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  console.log("desktop navigation");
  await page.goto(origin);
  await page.locator('#intro').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#intro').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Necessary Only', exact: true }).click();
  const noIntro = async () => assert.equal(await page.locator('#intro').count(), 0);
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await page.waitForURL('**/about');
  await page.getByRole('link', { name: 'RETURN HOME', exact: true }).click();
  await page.waitForURL(origin + '/');
  await noIntro();
  await page.getByRole('button', { name: 'About & Ethical Code', exact: true }).click();
  await page.waitForURL('**/about');
  for (const route of ['/about', '/feedback', '/ram-shalaka', '/ayurveda/vata', '/ayurveda/pitta', '/ayurveda/kapha']) {
    await page.goto(origin + route);
    assert.equal(await page.getByText('Lost among the stars', { exact: false }).count(), 0, route);
    await page.goto(origin);
    await noIntro();
  }
  // Exercise history navigation through the client router as well as direct loads.
  for (const route of ['/ram-shalaka', '/ayurveda/vata', '/about']) {
    await page.evaluate((route: string) => { history.pushState({}, '', route); dispatchEvent(new PopStateEvent('popstate')); }, route);
    await page.goBack();
    await noIntro();
  }
  await page.reload();
  await noIntro();
  await page.getByTitle('Experience Celestial Ignition again').click();
  await page.locator('#intro').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#intro').waitFor({ state: 'detached' });
  // Replay from secondary public routes must navigate home and survive the route effect.
  for (const route of ['/policy', '/ayurveda/vata', '/ayurveda/pitta', '/ayurveda/kapha']) {
    await page.goto(origin + route);
    await noIntro();
    await page.getByTitle('Experience Celestial Ignition again').click();
    await page.waitForURL(origin + '/');
    await page.locator('#intro').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#intro').waitFor({ state: 'detached' });
    await page.reload();
    await noIntro();
  }
  await page.goto(origin + '/unknown-intro-test');
  await page.getByText('Lost among the stars', { exact: false }).waitFor();
  const fresh = await context.newPage();
  await fresh.goto(origin);
  await fresh.locator('#intro').waitFor();
  await fresh.reload(); // Refresh even before completion must not replay.
  assert.equal(await fresh.locator('#intro').count(), 0);
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await mobile.route("**/*", localOnly);
  const phone = await mobile.newPage();
  const cdp = await mobile.newCDPSession(phone);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await phone.goto(origin);
  await phone.locator('#intro').waitFor();
  await phone.waitForTimeout(2500);
  assert.ok(await phone.locator('#name span').last().evaluate((el: HTMLElement) => Number(getComputedStyle(el).opacity) > 0));
  const capture = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync('/tmp/about-intro-mobile.png', Buffer.from(capture.data, 'base64'));
  await phone.locator('#intro').waitFor({ state: 'detached', timeout: 15000 });
  await phone.reload();
  assert.equal(await phone.locator('#intro').count(), 0);
  const reduced = await browser.newContext({ reducedMotion: 'reduce' });
  await reduced.route("**/*", localOnly);
  const quiet = await reduced.newPage();
  await quiet.goto(origin);
  await quiet.locator('#intro').waitFor({ state: 'detached', timeout: 5000 });
  console.log('PASS: header/footer, direct routes, history, refresh, new tab, manual replay, skip, custom 404, mobile 6x CPU and reduced motion');
} finally {
  await browser.close();
  server.close();
}
