/** Local-only screenshots and interaction checks. Fixtures never authenticate or call real APIs. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { ADMIN_FEATURES } from '../src/shared/adminFeatures';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const artifacts = '/tmp/studio-phase2';
mkdirSync(artifacts, { recursive: true });
const server = await createServer({ configFile: 'studio/vite.config.ts', server: { port: 4197, strictPort: true } });
let browser: any;
let checks = 0;
const passed = (name: string) => { checks++; console.log(`PASS ${name}`); };
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--disable-background-networking', '--no-proxy-server'] });
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  // tsx preserves callback names with this helper when Playwright serializes nested functions.
  await page.addInitScript('window.__name = value => value;');
  page.setDefaultTimeout(120000);
  page.setDefaultNavigationTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  await page.route('**/*', (route: any) => {
    const url = new URL(route.request().url());
    return url.origin === 'http://127.0.0.1:4197' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  const open = async (path: string) => {
    await page.goto('http://127.0.0.1:4197' + path, { waitUntil: 'domcontentloaded' });
    await page.locator('main').waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  const fits = async (name: string) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, name);
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const screen of ['home', 'bookings', 'messages', 'workspace', 'admin/services']) {
      await open('/tests/navigation.html#/' + screen);
      await page.locator('.studio-topbar').waitFor();
      if (screen === 'bookings' || screen === 'messages') await page.locator('.studio-management').waitFor();
      await fits(`${screen} at ${width}`);
      const contrasts = await page.evaluate(() => {
        const rgb = (color: string) => (color.match(/[\d.]+/g) || []).slice(0,3).map(Number);
        const luminance = (values: number[]) => values.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum,value,index) => sum + value * [.2126,.7152,.0722][index],0);
        return [...document.querySelectorAll('h1, .page-intro .muted')].map(element => {
          let parent: Element | null = element;
          while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
          const foreground = luminance(rgb(getComputedStyle(element).color));
          const background = luminance(rgb(parent ? getComputedStyle(parent).backgroundColor : 'rgb(15,18,28)'));
          return (Math.max(foreground,background) + .05) / (Math.min(foreground,background) + .05);
        });
      });
      assert.ok(contrasts.every((value: number) => value >= 4.5), `${screen} heading/body contrast`);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Inter')), true);
      assert.equal(await page.evaluate(() => document.fonts.check('500 20px "Playfair Display"')), true);
      await page.screenshot({ path: `${artifacts}/shell-${screen.replace('/', '-')}-${width}.png`, fullPage: false });
      if (screen === 'workspace') {
        await page.getByRole('tab', { name: 'Professional tools', exact: true }).click();
        await page.getByRole('link', { name: /Astrology workspace/ }).waitFor();
        const selected = page.getByRole('tab', { selected: true });
        await selected.focus();
        await page.keyboard.press('End');
        assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Inbox & account');
        await page.keyboard.press('Enter');
        await page.locator('.workspace-hub').getByRole('link', { name: /Notification inbox/ }).waitFor();
        await page.getByRole('tab', { name: 'Practice', exact: true }).click();
      }
    }
    passed(`five primary screens, loaded fonts, workspace tabs and no horizontal overflow at ${width}px`);
  }
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const feature of ADMIN_FEATURES) {
      await open(`/tests/presentation.html?view=admin&feature=${feature.id}`);
      await page.locator('.pp-admin-workspace').waitFor();
      await fits(`admin ${feature.id} at ${width}`);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(15, 18, 28)');
      assert.equal(await page.locator('.pp-admin-sidebar').count(), 0);
      assert.equal(await page.locator('.pp-admin-console').evaluate((node: Element) => getComputedStyle(node).color), 'rgb(234, 234, 240)');
      if (['services', 'payments', 'clients', 'settings', 'bookings'].includes(feature.id)) await page.screenshot({ path: `${artifacts}/admin-${feature.id}-${width}.png` });
    }
    for (const state of ['', '&empty', '&loading', '&error']) {
      await open(`/tests/presentation.html?view=home${state}`);
      await fits(`dashboard ${state} at ${width}`);
      await page.screenshot({ path: `${artifacts}/dashboard-${state.slice(1) || 'populated'}-${width}.png` });
    }
    await open('/tests/presentation.html?view=messages');
    await page.getByLabel('Edit message', { exact: false }).fill('A long draft '.repeat(100));
    await fits('long message draft');
    await page.screenshot({ path: `${artifacts}/messages-${width}.png` });
    await open('/tests/presentation.html?view=combined');
    await page.getByRole('tab', { name: 'Compose & templates', exact: true }).click();
    const draft = page.getByLabel('Edit message', { exact: false });
    await draft.fill('Synthetic draft retained across contextual tabs');
    await page.getByRole('tab', { name: 'Notifications', exact: true }).click();
    await page.getByRole('heading', { name: 'Notification center', exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Compose & templates', exact: true }).click();
    assert.equal(await draft.inputValue(), 'Synthetic draft retained across contextual tabs');
    assert.equal(await page.getByRole('button', { name: 'Open in WhatsApp for manual sending', exact: true }).isDisabled(), true);
    await page.screenshot({ path: `${artifacts}/communication-${width}.png` });
    await open('/tests/presentation.html?view=denied');
    await page.getByRole('alert').waitFor();
    await fits('permission denied');
    await page.screenshot({ path: `${artifacts}/denied-${width}.png` });
    await open('/tests/presentation.html?view=dialog');
    const trigger = page.getByRole('button', { name: 'Open booking details', exact: true });
    await trigger.click();
    await page.getByRole('dialog', { name: 'Booking details', exact: true }).waitFor();
    assert.equal(await page.getByRole('dialog').evaluate((node: Element) => getComputedStyle(node).backgroundColor), 'rgb(22, 26, 38)');
    for (let index = 0; index < 5; index++) await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest('dialog')), true);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate((node: Element) => node === document.activeElement), true);
    passed(`all 14 admin panes, dashboard states, draft retention, sending safeguards, permission state and modal keyboard behavior at ${width}px`);
  }
  await open('/tests/navigation.html?pending=1#/admin/services');
  await page.locator('.studio-topbar').waitFor();
  const current = page.url();
  await page.locator('.studio-sidebar .nav-items a[href="#/home"]').click();
  assert.equal(page.url(), current);
  await page.evaluate(() => { location.hash = '#/bookings'; });
  await page.waitForURL('**#/admin/services');
  passed('pending-save protection blocks links and restores direct hash navigation');
  assert.deepEqual(errors, []);
  console.log(`${checks} editorial check groups passed. Screenshots: ${artifacts}`);
} finally {
  await browser?.close();
  await server.close();
}
