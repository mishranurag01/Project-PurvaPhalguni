import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeRefresh } from '../services/changeRefresh';
import { InFlightReads } from '../services/inFlightReads';
import { SharedFeed } from '../services/sharedFeed';
import { subscribePublicReadModel, PUBLIC_RESOURCES, type PublicResource } from '../services/publicSubscription';
import { AdminSync } from '../services/adminSync';
import { ADMIN_RESOURCES, type AdminState } from '../shared/adminResources';
import { publicAdminProjection } from '../server/adminPublicProjection';
import { DEMO_SETTINGS, DEMO_SERVICES } from '../services/demoData';
import { createHash } from 'node:crypto';
import { canonicalValue, browserValueVersion } from '../shared/canonicalValue';
const tick = () => new Promise(resolve => setImmediate(resolve));
test('shared live feeds use one subscription and erase private values after the last subscriber or an error', () => {
  let starts = 0, stops = 0, send!: (value: number[]) => void, fail!: (error: Error) => void;
  const feed = new SharedFeed<number[]>((data, error) => { starts++; send = data; fail = error; return () => { stops++; }; });
  const a: number[][] = [], b: number[][] = [];
  const stopA = feed.subscribe(value => a.push(value), () => {});
  const stopB = feed.subscribe(value => b.push(value), () => {});
  send([1]); a[0].push(7);
  assert.deepEqual(b, [[1]]); assert.equal(starts, 1);
  stopA(); assert.equal(stops, 0);
  fail(new Error('revoked'));
  let replayed = false;
  const stopC = feed.subscribe(() => { replayed = true; }, () => {});
  assert.equal(replayed, false);
  stopB(); stopC(); assert.equal(stops, 1);
  const stopD = feed.subscribe(() => { replayed = true; }, () => {});
  assert.equal(replayed, false); assert.equal(starts, 2); stopD();
});

