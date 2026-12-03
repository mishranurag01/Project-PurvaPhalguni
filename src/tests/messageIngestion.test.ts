import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { persistAuthorizedMessage } from '../server/messageIngestion';

test('trusted messaging enforces identity, assignment, consent, shape and shared budget', async t => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = 'demo-purvaphalguni';
  const services = getFirebaseAdminServices();
  const { auth, db } = services;
  const password = 'SyntheticMessage2026!';
  const tokenFor = async (uid: string) => {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${uid}@example.test`, password, returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).idToken as string;
  };
  const users = ['message-client', 'message-practitioner', 'message-other-client', 'message-other-practitioner'];
  for (const uid of users) {
    try { await auth.deleteUser(uid); } catch { /* disposable fixture */ }
    await auth.createUser({ uid, email: `${uid}@example.test`, password });
    await db.doc('users/' + uid).set({ role: uid.includes('practitioner') ? 'affiliate' : 'client', activeStatus: 'active', permissions: { canDirectMessageClients: true }, assignedAffiliateId: 'message-practitioner', consentGiven: true, consentWithdrawn: false });
  }
  const token = await tokenFor(users[0]);
  let sequence = 0;
  let acceptedId = "";
  const payload = () => ({ id: `message-regression-${Date.now()}-${sequence++}`, recipientId: users[1], text: 'Synthetic reflection' });
  const send = (input: unknown, credential = token) => persistAuthorizedMessage(services, credential, input);
  await t.test('legitimate assigned client conversation', async () => {
    const result = await send(payload());
    acceptedId = result.id;
    assert.equal(result.senderId, users[0]);
    assert.equal((await db.doc('messages/' + result.id).get()).get('recipientId'), users[1]);
  });
  await t.test('shared budget blocks immediate duplicate processing', async () => {
    // Freeze only this subtest's budget window. Slow emulator I/O must not turn
    // an intended immediate duplicate into a legitimate later request.
    const fixed = Date.now();
    await db.doc('messageBudgets/' + createHash('sha256').update(users[0]).digest('hex')).set({ lastSentAt: fixed });
    const now = Date.now;
    Date.now = () => fixed + 1;
    try { await assert.rejects(send(payload()), /rate limited/); }
    finally { Date.now = now; }
  });
  for (const [name, patch] of [
    ['forged sender', { senderId: users[2] }], ['forged role', { senderRole: 'admin' }],
    ['nonexistent recipient', { recipientId: 'missing-user' }],
    ['cross-client', { recipientId: users[2] }], ['cross-practitioner', { recipientId: users[3] }],
    ['malformed text', { text: 42 }], ['empty text', { text: '  ' }],
    ['oversized text', { text: 'x'.repeat(3001) }], ['path injection', { recipientId: '../users/admin' }],
  ] as const) await t.test(name, async () => { await assert.rejects(send({ ...payload(), ...patch })); });
  await t.test('unauthenticated', async () => { await assert.rejects(send(payload(), '')); });
  await t.test('forged token', async () => { await assert.rejects(send(payload(), 'forged-token')); });
  await t.test('inactive sender', async () => {
    await db.doc('users/' + users[0]).update({ activeStatus: 'suspended' });
    await assert.rejects(send(payload()), /Account unavailable/);
    await db.doc('users/' + users[0]).update({ activeStatus: 'active' });
  });
  await t.test('withdrawn consent', async () => {
    await db.doc('users/' + users[0]).update({ consentWithdrawn: true });
    await assert.rejects(send(payload()), /not authorized/);
    await db.doc('users/' + users[0]).update({ consentWithdrawn: false });
  });
  await t.test('disabled recipient', async () => {
    await auth.updateUser(users[1], { disabled: true });
    await assert.rejects(send(payload()));
    await auth.updateUser(users[1], { disabled: false });
  });
  await t.test('unassigned practitioner cannot initiate a conversation', async () => {
    await assert.rejects(send({ ...payload(), recipientId: users[0] }, await tokenFor(users[3])), /not authorized/);
  });
  await t.test('message IDs cannot overwrite or replay an existing message', async () => {
    await assert.rejects(send({ ...payload(), id: acceptedId, recipientId: users[0] }, await tokenFor(users[1])));
    assert.equal((await db.doc('messages/' + acceptedId).get()).get('senderId'), users[0]);
  });
  await t.test('legitimate practitioner reply', async () => {
    const reply = await send({ ...payload(), recipientId: users[0] }, await tokenFor(users[1]));
    assert.equal(reply.senderRole, 'affiliate');
  });
  await t.test('disabled sender', async () => {
    await auth.updateUser(users[0], { disabled: true });
    await assert.rejects(send(payload()));
    await auth.updateUser(users[0], { disabled: false });
  });
  await t.test('revoked token', async () => {
    // Emulator uses second-resolution auth_time; ensure it is strictly earlier.
    await auth.revokeRefreshTokens(users[0]);
    const record = await auth.getUser(users[0]);
    if (new Date(record.tokensValidAfterTime!).getTime() <= JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).auth_time * 1000)
      await new Promise(resolve => setTimeout(resolve, 1100));
    await auth.revokeRefreshTokens(users[0]);
    await assert.rejects(send(payload()));
  });
});
