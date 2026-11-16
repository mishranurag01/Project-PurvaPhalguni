/** V-002: loopback HTTP and in-memory provider fixtures; no credentials/network providers. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { createStagingApp } from '../server/stagingApp';

const firebase = initializeApp({ projectId: 'demo-v002-budgets' }, 'purvaphalguni-server');
const { auth, db } = getFirebaseAdminServices();
const original = { getUser: auth.getUser, verify: auth.verifyIdToken, collection: db.collection, doc: db.doc, transaction: db.runTransaction };
const priorStudio = process.env.STUDIO_BACKEND_ENABLED;
let verifies = 0, reads = 0, transactions = 0;
const profile = (uid: string) => ({ id: uid, role: uid === 'admin' ? 'admin' : 'client', activeStatus: 'active', consentGiven: true });
before(() => {
  process.env.STUDIO_BACKEND_ENABLED = 'true';
  auth.getUser = (async (uid: string) => ({ uid, emailVerified: true })) as typeof auth.getUser;
  auth.verifyIdToken = (async (token: string, revoked: boolean) => {
    verifies++;
    assert.equal(revoked, true, 'revocation must remain checked');
    if (!['client-a', 'client-a-rotated', 'client-b', 'admin'].includes(token)) throw new Error('Synthetic invalid token');
    return { uid: token === 'client-a-rotated' ? 'client-a' : token, iat: 1, exp: 9999999999 };
  }) as typeof auth.verifyIdToken;
  db.collection = ((name: string) => ({ doc: (uid: string) => ({ get: async () => {
    reads++;
    return { exists: name === 'users' || uid === 'admin', data: () => name === 'users' ? profile(uid) : { enabled: true }, get: (key: string) => (profile(uid) as Record<string, unknown>)[key] };
  } }) })) as unknown as typeof db.collection;
  db.doc = ((path: string) => ({ path, get: async () => {
    reads++; throw new Error('Synthetic public projection unavailable');
  } })) as unknown as typeof db.doc;
  db.runTransaction = (async () => { transactions++; return { data: [] }; }) as typeof db.runTransaction;
});
after(async () => {
  auth.verifyIdToken = original.verify;
  auth.getUser = original.getUser;
  db.collection = original.collection;
  db.doc = original.doc;
  db.runTransaction = original.transaction;
  if (priorStudio === undefined) delete process.env.STUDIO_BACKEND_ENABLED;
  else process.env.STUDIO_BACKEND_ENABLED = priorStudio;
  await deleteApp(firebase);
});
async function withApp(limits: { ip?: number; read?: number; write?: number; public?: number }, run: (call: (path: string, token?: string, method?: string, body?: unknown, headers?: Record<string, string>) => Promise<Response>) => Promise<void>) {
  const app = createApp({ rateLimits: limits });
  assert.equal(app.get('trust proxy'), false);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    await run((path, token, method = 'GET', body, headers = {}) => fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
function rejected(response: Response) {
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.ok(Number(response.headers.get('Retry-After')) >= 1);
}

for (const [path, method, body] of [
  ['/api/auth/me', 'GET', undefined],
  ['/api/bookings', 'GET', undefined],
  ['/api/bookings', 'POST', { workflow: 'unpaid_request' }],
  ['/api/clients/client-a/notes', 'GET', undefined],
  ['/api/clients/client-a/summaries', 'GET', undefined],
  ['/api/charts/generate', 'POST', { clientId: 'client-a' }],
  ['/api/auth/login', 'POST', {}],
] as const) {
  test(`V002 pre-auth exhaustion: ${method} ${path}`, async () => {
    await withApp({ ip: 1 }, async call => {
      const first = await call(path, undefined, method, body);
      assert.notEqual(first.status, 429);
      const counts = [verifies, reads, transactions];
      rejected(await call(path, 'invalid-fixture', method, body, { 'X-Forwarded-For': '192.0.2.99', Forwarded: 'for=198.51.100.1' }));
      assert.deepEqual([verifies, reads, transactions], counts, 'IP rejection must avoid all Firebase work');
    });
  });
}

test('V002 concurrent invalid tokens exhaust the socket budget despite forwarded-IP rotation', async () => {
  await withApp({ ip: 2 }, async call => {
    const before = verifies;
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => call('/api/auth/me', 'invalid-fixture', 'GET', undefined, { 'X-Forwarded-For': `192.0.2.${i}` })));
    assert.equal(results.filter(r => r.status === 401).length, 2);
    assert.equal(results.filter(r => r.status === 429).length, 6);
    assert.equal(verifies - before, 2);
  });
});

test('V002 UID budgets span aliases, isolate users, and separate reads/writes; HEAD is a read', async () => {
  await withApp({ ip: 100, read: 1, write: 1 }, async call => {
    assert.equal((await call('/api/auth/me', 'client-a')).status, 200);
    let count = reads, txCount = transactions;
    rejected(await call('/api/bookings', 'client-a'));
    assert.equal(reads, count, 'UID rejection avoids profile reads');
    assert.equal(transactions, txCount, 'UID rejection avoids history transactions');
    rejected(await call('/API/AUTH/ME/', 'client-a', 'HEAD'));
    rejected(await call('/api/auth/me?uid=client-b', 'client-a-rotated', 'GET', undefined, { 'X-User-ID': 'client-b' }));
    assert.equal(reads, count, 'rotated tokens and forged UID hints cannot reset the budget');
    assert.equal((await call('/api/auth/me', 'client-b')).status, 200);
    // A malformed intake is authenticated and budgeted before normalization/transactions.
    assert.equal((await call('/api/bookings', 'client-a', 'POST', { workflow: 'unpaid_request' })).status, 400);
    txCount = transactions;
    rejected(await call('/api/clients/client-a/consent', 'client-a', 'POST', {}));
    assert.equal(transactions, txCount);
    assert.equal((await call('/api/bookings', 'client-b', 'POST', { workflow: 'unpaid_request' })).status, 400);
  });
});

for (const path of ['/api/bookings', '/api/client/bookings', '/api/clients/client-a/notes', '/api/clients/client-a/summaries']) {
  test(`V002 authenticated migrated route exhaustion: ${path}`, async () => {
    await withApp({ ip: 100, read: 1 }, async call => {
      assert.equal((await call(path, 'client-a')).status, 200);
      const count = [reads, transactions];
      rejected(await call(path, 'client-a'));
      assert.deepEqual([reads, transactions], count);
    });
  });
}

test('V002 booking replays cannot bypass UID budgets or open another transaction', async () => {
  const collection = db.collection, transaction = db.runTransaction;
  try {
    db.collection = ((name: string) => name === 'bookings' ? { doc: (id: string) => ({ id }) } : collection.call(db, name)) as typeof db.collection;
    db.runTransaction = (async () => {
      transactions++;
      return { replay: true, booking: { id: 'synthetic-replay', publicReference: 'PF26-ABCDEFGH', status: 'pending_verification', paymentStatus: 'pending' } };
    }) as typeof db.runTransaction;
    const body = { workflow: 'unpaid_request', idempotencyKey: 'synthetic-replay-key', serviceId: 'service-a', clientName: 'Synthetic', whatsappConsent: false,
      date: '2099-01-01', time: '12:00', timezone: 'Etc/UTC', consentVersion: 'v2.4', consentAccepted: true, nonMedicalConfirmed: true,
      birthDetails: { date: '2000-01-01', time: '12:00', city: 'Synthetic City', latitude: 0, longitude: 0 } };
    await withApp({ ip: 100, write: 1 }, async call => {
      assert.equal((await call('/api/bookings', 'client-a', 'POST', body)).status, 200);
      const count = transactions;
      rejected(await call('/api/bookings', 'client-a', 'POST', body));
      assert.equal(transactions, count);
    });
  } finally { db.collection = collection; db.runTransaction = transaction; }
});

test('V002 existing Studio/public limits count one request once', async () => {
  await withApp({ ip: 2, read: 2, public: 1 }, async call => {
    assert.equal((await call('/api/studio/session', 'admin')).status, 200);
    assert.equal((await call('/api/studio/session', 'admin')).status, 200);
    rejected(await call('/api/studio/session', 'admin'));
  });
  await withApp({ ip: 100, public: 1 }, async call => {
    assert.equal((await call('/api/settings')).status, 503); // synthetic database has no public settings
    rejected(await call('/api/services'));
    assert.equal((await call('/api/auth/me', 'client-a')).status, 200);
  });
});

test('V002 staging retains its public intake budget and ingress behavior', async () => {
  const app = createStagingApp('synthetic-ingress', ['http://fixture.test']);
  // A tiny replacement budget keeps this local test bounded.
  const { ApiRequestBudget } = await import('../server/apiRateLimit');
  app.locals.apiRequestBudget = new ApiRequestBudget({ ip: 2, read: 1, write: 1, public: 1 });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/bookings`;
    const options = { method: 'POST', headers: { Origin: 'http://fixture.test', 'X-Staging-Proxy-Token': 'synthetic-ingress', 'Content-Type': 'application/json' }, body: JSON.stringify({ workflow: 'unpaid_request' }) };
    assert.equal((await fetch(url, options)).status, 401);
    rejected(await fetch(url, options));
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});


test('V002 client booking history pages are bounded, scoped and resumable', async () => {
  const collection = db.collection, transaction = db.runTransaction;
  const records = Array.from({ length: 105 }, (_, i) => ({ id: `booking-${String(i).padStart(3, '0')}`, exists: true,
    get: (key: string) => key === 'clientId' ? 'client-a' : undefined,
    data: () => ({ clientId: 'client-a' }) }));
  const limits: number[] = [];
  let after = '', cap = Infinity;
  const history = {
    where: (field: string, op: string, uid: string) => {
      assert.deepEqual([field, op, uid], ['clientId', '==', 'client-a']);
      after = ''; cap = Infinity; return history;
    },
    orderBy: () => history,
    startAfter: (cursor: string) => { after = cursor; return history; },
    limit: (size: number) => { limits.push(size); cap = size; return history; },
  };
  try {
    db.collection = ((name: string) => name === 'bookings' ? history : collection.call(db, name)) as typeof db.collection;
    db.runTransaction = (async (run: (tx: unknown) => Promise<unknown>) => run({ get: async (ref: { path?: string }) => {
      if (ref === history) return { docs: records.filter(r => r.id > after).slice(0, cap) };
      return { exists: true, get: (key: string) => (profile('client-a') as Record<string, unknown>)[key] };
    } })) as typeof db.runTransaction;
    await withApp({ ip: 100 }, async call => {
      const first = await call('/api/bookings', 'client-a');
      assert.equal(first.status, 200);
      const page1 = await first.json();
      assert.equal(page1.data.length, 100);
      assert.equal(page1.nextCursor, 'booking-099');
      const second = await call('/api/client/bookings?cursor=' + page1.nextCursor, 'client-a');
      assert.equal(second.status, 200);
      const page2 = await second.json();
      assert.equal(page2.data.length, 5);
      assert.equal(page2.nextCursor, null);
      assert.equal(new Set([...page1.data, ...page2.data].map(r => r.id)).size, 105);
      assert.equal((await call('/api/bookings?cursor=bad%2Fpath', 'client-a')).status, 400);
      assert.deepEqual(limits, [101, 101]);
    });
  } finally { db.collection = collection; db.runTransaction = transaction; }
});

test('V002 ingress is shared, precedes JSON parsing and preserves allowed-origin CORS on rejection', async () => {
  const origins = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = 'http://fixture.test';
  try {
    await withApp({ ip: 1 }, async call => {
      assert.equal((await call('/api/auth/me')).status, 401);
      // A JSON primitive would be rejected by express.json's strict parser if
      // parsing ran first. Instead the exhausted ingress guard must return 429.
      const response = await call('/api/unknown', undefined, 'POST', 'invalid-object', {
        Origin: 'http://fixture.test', 'X-Forwarded-For': '192.0.2.44',
      });
      rejected(response);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'http://fixture.test');
    });
  } finally {
    if (origins === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = origins;
  }
});
