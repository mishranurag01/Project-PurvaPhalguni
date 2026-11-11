/** Optional local QA tooling: uses installed Playwright/axe-core; no application dependencies. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { ADMIN_FEATURES } from '../src/shared/adminFeatures';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const axePath = require.resolve(process.env.AXE_MODULE_PATH || 'axe-core/axe.min.js');
const output = '/tmp/studio-phase3';
mkdirSync(output, { recursive: true });
// Explicitly register this fixture listener with the existing local origin policy.
const previousPort = process.env.PORT;
process.env.PORT = '4198';
const server = await createServer({ configFile: 'studio/vite.config.ts', server: { port: 4198, strictPort: true, hmr: false, watch: null } });
if (previousPort === undefined) delete process.env.PORT;
else process.env.PORT = previousPort;
let browser: any;
const results: any[] = [];
const diagnostics: any[] = [];
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--disable-background-networking','--no-proxy-server'] });
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
  page.on('response', (response: any) => diagnostics.push({type:'response',url:response.url(),status:response.status()}));
  page.on('requestfailed', (request: any) => diagnostics.push({type:'requestfailed',url:request.url(),failure:request.failure()}));
  page.on('console', (message: any) => { if (message.type() === 'error') diagnostics.push({type:'console',message:message.text()}); });
  page.on('pageerror', (error: Error) => diagnostics.push({type:'pageerror',message:error.message}));
  await page.addInitScript('window.__name = value => value;');
  await page.route('**/*', (route: any) => {
    const url = new URL(route.request().url());
    return url.origin === 'http://127.0.0.1:4198' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  for (const width of [375,1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['home','bookings','messages','combined','denied','modal-add','modal-edit','modal-remove','modal-payout','modal-broadcast',...ADMIN_FEATURES.map(feature => `admin&feature=${feature.id}`),...['permissions','workload','bulletins'].map(panel => `admin&feature=affiliates&panel=${panel}`)]) {
      await page.goto(`http://127.0.0.1:4198/tests/presentation.html?view=${view}`, { waitUntil: 'domcontentloaded' });
      await page.locator('main').waitFor();
      if (view.includes('&panel=')) {
        const panel = view.split('&panel=')[1];
        const label = {permissions:'Role-Based Permission Matrix',workload:'Workload Progression',bulletins:'Practice Bulletins & Live Sync'}[panel];
        await page.getByRole('button',{name:new RegExp(label!)}).click();
        if (panel === 'permissions') assert.ok(await page.locator('button[aria-pressed]').count() > 0, 'Permission toggles must expose their state');
      }
      if (view.startsWith('modal-')) {
        await page.getByRole('button',{name:'Open administration form',exact:true}).click();
        await page.getByRole('dialog').waitFor();
      }
      await page.evaluate(() => document.fonts.ready);
      await page.addScriptTag({ path: axePath });
      for (const theme of ['dark', 'light']) {
        await page.evaluate((value: string) => {
          document.documentElement.dataset.studioTheme = value;
          document.documentElement.dataset.studioAppearance = value;
        }, theme);
        const audit = await page.evaluate(async () => (window as any).axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] } }));
        const violations = audit.violations.map((issue: any) => ({ id: issue.id, impact: issue.impact, help: issue.help, tags: issue.tags, nodes: issue.nodes.map((node: any) => ({ target: node.target, html: node.html, summary: node.failureSummary })) }));
        results.push({ width, view, theme, violations, incomplete: audit.incomplete.map((issue: any) => ({id:issue.id,nodes:issue.nodes.length})) });
        writeFileSync(`${output}/accessibility.json`, JSON.stringify(results,null,2));
        console.log(`${width} ${view} ${theme}: ${violations.length} accessibility violations`, violations.map((issue: any) => issue.id).join(', '));
      }
      if (view.startsWith('modal-')) {
        await page.screenshot({path:`${output}/${view}-${width}.png`});
        for (let index=0;index<16;index++) await page.keyboard.press('Tab');
        assert.ok(await page.evaluate(() => !!document.activeElement?.closest('dialog')), `${view} focus containment`);
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({state:'hidden'});
        assert.ok(await page.getByRole('button',{name:'Open administration form',exact:true}).evaluate((node:Element) => node===document.activeElement));
      }
    }
  }
  // CSS viewport reflow approximation of 200% text/400% zoom at a desktop window.
  await page.setViewportSize({ width:320, height:720 });
  for (const screen of ['home','bookings','messages','workspace','admin/services']) {
    await page.goto(`http://127.0.0.1:4198/tests/navigation.html#/${screen}`, { waitUntil:'domcontentloaded' });
    await page.locator('.studio-topbar').waitFor();
    if (['bookings','messages'].includes(screen)) await page.locator('.studio-management').waitFor();
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `200% text reflow: ${screen}`);
    const geometry = await page.evaluate(() => {
      const labels = [...document.querySelectorAll<HTMLElement>('.studio-bottom .nav-items span')];
      return { header: document.querySelector('.studio-topbar')!.getBoundingClientRect().height,
        labels: labels.map(label => ({ left:label.getBoundingClientRect().left,right:label.getBoundingClientRect().right,cellLeft:label.parentElement!.getBoundingClientRect().left,cellRight:label.parentElement!.getBoundingClientRect().right })) };
    });
    assert.ok(geometry.header < 250, `Text scaling must not make branding a vertical stack: ${screen}`);
    assert.ok(geometry.labels.every((label: any) => label.left >= label.cellLeft - 1 && label.right <= label.cellRight + 1), `Navigation labels must fit their destinations: ${screen}`);
    await page.screenshot({path:`${output}/reflow-${screen.replace('/','-')}.png`});
  }
  await page.setViewportSize({width:375,height:812});
  await page.goto('http://127.0.0.1:4198/tests/navigation.html#/home', {waitUntil:'domcontentloaded'});
  await page.locator('.studio-topbar').waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {width:375,height:812,deviceScaleFactor:2,mobile:true});
  let insets = 'unsupported';
  try { await cdp.send('Emulation.setSafeAreaInsets', {insets:{top:24,left:0,bottom:32,right:0}}); insets = 'simulated'; }
  catch (error) { if (!String(error).includes('wasn\'t found') && !String(error).includes('not found')) throw error; }
  if (insets === 'simulated') {
    assert.ok(await page.locator('.studio-bottom').evaluate((node: Element) => parseFloat(getComputedStyle(node).paddingBottom) >= 32));
    await page.locator('.drawer-trigger').click();
    await page.locator('#studio-admin-drawer').waitFor({state:'visible'});
    const drawer = await page.locator('#studio-admin-drawer').boundingBox();
    const bottom = await page.locator('.studio-bottom').boundingBox();
    assert.ok(drawer && bottom && drawer.y + drawer.height <= bottom.y, 'Drawer must clear Android-style bottom inset/navigation');
    await page.screenshot({path:`${output}/safe-area-drawer.png`});
    await page.keyboard.press('Escape');
  }
  writeFileSync(`${output}/safe-area.json`, JSON.stringify({mode:insets,physicalAndroid:false},null,2));
  writeFileSync(`${output}/accessibility.json`, JSON.stringify(results,null,2));
  const violations = results.reduce((sum,result) => sum + result.violations.length,0);
  console.log(`Audited ${results.length} viewports/pages; ${violations} WCAG violations. Incomplete rules require manual review. Report: ${output}/accessibility.json`);
  assert.equal(violations,0,'WCAG automated findings must be resolved or explicitly investigated');
} finally {
  writeFileSync(`${output}/diagnostics.json`, JSON.stringify(diagnostics,null,2));
  writeFileSync(`${output}/accessibility.json`, JSON.stringify(results,null,2));
  await browser?.close();
  await server.close();
}
