import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { LEGACY_ISSUANCE_COLLECTION, LEGACY_TOKEN_HASH_COLLECTION } from '../../packages/receipts/receipt-legacy-compatibility.mjs';

let server: Server;
let base: string;
const issued = randomBytes(32).toString('hex');
const revoked = randomBytes(32).toString('hex');
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

// Environment names the verification route reads, with fixture-only values.
const LIMITER_KEY_NAME = 'RECEIPT_RATE_LIMIT_HMAC_KEY';
const fixtureEnvironment: Record<string, string> = {
  RECEIPT_SIGNING_ENABLED: 'false',
  [LIMITER_KEY_NAME]: randomBytes(32).toString('hex'),
};

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = 'demo-purvaphalguni';
  // Issuance is disabled and no signing/token configuration is present.
  Object.assign(process.env, fixtureEnvironment);
  delete process.env.RECEIPT_SIGNING_KEY_FILE;
  delete process.env.RECEIPT_SIGNING_CERT_FILE;
  delete process.env.RECEIPT_TOKEN_KEYS_JSON;
  const { db } = getFirebaseAdminServices();
  const record = (token: string, status: string) => ({
    reference: 'PP-' + status + '-1',
    status,
    issuedAt: '2026-11-01T10:00:00.000Z',
    verificationTokenHash: hash(token),
    bookingId: 'booking-private-1',
    tokenCiphertext: 'private-token-ciphertext',
    signature: 'private-signature-bytes',
    publicVerification: { service: 'Jyotish Consultation', amount: 5100, currency: 'INR' },
  });
  for (const [token, status] of [[issued, 'VALID'], [revoked, 'REVOKED']] as const) {
    await db.doc(`${LEGACY_ISSUANCE_COLLECTION}/PP-${status}-1`).set({ record: record(token, status) });
    await db.doc(`${LEGACY_TOKEN_HASH_COLLECTION}/${hash(token)}`).set({ reference: `PP-${status}-1` });
  }
  await new Promise<void>(resolve => { server = createApp().listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/receipt/verify`;
});
after(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });

async function verify(token: string) {
  const response = await fetch(`${base}?token=${encodeURIComponent(token)}`);
  return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.json() as any };
}

test('verification of a previously issued receipt works while issuance is disabled', async () => {
  const result = await verify(issued);
  assert.equal(result.status, 200);
  assert.equal(result.cacheControl, 'no-store');
  assert.deepEqual(result.body, {
    reference: 'PP-VALID-1',
    status: 'ISSUED',
    issuedAt: '2026-11-01T10:00:00.000Z',
    service: 'Jyotish Consultation',
    amount: 5100,
    currency: 'INR',
  });
});

test('revoked receipts stay findable but report their revocation', async () => {
  const result = await verify(revoked);
  assert.equal(result.status, 200);
  assert.equal(result.body.status, 'REVOKED');
});

test('invalid, unknown and malformed tokens all return the same 404', async () => {
  const unknown = await verify(randomBytes(32).toString('hex'));
  const malformed = await verify('not-a-token');
  assert.equal(unknown.status, 404);
  assert.equal(malformed.status, 404);
  assert.deepEqual(unknown.body, malformed.body);
});

test('verification fails closed without its rate-limit key but not without signing configuration', async () => {
  const saved = process.env[LIMITER_KEY_NAME];
  process.env[LIMITER_KEY_NAME] = '';
  try {
    assert.equal((await verify(issued)).status, 503);
  } finally {
    process.env[LIMITER_KEY_NAME] = saved;
  }
  // No signing key, certificate or token key is configured in this suite.
  assert.equal((await verify(issued)).status, 200);
});