test('public browsing uses zero API calls with complete read models; one shared fallback when missing', async () => {
  const listeners = new Map<PublicResource, (value: unknown, missing?: boolean) => void>();
  let requests = 0, stops = 0;
  const applied: unknown[] = [];
  const stop = subscribePublicReadModel({
    listen: (key, next) => { listeners.set(key, next); return () => { stops++; }; },
    apply: (key, value) => applied.push([key, value]),
    fallback: async () => { requests++; return { settings: 'fallback' }; },
  });
  PUBLIC_RESOURCES.forEach(key => listeners.get(key)!({ public: key }));
  for (let i = 0; i < 60; i++) await tick();
  assert.equal(requests, 0);
  listeners.get('services')!({ price: 0, locked: true });
  assert.equal(applied.length, 4);
  listeners.get('reviews')!(undefined, true);
  listeners.get('reviews')!(undefined, true);
  await tick();
  assert.equal(requests, 1);
  assert.equal(applied.length, 4, 'fallback must not overwrite a newer published settings document');
  stop();
  listeners.get('services')!({ price: 999 });
  assert.equal(applied.length, 4);
  assert.equal(stops, 3);
});
test('coalesced change reads retain changes received during a read and pause hidden work', async () => {
  let queued: (() => void) | undefined, reads = 0, finish: (() => void) | undefined, visible = true;
  const refresh = changeRefresh(async () => { reads++; await new Promise<void>(resolve => { finish = resolve; }); },
    () => visible, callback => { queued = callback; return 1 as any; }, () => { queued = undefined; });
  refresh.trigger(); refresh.trigger();
  (queued as unknown as () => void)(); queued = undefined;
  refresh.trigger(); refresh.trigger();
  finish!(); await tick();
  assert.equal(reads, 1);
  assert.ok(queued, 'a change during a read must not be discarded');
  visible = false; (queued as unknown as () => void)(); queued = undefined;
  assert.equal(reads, 1);
  visible = true; refresh.trigger(); (queued as unknown as () => void)(); queued = undefined;
  finish!(); await tick();
  assert.equal(reads, 2);
  refresh.stop(); refresh.trigger();
  assert.equal(queued, undefined);
});
test('unavailable public SDK transport gets one bounded fallback and cleanup cancels the deadline', async () => {
  let deadline!: () => void, cancelled = 0, requests = 0;
  const stop = subscribePublicReadModel({ listen: () => () => {}, apply: () => {},
    fallback: async () => { requests++; return { reviews: [] }; } }, callback => {
      deadline = callback; return () => { cancelled++; };
    });
  assert.equal(requests, 0);
  deadline(); await tick(); deadline(); await tick();
  assert.equal(requests, 1);
  stop(); assert.equal(cancelled, 1);
  deadline(); await tick(); assert.equal(requests, 1);
});
test('read deduplication isolates callers and identities, expires immediately and never caches failures', async () => {
  const reads = new InFlightReads();
  let count = 0, finish!: (value: { value: number }) => void;
  const read = () => { count++; return new Promise<{ value: number }>(resolve => { finish = resolve; }); };
  const a = reads.run('uid:token:path', read), b = reads.run('uid:token:path', read);
  finish({ value: 1 });
  const [first, second] = await Promise.all([a, b]);
  first.value = 7;
  assert.equal(second.value, 1);
  assert.equal(count, 1);
  await reads.run('uid:token:path', async () => { count++; return {}; });
  await reads.run('other:token:path', async () => { count++; return {}; });
  await assert.rejects(reads.run('denied', async () => { throw new Error('revoked'); }));
  assert.equal(await reads.run('denied', async () => 'fresh'), 'fresh');
  assert.equal(count, 3);
});
test('selective synchronization preserves untouched versions and pending-save guards', async () => {
  const state = Object.fromEntries(ADMIN_RESOURCES.map(key => [key, { value: [], version: 'initial' }])) as AdminState;
  let finish!: () => void;
  const sync = new AdminSync(state, async (_key, record) => { await new Promise<void>(resolve => { finish = resolve; }); return { ...record, version: 'saved' }; }, () => {}, () => {});
  sync.refresh({ settings: { value: { brandName: 'Updated' }, version: 'new' } });
  assert.equal(sync.getVersion('settings'), 'new');
  assert.equal(sync.getVersion('users'), 'initial');
  sync.write('services', []);
  sync.refresh({ settings: { value: {}, version: 'unsafe-during-write' } });
  assert.equal(sync.getVersion('settings'), 'new');
  finish(); await sync.whenIdle();
  assert.equal(sync.getVersion('services'), 'saved');
});
test('user delta versions match the server and never replace pending or newer drafts', async () => {
  const initial = Object.fromEntries(ADMIN_RESOURCES.map(key => [key, { value: [], version: 'initial' }])) as AdminState;
  initial.users.value = [{ id: 'b', name: 'Original' }];
  const sync = new AdminSync(initial, async (_key, record) => record, () => {}, () => {});
  const changes = [{ id: 'a', value: { id: 'a', name: 'Synthetic Unicode नाव' } }, { id: 'b', value: { id: 'b', name: 'Updated' } }];
  assert.equal(await sync.patchUsers(changes, 0), true);
  const expected = changes.map(change => change.value);
  const server = createHash('sha256').update(canonicalValue(expected)).digest('hex');
  assert.equal(await browserValueVersion(expected), server);
  assert.equal(sync.getVersion('users'), server);
  assert.equal(await sync.patchUsers([{ id: 'a', value: null }], -1), false);
  assert.equal(sync.getVersion('users'), server);
  assert.equal(await sync.patchUsers([{ id: 'a', value: null }], 0), true);
});
test('public publications allowlist nested values and reject private/unapproved review content', () => {
  const settings = publicAdminProjection('settings', { ...DEMO_SETTINGS, privateNote: 'PRIVATE_CANARY', receivingAccount: 'PRIVATE_CANARY' });
  const services = structuredClone(DEMO_SERVICES);
  (services[0] as any).privateNote = 'PRIVATE_CANARY';
  (services[0].visionPricing as any).privateNote = 'PRIVATE_CANARY';
  const reviews = publicAdminProjection('reviews', [
    { id: 'approved', clientName: 'Fictional Public Name', rating: 5, quote: 'Public quote', serviceUsed: 'Cartomancy', order: 1, date: '2026-01-01', isApproved: true, hasMedicalClaims: false, clientEmail: 'PRIVATE_CANARY' },
    { id: 'private', isApproved: false, hasMedicalClaims: false, quote: 'PRIVATE_CANARY' },
    { id: 'flagged', isApproved: true, hasMedicalClaims: true, quote: 'PRIVATE_CANARY' },
  ]);
  assert.doesNotMatch(JSON.stringify([settings, publicAdminProjection('services', services), reviews]), /PRIVATE_CANARY/);
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].id, 'approved');
});
