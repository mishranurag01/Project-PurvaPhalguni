import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authenticateToken, requireAdmin, parseCookies } from '../server/authMiddleware';
import { ServerSessionStore } from '../server/sessionStore';

for (const cookie of ['session_token=%', 'auth_token=%E0%A4%A']) {
  test(`malformed cookie forwards controlled error: ${cookie}`, { timeout: 2000 }, async () => {
    for (const middleware of [authenticateToken, requireAdmin]) {
      const error = await new Promise<any>(resolve => middleware({ headers: { cookie } } as any, {} as any, resolve));
      assert.equal(error.status, 400);
      assert.equal(error.code, 'INVALID_COOKIE');
    }
  });
}
test('valid cookie decoding preserved', () => {
  assert.equal(parseCookies('unrelated=%; session_token=a%2Fb; auth_token=valid').session_token, 'a/b');
  assert.deepEqual(parseCookies('unrelated=%; another=%E0%A4%A'), {});
});
test('missing token retains 401 contract', async () => {
  let status;
  const res = { status(value: number) { status = value; return this; }, json() {} };
  await authenticateToken({ headers: {} } as any, res as any, () => assert.fail('unexpected next'));
  assert.equal(status, 401);
});
test('unexpected async authentication rejection reaches next', { timeout: 2000 }, async () => {
  const original = ServerSessionStore.getSession;
  const failure = new Error('synthetic store failure');
  try {
    ServerSessionStore.getSession = () => { throw failure; };
    let observed;
    await authenticateToken({ headers: { authorization: 'Bearer synthetic' } } as any, {} as any, error => { observed = error; });
    assert.equal(observed, failure);
    const forwarded = await new Promise<unknown>(resolve => {
      requireAdmin({ headers: { authorization: 'Bearer synthetic' } } as any, {} as any, resolve);
    });
    assert.equal(forwarded, failure);
  } finally { ServerSessionStore.getSession = original; }
});
test('role guard preserves allow and deny behavior', () => {
  for (const role of ['admin', 'client']) {
    let allowed = false;
    let status;
    requireAdmin({ session: { role } } as any, { status(value: number) { status = value; return this; }, json() {} } as any, () => { allowed = true; });
    assert.equal(allowed, role === 'admin');
    if (role === 'client') assert.equal(status, 403);
  }
});

test('Firebase JWT verification preserves revocation, expiry, and RBAC', { timeout: 5000 }, async () => {
  // SDK initialization is local; every provider method used below is mocked.
  const { initializeApp, deleteApp } = await import('firebase-admin/app');
  const app = initializeApp({ projectId: 'demo-alpha-resilience' }, 'purvaphalguni-server');
  const { getFirebaseAdminServices } = await import('../server/firebaseAdmin');
  const { auth, db } = getFirebaseAdminServices();
  const verify = auth.verifyIdToken;
  const collection = db.collection;
  const calls: unknown[][] = [];
  let reads = 0;
  try {
    auth.verifyIdToken = (async (token: string, checkRevoked: boolean) => {
      calls.push([token, checkRevoked]);
      if (token !== 'valid.jwt.fixture') throw Object.assign(new Error('Token expired or revoked'), {
        code: token === 'expired.jwt.fixture' ? 'auth/id-token-expired' : 'auth/id-token-revoked'
      });
      return { uid: 'alpha-client', email: 'alpha@example.test', iat: 100, exp: 200 };
    }) as typeof verify;
    db.collection = ((name: string) => ({ doc: () => ({ get: async () => {
      reads++;
      return { exists: name === 'users', data: () => ({ id: 'alpha-client', role: 'client', activeStatus: 'active' }) };
    } }) })) as unknown as typeof collection;
    for (const token of ['valid.jwt.fixture', 'expired.jwt.fixture', 'revoked.jwt.fixture']) {
      let status: number | undefined;
      let advanced = false;
      const req = { headers: { cookie: `unrelated=%; session_token=${token}` } } as any;
      const res = { status(value: number) { status = value; return this; }, json() {} };
      const previousReads = reads;
      await authenticateToken(req, res as any, error => { assert.ifError(error); advanced = true; });
      if (token === 'valid.jwt.fixture') {
        assert.equal(advanced, true);
        assert.equal(req.session.userId, 'alpha-client');
        assert.equal(req.session.role, 'client');
        requireAdmin(req, res as any, () => assert.fail('client cannot access admin'));
        assert.equal(status, 403);
      } else {
        assert.equal(advanced, false);
        assert.equal(status, 401);
        assert.equal(reads, previousReads, 'rejected tokens cannot read profiles');
      }
    }
    assert.deepEqual(calls, ['valid.jwt.fixture', 'expired.jwt.fixture', 'revoked.jwt.fixture'].map(token => [token, true]));
  } finally {
    auth.verifyIdToken = verify;
    db.collection = collection;
    await deleteApp(app);
  }
});
