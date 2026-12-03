/** Real shell, synthetic identity, no authentication or external/API requests. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const server = await createServer({ configFile: 'studio/vite.config.ts', server: { port: 4196, strictPort: true } });
let browser: any;
let checks = 0;
const passed = (label: string) => { checks++; console.log(`PASS ${label}`); };
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--disable-background-networking', '--no-proxy-server'] });
  const page = await browser.newPage();
  page.setDefaultTimeout(120000);
  page.setDefaultNavigationTimeout(120000);
  await page.route('**/*', (route: any) => {
    const url = new URL(route.request().url());
    return url.origin === 'http://127.0.0.1:4196' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  for (const width of [375, 768, 1023, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('http://127.0.0.1:4196/tests/navigation.html#/home', { waitUntil: 'domcontentloaded' });
    await page.locator('.studio-topbar').waitFor();
    assert.equal(await page.locator('.studio-sidebar').isVisible(), width >= 1024);
    assert.equal(await page.locator('.studio-bottom').isVisible(), width < 1024);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    passed(`shell breakpoint and no overflow at ${width}px`);
    if (width === 375 || width === 1440) await page.screenshot({ path: `/tmp/friday3-shell-${width}.png` });
    if (width >= 1024) {
      assert.equal(await page.locator('.studio-sidebar .administration-navigation section').count(), 4);
      await page.locator('.studio-sidebar a[href="#/admin/audit"]').click();
      await page.waitForURL('**#/admin/audit');
      await page.locator('.studio-sidebar a[href="#/admin/audit"][aria-current="page"]').waitFor();
      assert.equal(await page.locator('.pp-admin-sidebar').count(), 0);
      passed(`desktop four groups and active route at ${width}px`);
      continue;
    }
    assert.deepEqual(await page.locator('.studio-bottom .nav-items > * span').allTextContents(), ['Home', 'Bookings', 'Messages', 'Workspace', 'Admin']);
    const trigger = page.locator('.drawer-trigger');
    const drawer = page.locator('#studio-admin-drawer');
    await trigger.click();
    await drawer.waitFor({ state: 'visible' });
    assert.equal(await drawer.locator('.administration-navigation section').count(), 4);
    assert.equal(await drawer.locator('details, [aria-expanded]').count(), 0);
    if (width === 375) await page.screenshot({ path: '/tmp/friday3-drawer-375.png' });
    assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Close administration');
    for (let i = 0; i < 13; i++) await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest('#studio-admin-drawer')), true);
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate((element: Element) => element === document.activeElement), true);
    assert.equal(await page.evaluate(() => document.body.style.overflow), '');
    passed(`drawer keyboard containment, Escape, focus restoration and scroll lock at ${width}px`);
    await page.locator('.studio-bottom button').click();
    await drawer.waitFor({ state: 'visible' });
    await drawer.locator('a[href="#/admin/clients"]').click();
    await drawer.waitFor({ state: 'hidden' });
    await page.waitForURL('**#/admin/clients');
    await trigger.click();
    await drawer.locator('a[aria-current="page"]').waitFor();
    await page.getByRole('button', { name: 'Close administration', exact: true }).click();
    await drawer.waitFor({ state: 'hidden' });
    await trigger.click();
    await drawer.waitFor({ state: 'visible' });
    await page.mouse.click(width - 5, 300);
    await drawer.waitFor({ state: 'hidden' });
    passed(`both triggers, selection, active route, close button and backdrop at ${width}px`);
    await page.locator('.studio-bottom a[href="#/workspace"]').click();
    await page.getByRole('navigation', { name: 'Workspace tools' }).waitFor();
    assert.equal(await page.locator('.workspace-tools a').count(), 7);
  }
  // The real application remains protected; the fixture deliberately mounts only the shell.
  await page.goto('http://127.0.0.1:4196/#/admin/audit');
  await page.getByRole('region', { name: 'Administrator sign-in' }).waitFor();
  assert.equal(await page.locator('.administration-navigation').count(), 0);
  passed('real unauthenticated application hides administration for direct deep links');
  console.log(`${checks} browser checks passed`);
} finally {
  await browser?.close();
  await server.close();
}
