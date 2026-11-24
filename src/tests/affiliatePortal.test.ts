import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';

let server: Server;
let base: string;
let affiliateToken: string;
let otherAffiliateToken: string;
let clientToken: string;
let adminToken: string;

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = 'demo-purvaphalguni';
  process.env.STUDIO_BACKEND_ENABLED = 'true';
  const { auth, db } = getFirebaseAdminServices();
  async function token(uid: string) {
    await auth.createUser({ uid, email: uid + '@example.test', emailVerified: true });
    const customToken = await auth.createCustomToken(uid);
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    });
    const data = await response.json() as { idToken: string };
    assert.ok(data.idToken);
    return data.idToken;
  }
  affiliateToken = await token('affiliate-one');
  otherAffiliateToken = await token('affiliate-two');
  clientToken = await token('portal-client');
  adminToken = await token('portal-admin');
  await db.doc('users/affiliate-one').set({ id: 'affiliate-one', role: 'affiliate', name: 'Affiliate One' });
  await db.doc('users/affiliate-two').set({ id: 'affiliate-two', role: 'affiliate', name: 'Affiliate Two' });
  await db.doc('users/portal-client').set({ id: 'portal-client', role: 'client' });
  await db.doc('admins/portal-admin').set({});
  await db.doc('administration/bulletins').delete();
  await db.doc('administration/payouts').delete();
  await new Promise<void>(resolve => {
    server = createApp().listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/affiliate`;
});
after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  // Restore the administration records this suite seeds so later suites see the
  // same empty state they expect.
  const { db } = getFirebaseAdminServices();
  await Promise.all([db.doc('administration/bulletins').delete(), db.doc('administration/payouts').delete()]);
});

async function request(path: string, token?: string, method = 'GET') {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) as any };
}

test('affiliate endpoints require a verified active affiliate identity', async () => {
  assert.equal((await request('/bulletins')).status, 401);
  assert.equal((await request('/payouts', 'not-a-token')).status, 401);
  assert.equal((await request('/payouts', clientToken)).status, 403);
  assert.equal((await request('/payouts', adminToken)).status, 403);
  process.env.STUDIO_BACKEND_ENABLED = 'false';
  assert.equal((await request('/payouts', affiliateToken)).status, 503);
  process.env.STUDIO_BACKEND_ENABLED = 'true';
});

test('empty administration records return empty states, not fixtures', async () => {
  const bulletins = await request('/bulletins', affiliateToken);
  assert.equal(bulletins.status, 200);
  assert.equal(bulletins.headers.get('cache-control'), 'no-store');
  assert.deepEqual(bulletins.body.data.bulletins, []);
  const payouts = await request('/payouts', affiliateToken);
  assert.equal(payouts.status, 200);
  assert.deepEqual(payouts.body.data.payouts, []);
});

test('affiliates see only their bulletins and payouts, never another affiliate data', async () => {
  const { db } = getFirebaseAdminServices();
  await db.doc('administration/bulletins').set({
    value: [
      { id: 'b-all', title: 'All practitioners', content: 'Practice closed Sunday', priority: 'general', targetAffiliateId: 'all', createdAt: '2026-11-01T00:00:00.000Z', acknowledgedBy: ['affiliate-two'] },
      { id: 'b-own', title: 'For affiliate one', content: 'Review your payouts', priority: 'payout', targetAffiliateId: 'affiliate-one', createdAt: '2026-11-02T00:00:00.000Z', acknowledgedBy: [] },
      { id: 'b-other', title: 'Private to affiliate two', content: 'Not for you', priority: 'urgent', targetAffiliateId: 'affiliate-two', createdAt: '2026-11-03T00:00:00.000Z', acknowledgedBy: [] },
    ],
    updatedBy: 'portal-admin',
    updatedAt: '2026-11-03T00:00:00.000Z',
  });
  await db.doc('administration/payouts').set({
    value: [
      { id: 'p-own', affiliateId: 'affiliate-one', amount: 5000, status: 'paid', date: '2026-10-31' },
      { id: 'p-other', affiliateId: 'affiliate-two', amount: 9000, status: 'paid', date: '2026-10-31' },
    ],
  });

  const bulletins = await request('/bulletins', affiliateToken);
  assert.deepEqual(bulletins.body.data.bulletins.map((b: any) => b.id), ['b-all', 'b-own']);
  // Other practitioners' acknowledgements are never exposed.
  assert.deepEqual(bulletins.body.data.bulletins[0].acknowledgedBy, []);

  const payouts = await request('/payouts', affiliateToken);
  assert.deepEqual(payouts.body.data.payouts.map((p: any) => p.id), ['p-own']);

  const other = await request('/payouts', otherAffiliateToken);
  assert.deepEqual(other.body.data.payouts.map((p: any) => p.id), ['p-other']);
});

test('acknowledgement persists across requests and preserves Studio metadata', async () => {
  const first = await request('/bulletins/b-own/acknowledge', affiliateToken, 'POST');
  assert.equal(first.status, 200);
  assert.equal(first.body.data.acknowledged, true);
  // Idempotent: a repeat acknowledgement does not duplicate the uid.
  assert.equal((await request('/bulletins/b-own/acknowledge', affiliateToken, 'POST')).status, 200);

  const reloaded = await request('/bulletins', affiliateToken);
  const own = reloaded.body.data.bulletins.find((b: any) => b.id === 'b-own');
  assert.deepEqual(own.acknowledgedBy, ['affiliate-one']);

  const { db } = getFirebaseAdminServices();
  const stored = await db.doc('administration/bulletins').get();
  assert.deepEqual(stored.get('updatedBy'), 'portal-admin');
  assert.deepEqual(stored.get('updatedAt'), '2026-11-03T00:00:00.000Z');
  const records = stored.get('value') as any[];
  assert.deepEqual(records.find(r => r.id === 'b-own').acknowledgedBy, ['affiliate-one']);
  assert.deepEqual(records.find(r => r.id === 'b-all').acknowledgedBy, ['affiliate-two']);
});

test('affiliates cannot acknowledge another affiliate bulletin or modify payouts', async () => {
  assert.equal((await request('/bulletins/b-other/acknowledge', affiliateToken, 'POST')).status, 404);
  assert.equal((await request('/bulletins/unknown/acknowledge', affiliateToken, 'POST')).status, 404);
  const writes = await Promise.all([
    request('/payouts', affiliateToken, 'POST'),
    request('/payouts/p-own', affiliateToken, 'POST'),
    request('/payouts/p-own', affiliateToken, 'DELETE'),
  ]);
  assert.deepEqual(writes.map(w => w.status), [404, 404, 404]);
});
