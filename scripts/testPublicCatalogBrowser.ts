import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('../tools/browser/node_modules/playwright');
const origin = process.env.PUBLIC_CATALOG_TEST_URL || 'http://localhost:3000';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  const gallery = page.locator('#sixfold-journey');
  await gallery.getByText('Payable price:', { exact: true }).first().waitFor({ timeout: 45000 });
  const home = await gallery.innerText();
  assert.doesNotMatch(home, /Service prices are temporarily unavailable/);
  assert.equal((home.match(/Payable price:/g) || []).length, 6);
  assert.match(home, /Payable price:\s*₹[\d,]+/);
  assert.ok(await gallery.locator('[data-service-action^="Book"]').count(), 'A published active service must be bookable.');
  await page.evaluate(() => {
    history.pushState({ publicTab: 'services' }, '', location.pathname);
    dispatchEvent(new PopStateEvent('popstate', { state: { publicTab: 'services' } }));
  });
  await page.getByRole('heading', { name: /Consultation Modalities/ }).waitFor();
  const services = await page.locator('main').innerText();
  assert.equal((services.match(/Payable price:/g) || []).length, 6);
  assert.match(services, /Payable price:\s*₹[\d,]+/);
  assert.deepEqual(errors, []);
  const offline = await browser.newPage({ reducedMotion: 'no-preference', hasTouch: true });
  await offline.route('https://firestore.googleapis.com/**', (route: { abort: () => Promise<void> }) => route.abort());
  await offline.goto(origin, { waitUntil: 'domcontentloaded' });
  const offlineGallery = offline.locator('#sixfold-journey');
  await offlineGallery.scrollIntoViewIfNeeded();
  await offlineGallery.getByText('Price temporarily unavailable').first().waitFor({ timeout: 45000 });
  assert.equal(await offlineGallery.locator('article').count(), 6);
  assert.equal(await offlineGallery.getByText('Price temporarily unavailable').count(), 6);
  assert.equal(await offlineGallery.locator('[data-service-action^="Book"]').count(), 0);
  const focusedAction = async () => offlineGallery.locator('article button[tabindex="0"]').getAttribute('data-service-action');
  const initialFocus = await focusedAction();
  await offline.waitForFunction((previous: string | null) => document.querySelector('#sixfold-journey article button[tabindex="0"]')?.getAttribute('data-service-action') !== previous, initialFocus, { timeout: 8000 });
  const afterAutoplay = await focusedAction();
  assert.notEqual(initialFocus, afterAutoplay, 'Autoplay must continue offline.');
  const positionBefore = await offlineGallery.locator('article').first().getAttribute('style');
  await offlineGallery.locator('article').first().dispatchEvent('wheel', { deltaY: 100 });
  await offline.waitForTimeout(100);
  const positionAfter = await offlineGallery.locator('article').first().getAttribute('style');
  assert.notEqual(positionBefore, positionAfter, 'The carousel must respond while pricing is offline.');
  const beforeDrag = await focusedAction();
  await offlineGallery.locator('.touch-pan-y').dispatchEvent('mousedown', { button: 0, clientX: 200, clientY: 200 });
  await offlineGallery.locator('.touch-pan-y').dispatchEvent('mouseup', { button: 0, clientX: 100, clientY: 200 });
  assert.notEqual(beforeDrag, await focusedAction(), 'Dragging must move the carousel offline.');
  const beforeSwipe = await focusedAction();
  await offlineGallery.locator('.touch-pan-y').evaluate((element: Element) => {
    const start = new Touch({ identifier: 1, target: element, clientX: 200, clientY: 200 });
    const end = new Touch({ identifier: 1, target: element, clientX: 100, clientY: 200 });
    element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start], changedTouches: [start] }));
    element.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [end] }));
  });
  assert.notEqual(beforeSwipe, await focusedAction(), 'Swiping must move the carousel offline.');
  await offline.close();
  console.log('Public catalog browser checks passed: published prices render; offline cards remain visible without booking.');
} finally {
  await browser.close();
}
