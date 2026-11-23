import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SixfoldJourney } from '../src/components/public/SixfoldJourney';
import { ChartStatusDisplay } from '../src/components/public/ChartStatusDisplay';
import { DEMO_SERVICES } from '../src/services/demoData';

const require = createRequire(import.meta.url);
const { chromium } = require('../tools/browser/node_modules/playwright');
const origin = process.env.PUBLIC_UI_TEST_URL || 'http://127.0.0.1:4173';
const base = '/Project-PurvaPhalguni/';
const html = readFileSync('dist/index.html', 'utf8');
const cssPath = html.match(/href="([^"]+\/assets\/[^\"]+\.css)"/)?.[1];
assert.ok(cssPath, 'Built public CSS is required.');
const stylesheet = new URL(cssPath, origin).href;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const fixture = renderToStaticMarkup(React.createElement(React.Fragment, null,
  React.createElement(SixfoldJourney, { services: DEMO_SERVICES, onBookService: () => {}, reducedMotion: true }),
  React.createElement(ChartStatusDisplay, {
    location: { latitude: 28.6139, longitude: 77.209, place: 'New Delhi, Delhi', timezone: 5.5, source: 'manual' },
    timestamp: new Date('2026-11-23T12:00:00Z'), localTime: '5:30 PM', onRefresh: () => {}, onChangeLocation: () => {},
  }),
));

try {
  for (const [width, expectedSkeletons] of [[390, 2], [1280, 8]] as const) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const display = await context.newPage();
    await display.setContent(`<link rel="stylesheet" href="${stylesheet}"><div class="bg-white">${fixture}</div>`);
    await display.locator('[aria-label="Current sky observation"]').waitFor();
    const locked = display.locator('article:has([aria-label="Locked — coming soon"])');
    assert.ok(await locked.count(), 'Expected locked services.');
    for (const card of await locked.all()) {
      assert.doesNotMatch(await card.innerText(), /Payable price:|₹/);
      assert.equal(await card.locator('[data-service-action^="Book"]').count(), 0);
      const layers = await card.evaluate((node: Element) => {
        const overlay = node.querySelector('[aria-label="Locked — coming soon"]')!;
        const row = node.querySelector('.relative.z-10')!;
        const outer = node.getBoundingClientRect();
        const cover = overlay.getBoundingClientRect();
        return { overlay: Number(getComputedStyle(overlay).zIndex), row: Number(getComputedStyle(row).zIndex),
          outer: [outer.width, outer.height], cover: [cover.width, cover.height],
          covers: Math.abs(outer.width - cover.width) <= 3 && Math.abs(outer.height - cover.height) <= 3 };
      });
      assert.ok(layers.overlay > layers.row && layers.covers, `Lock overlay must cover the full card above the price row: ${JSON.stringify(layers)}`);
    }
    assert.ok(await display.locator('article:has([data-service-action^="Book"])').count(), 'Active published prices remain visible.');
    const values = await display.locator('[aria-label="Current sky observation"] .grid > div > p:nth-child(2)').evaluateAll((nodes: Element[]) => nodes.map(node => {
      const style = getComputedStyle(node);
      return { family: style.fontFamily, size: style.fontSize, weight: style.fontWeight, lineHeight: style.lineHeight, numeric: style.fontVariantNumeric };
    }));
    assert.equal(values.length, 3);
    assert.deepEqual(values[0], values[1]);
    assert.deepEqual(values[1], values[2]);
    assert.ok(values[0].family.toLowerCase().includes('serif'));
    const overflow = await display.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false, `Observation values overflow at ${width}px.`);
    await display.close();

    const wishlist = await context.newPage();
    let pending: any;
    await wishlist.route('**/api/public/founder-wishlist', (route: any) => { pending = route; });
    await wishlist.goto(origin + base + 'wishlist', { waitUntil: 'domcontentloaded' });
    const skeletons = wishlist.locator('[data-wishlist-skeleton-card]');
    await skeletons.first().waitFor();
    assert.equal(await skeletons.count(), 8);
    assert.equal(await skeletons.evaluateAll((nodes: Element[]) => nodes.filter(node => getComputedStyle(node).display !== 'none').length), expectedSkeletons);
    assert.equal(await wishlist.getByText('No products to display yet').count(), 0);
    assert.equal(await skeletons.first().evaluate((node: Element) => getComputedStyle(node).animationName), 'none');
    await wishlist.emulateMedia({ reducedMotion: 'no-preference' });
    assert.notEqual(await skeletons.first().evaluate((node: Element) => getComputedStyle(node).animationName), 'none');
    await wishlist.emulateMedia({ reducedMotion: 'reduce' });
    const requestDeadline = Date.now() + 10000;
    while (!pending && Date.now() < requestDeadline) await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(pending, 'Wishlist request was not made.');
    await pending.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ id: 'test-gift', title: 'Sample gift', url: 'https://www.amazon.in/dp/B000000000', price: '₹1,234' }] }) });
    await wishlist.getByText('Sample gift').waitFor();
    assert.equal(await skeletons.count(), 0);
    assert.equal(await wishlist.getByText('No products to display yet').count(), 0);
    await wishlist.close();
    await context.close();
    console.log(`Public UI checks passed at ${width}px: overlay, observation typography, ${expectedSkeletons} visible skeletons, loaded gift.`);
  }

  for (const [status, expected] of [[200, 'No products to display yet'], [503, 'Product gallery is temporarily unavailable']] as const) {
    const page = await browser.newPage();
    await page.route('**/api/public/founder-wishlist', (route: any) => route.fulfill({ status, contentType: 'application/json', body: status === 200 ? '{"items":[]}' : '{"error":"unavailable"}' }));
    await page.goto(origin + base + 'wishlist', { waitUntil: 'domcontentloaded' });
    await page.getByText(expected).waitFor();
    assert.equal(await page.locator('[data-wishlist-skeleton-card]').count(), 0);
    await page.close();
  }
  console.log('Wishlist empty and error transitions passed.');
} finally {
  await browser.close();
}
