import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scheduleBackgroundTask, type BackgroundTaskHost } from '../utils/backgroundTaskScheduler';
import { generateCurrentSkyChart } from '../services/currentSkyChartService';

test('Observatory background work uses background priority when available', async () => {
  const priorities: string[] = [];
  let ran = false;
  const host: BackgroundTaskHost = {
    scheduler: {
      postTask: async (callback, options) => {
        priorities.push(options.priority);
        return await callback();
      },
    },
    setTimeout: () => { throw new Error('timer fallback must not run'); },
    clearTimeout: () => undefined,
  };

  scheduleBackgroundTask(() => { ran = true; }, host);
  await Promise.resolve();
  assert.equal(ran, true);
  assert.deepEqual(priorities, ['background']);
});

test('Observatory background work has a non-starving next-task fallback', async () => {
  let callback: (() => void) | undefined;
  let cleared = false;
  const host: BackgroundTaskHost = {
    setTimeout: (next, delay) => {
      assert.equal(delay, 0);
      callback = next;
      return 7;
    },
    clearTimeout: handle => {
      assert.equal(handle, 7);
      cleared = true;
    },
  };

  let ran = false;
  const cancel = scheduleBackgroundTask(() => { ran = true; }, host);
  assert.ok(callback);
  callback();
  await Promise.resolve();
  assert.equal(ran, true);
  cancel();
  assert.equal(cleared, true);
});

test('cancelled fallback work cannot start after unmount', async () => {
  let callback: (() => void) | undefined;
  const host: BackgroundTaskHost = {
    setTimeout: next => { callback = next; return 9; },
    clearTimeout: () => undefined,
  };
  let ran = false;
  const cancel = scheduleBackgroundTask(() => { ran = true; }, host);
  cancel();
  callback?.();
  await Promise.resolve();
  assert.equal(ran, false);
});

test('cancelling during the first import prevents subsequent background imports', async () => {
  let start!: () => void;
  const host: BackgroundTaskHost = {
    setTimeout: callback => { start = callback; return 11; },
    clearTimeout: () => undefined,
  };
  let resolveFirst!: () => void;
  const firstImport = new Promise<void>(resolve => { resolveFirst = resolve; });
  const started: string[] = [];

  const cancel = scheduleBackgroundTask(async isCancelled => {
    started.push('kundali');
    await firstImport;
    if (isCancelled()) return;
    started.push('dasha');
    await Promise.resolve();
    if (isCancelled()) return;
    started.push('daily');
  }, host);

  start();
  await Promise.resolve();
  assert.deepEqual(started, ['kundali']);
  cancel();
  resolveFirst();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(started, ['kundali']);
});

test('current-sky reports the resolved location before JHora completes', async () => {
  const originalFetch = globalThis.fetch;
  let finish!: (response: Response) => void;
  globalThis.fetch = (() => new Promise<Response>(resolve => { finish = resolve; })) as typeof fetch;
  const location = { latitude: 28.6, longitude: 77.2, place: 'Synthetic City', timezone: 5.5, source: 'manual' as const };
  let reported: typeof location | undefined;
  try {
    const pending = generateCurrentSkyChart({
      preferredLocation: location,
      skipBrowserLocation: true,
      skipIPLocation: true,
      onLocationResolved: value => { reported = value as typeof location; },
    });
    await Promise.resolve();
    assert.deepEqual(reported, location);
    finish(new Response('{"detail":"synthetic failure"}', { status: 503, headers: { 'content-type': 'application/json' } }));
    await assert.rejects(pending);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Observatory activation keeps imports separate from location and data effects', () => {
  const source = readFileSync('src/components/public/ObservatorySystemSection.tsx', 'utf8');
  assert.match(source, /const loadKundali = \(\) => kundaliModule \?\?= importKundali\(\)/);
  assert.match(source, /const loadDasha = \(\) => dashaModule \?\?= importDasha\(\)/);
  assert.match(source, /const loadDailyAstrology = \(\) => dailyModule \?\?= importDailyAstrology\(\)/);
  assert.match(source, /scheduleBackgroundTask\(async isCancelled =>/);
  assert.match(source, /await loadKundali\(\).*await loadDasha\(\).*await loadDailyAstrology\(\)/s);
  assert.match(source, /await loadKundali\(\)[\s\S]*if \(disposed \|\| isCancelled\(\)\) return;[\s\S]*await loadDasha\(\)[\s\S]*if \(disposed \|\| isCancelled\(\)\) return;/);
  assert.match(source, /IntersectionObserver/);
  assert.match(source, /section === 'observatory'/);
  assert.match(source, /onFocusCapture=\{activateObservatory\}/);
  assert.match(source, /Promise\.allSettled\(\[loadKundali\(\), loadDasha\(\)\]\)/);
  assert.match(source, /const handleLocationChange[\s\S]*activateObservatory\(\)/);
  assert.doesNotMatch(source, /scheduleBackgroundTask[\s\S]{0,500}generateCurrentSkyChart/);
});

test('Daily API effects require activation and a completed location decision', () => {
  const source = readFileSync('src/components/public/DailyAstrologySections.tsx', 'utf8');
  assert.match(source, /if \(!active\) return;/);
  assert.match(source, /if \(!active \|\| !locationDecisionComplete\) return;/);
});
