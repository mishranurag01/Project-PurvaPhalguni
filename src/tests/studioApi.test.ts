import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { validTemplateUpdate } from '../server/studio';

let server: Server;
let base: string;
let adminToken: string;
let clientToken: string;
let affiliateToken: string;

before(async () => {
  // Never initialize Admin SDK for this suite without both local emulators.
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = 'demo-purvaphalguni';
  process.env.STUDIO_BACKEND_ENABLED = 'true';
  const { auth, db } = getFirebaseAdminServices();
  async function token(uid: string) {
    await auth.createUser({ uid, email: uid + '@example.test' });
    const customToken = await auth.createCustomToken(uid);
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    });
    const data = await response.json() as { idToken: string };
    assert.ok(data.idToken);
    return data.idToken;
  }
  adminToken = await token('studio-admin');
  clientToken = await token('studio-client');
  affiliateToken = await token('studio-affiliate');
  await db.doc('admins/studio-admin').set({});
  await db.doc('users/studio-client').set({ role: 'admin' }); // forged role is insufficient
  await db.doc('users/studio-affiliate').set({ role: 'affiliate' });
  await db.doc('studioTemplates/request_received').delete();
  await db.doc('adminNotifications/studio-event').set({ title: 'Review needed', readBy: ['other-admin'] });
  await new Promise<void>(resolve => {
    server = createApp().listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as {port: number}).port}/api/studio`;
});
after(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
async function request(path: string, token?: string, method = 'GET', body?: unknown) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
}

test('Studio requires Firebase admin authority; flags fail closed', async () => {
  assert.equal((await request('/templates')).status, 401);
  assert.equal((await request('/templates', 'legacy-session')).status, 401);
  assert.equal((await request('/templates', clientToken)).status, 403);
  assert.equal((await request('/templates', affiliateToken)).status, 403);
  process.env.STUDIO_BACKEND_ENABLED = 'false';
  assert.equal((await request('/templates', adminToken)).status, 503);
  process.env.STUDIO_BACKEND_ENABLED = 'true';
});
test('template saves persist and stale/concurrent versions cannot overwrite', async () => {
  const initial = await request('/templates', adminToken);
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  const templates = await initial.json() as {id: string; version: number}[];
  assert.equal(templates.find(t => t.id === 'request_received')?.version, 0);
  const saves = await Promise.all(['Hello {{name}}', 'Hi {{name}}'].map(body => request('/templates/request_received', adminToken, 'PUT', { body, version: 0 })));
  assert.deepEqual(saves.map(r => r.status).sort(), [200, 409]);
  const { db } = getFirebaseAdminServices();
  const saved = await db.doc('studioTemplates/request_received').get();
  assert.equal(saved.get('version'), 1);
  assert.equal(saved.get('updatedBy'), 'studio-admin');
  assert.ok(saved.get('updatedAt').endsWith('Z'));
  assert.equal((await request('/templates/request_received', adminToken, 'PUT', { body: 'x', version: 1, paymentStatus: 'paid' })).status, 400);
});
test('read receipts are idempotent and preserve other admin receipts', async () => {
  for (let i = 0; i < 2; i++) assert.equal((await request('/notifications/studio-event/read', adminToken, 'PATCH', { read: true })).status, 200);
  const { db } = getFirebaseAdminServices();
  assert.deepEqual((await db.doc('adminNotifications/studio-event').get()).get('readBy'), ['other-admin', 'studio-admin']);
  assert.equal((await request('/notifications/studio-event/read', adminToken, 'PATCH', { read: false })).status, 200);
  assert.deepEqual((await db.doc('adminNotifications/studio-event').get()).get('readBy'), ['other-admin']);
  assert.equal((await request('/notifications/studio-event/read', clientToken, 'PATCH', { read: true })).status, 403);
  assert.equal((await request('/notifications/studio-event/read', adminToken, 'PATCH', { read: true, readBy: ['forged'] })).status, 400);
  assert.equal((await request('/notifications/missing/read', adminToken, 'PATCH', { read: true })).status, 404);
});
test('unpaid request intake is authenticated, atomic and idempotent; management cannot verify payments', async () => {
  const { db } = getFirebaseAdminServices();
  await db.doc('users/studio-client').set({ id: 'studio-client', role: 'client', consentGiven: true });
  await db.doc('publicCatalog/vision').set({ services: [{ id: 'service-a', currency: 'INR', isActive: true, price: 499,
    visionPricing: { original: 799, discounted: 499, festive: 9, serviceEnabled: true } }] });
  const input = { workflow: 'unpaid_request', idempotencyKey: 'test-request-000001', serviceId: 'service-a',
    clientName: 'Private Client', clientPhone: '+919876543210', whatsappConsent: true,
    date: '2099-01-01', time: '14:00', timezone: 'Etc/UTC', consentVersion: 'v2.4', consentAccepted: true, nonMedicalConfirmed: true,
    clientIntention: 'Private intention', birthDetails: { date: '2000-01-01', time: '12:00', city: 'Private City', latitude: 0, longitude: 0 } };
  const intake = (token?: string, body: unknown = input) => fetch(base.replace('/studio', '') + '/bookings', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {}) }, body: JSON.stringify(body),
  });
  assert.equal((await intake()).status, 401);
  assert.equal((await intake(affiliateToken)).status, 403);
  for (const forged of [{paymentStatus:'paid'}, {status:'confirmed'}, {amount:1}, {clientId:'victim'}]) {
    assert.equal((await intake(clientToken, {...input, ...forged})).status, 400);
  }
  assert.equal((await intake(clientToken, {...input, consentAccepted:false})).status, 400);
  assert.equal((await intake(clientToken, {...input, serviceId:'service-m'})).status, 409);
  assert.equal((await intake(clientToken, {...input, date:'2001-01-01'})).status, 400);
  const results = await Promise.all([intake(clientToken), intake(clientToken)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
  const receipt = await results[0].json() as {id: string; status: string; paymentStatus: string};
  assert.equal(receipt.status, 'pending_verification'); assert.equal(receipt.paymentStatus, 'pending');
  const stored = await db.doc('bookings/' + receipt.id).get();
  assert.equal(stored.get('clientId'), 'studio-client'); assert.equal(stored.get('clientEmail'), 'studio-client@example.test');
  assert.equal(stored.get('amount'), 499); assert.equal(stored.get('currency'), 'INR');
  assert.equal(stored.get('requestedStartAt'), '2099-01-01T14:00:00.000Z');
  assert.equal(stored.get('appointmentTimezone'), 'Etc/UTC');
  assert.ok(stored.get('consentSnapshot.agreedAt')); assert.ok(stored.get('whatsappConsentAt'));
  let events = await db.collection('adminNotifications').where('bookingId', '==', receipt.id).get();
  assert.equal(events.size, 1); assert.ok(!JSON.stringify(events.docs[0].data()).includes('Private'));
  assert.equal((await intake(clientToken, {...input, clientName:'Changed'})).status, 409);
  const action = { action: 'review', version: 1, reason: 'Reviewed request', operationId: 'review-operation-001' };
  assert.equal((await request(`/bookings/${receipt.id}/actions`, clientToken, 'POST', action)).status, 403);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', {...action, action:'confirm'})).status, 400);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', {...action, paymentStatus:'paid'})).status, 400);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', action)).status, 200);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', action)).status, 200);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', {...action, operationId:'stale-operation-001'})).status, 409);
  const cancel = { action:'cancel', version:2, reason:'Client no longer needs consultation', operationId:'cancel-operation-001' };
  for (let i=0; i<2; i++) assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', cancel)).status, 200);
  const cancelled = await db.doc('bookings/' + receipt.id).get();
  assert.equal(cancelled.get('status'), 'cancelled'); assert.equal(cancelled.get('paymentStatus'), 'pending');
  events = await db.collection('adminNotifications').where('bookingId', '==', receipt.id).get();
  assert.equal(events.size, 2);
  assert.equal((await db.collection('bookingEvents').where('bookingId', '==', receipt.id).get()).size, 3);
});

test('admin removal takes effect on next request', async () => {
  await getFirebaseAdminServices().db.doc('admins/studio-admin').delete();
  assert.equal((await request('/templates', adminToken)).status, 403);
});
test('template validation bounds content and rejects forged fields', () => {
  assert.equal(validTemplateUpdate('request_received', { body: ' ', version: 0 }), false);
  assert.equal(validTemplateUpdate('request_received', { body: 'a'.repeat(3001), version: 0 }), false);
  assert.equal(validTemplateUpdate('unknown', { body: 'Hi', version: 0 }), false);
  assert.equal(validTemplateUpdate('request_received', { body: 'Hi', version: -1 }), false);
});
