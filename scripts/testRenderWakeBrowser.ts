/** Local fixtures only: exercise actual components and built public activation paths. */
import assert from 'node:assert/strict';
import express from 'express';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const fixture = await build({ stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {RenderWakeControl} from './studio/src/RenderWakeControl'; createRoot(document.getElementById('root')).render(<RenderWakeControl/>);`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, outdir: '/tmp/wake-fixture', loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"test"' } });
const app = express();
app.get('/fixture.js', (_req, res) => res.type('js').send(fixture.outputFiles.find(f => f.path.endsWith('.js'))!.text));
app.get('/fixture.css', (_req, res) => res.type('css').send(readdirSync('dist-studio/assets').filter(f => f.endsWith('.css')).map(f => readFileSync('dist-studio/assets/' + f, 'utf8')).join('\n')));
app.get('/fixture', (_req, res) => res.send('<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div class="panel" id="root"></div><script src="/fixture.js"></script>'));
app.use(express.static(path.resolve('dist')));
app.get('*', (_req, res) => res.sendFile(path.resolve('dist/index.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.on('listening', resolve));
const origin = 'http://127.0.0.1:' + (server.address() as any).port;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.route('**/*', (route: any) => route.request().url().startsWith(origin) ? route.continue() : route.fulfill({ status: 503, body: '{}' }));
  const page = await context.newPage();
  let calls = 0; let release!: () => void;
  await page.route('**/api/wake', async (route: any) => {
    calls++; await new Promise<void>(r => { release = r; });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":"process-ready"}' }).catch(() => {});
  });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(origin + '/fixture');
    await page.clock.install();
    const wake = page.getByRole('button', { name: 'Wake Render' });
    await wake.click();
    await page.getByText('00:00', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Recheck Render' }).isDisabled(), true);
    await page.clock.fastForward(30000);
    await page.getByText('Still waking', { exact: true }).waitFor();
    await page.getByText('00:30', { exact: true }).waitFor();
    assert.equal(await page.getByText('Online (last check)', { exact: true }).count(), 0);
    release(); await page.getByText('Online (last check)', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log(`PASS Studio ${width}px: timer checkpoint is not readiness; validated response enables Online`);
  }
  await page.unroute('**/api/wake');
  let failures = 0;
  await page.route('**/api/wake', (route: any) => { failures++; return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }); });
  await page.goto(origin + '/fixture');
  await page.getByRole('button', { name: 'Wake Render' }).click();
  await page.getByText('Connection failed. Retry when ready.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Recheck Render' }).click();
  await page.getByText('Please wait a few seconds, then recheck', { exact: true }).waitFor();
  assert.equal(failures, 1);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.screenshot({ path: '/tmp/purva-wake-studio-mobile.png' });
  console.log('PASS failure/recheck state and cooldown prevent retry storms');
  await context.close();
} finally { await browser.close(); await new Promise<void>(r => server.close(() => r())); }
