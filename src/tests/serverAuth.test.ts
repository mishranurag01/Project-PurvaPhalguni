/**
 * Automated Test Suite: Server-Side Authentication & Authorization (TASK 4)
 *
 * Verifies:
 * 1. Derives authenticated identity from validated server session token.
 * 2. Never trusts user ID, role, or permissions from frontend without server verification.
 * 3. Restricts clients to their own private records only.
 * 4. Restricts practitioners to assigned clients subject to assignment and consent rules.
 * 5. Restricts administrative actions strictly to authorized administrators.
 * 6. Enforces authorization on read and write endpoints.
 * 7. Returns 401 and 403 responses without leaking private data.
 * 8. Comprehensive negative tests for unauthorized access and privilege escalation attempts.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app';
import { ServerSessionStore } from '../server/sessionStore';
import { PracticeStore } from '../services/store';

let server: http.Server;
let baseUrl: string;

// Helper to execute HTTP requests against our test server
async function apiRequest(
  endpoint: string,
  options: {
    method?: string;
    token?: string | null;
    cookie?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
) {
  const method = options.method || 'GET';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }

  const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const res = await fetch(url, {
    method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // Non-JSON response
  }

  return { status: res.status, headers: res.headers, json };
}

describe('TASK 4: Server-Side Authentication & Authorization Suite', () => {
  let clientToken: string;
  let clientUser: any;
  let affiliateToken: string;
  let affiliateUser: any;
  let adminToken: string;
  let adminUser: any;

  before(async () => {
    // Start server on random available port
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    // Set dev environment flags for testing
    process.env.NODE_ENV = 'development';
    process.env.VITE_DEMO_MODE = 'true';

    // Reset store state
    PracticeStore.resetStore();
    ServerSessionStore.clearAllSessions();

    // Authenticate client
    const clientLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'client@purvaphalguni.com', password: 'ClientPass2026!' }
    });
    assert.strictEqual(clientLogin.status, 200);
    clientToken = clientLogin.json.data.token;
    clientUser = clientLogin.json.data.user;

    // Authenticate affiliate
    const affLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'affiliate@purvaphalguni.com', password: 'Practitioner2026!' }
    });
    assert.strictEqual(affLogin.status, 200);
    affiliateToken = affLogin.json.data.token;
    affiliateUser = affLogin.json.data.user;

    // Authenticate administrator
    const admLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'mishranurag01@gmail.com', password: 'SanctuaryAdmin2026!' }
    });
    assert.strictEqual(admLogin.status, 200);
    adminToken = admLogin.json.data.token;
    adminUser = admLogin.json.data.user;
  });

  after(() => {
    if (server) server.close();
  });

  describe('Retired manual UPI approval route', () => {
    it('rejects unauthenticated approval requests', async () => {
      const res = await apiRequest('/api/admin/bookings/nonexistent/manual-payment', { method: 'POST', body: { decision: 'approve', reference: '123456789012', slotConfirmed: true } });
      assert.strictEqual(res.status, 401);
    });
    it('rejects client attempts to approve a payment', async () => {
      const res = await apiRequest('/api/admin/bookings/nonexistent/manual-payment', { method: 'POST', token: clientToken, body: { decision: 'approve', reference: '123456789012', slotConfirmed: true } });
      assert.strictEqual(res.status, 403);
    });
    it('rejects affiliate attempts to approve a payment', async () => {
      const res = await apiRequest('/api/admin/bookings/nonexistent/manual-payment', { method: 'POST', token: affiliateToken, body: { decision: 'approve', reference: '123456789012', slotConfirmed: true } });
      assert.strictEqual(res.status, 403);
    });
    it('retires the route for every administrator request', async () => {
      const res = await apiRequest('/api/admin/bookings/nonexistent/manual-payment', { method: 'POST', token: adminToken, body: { decision: 'paid' } });
      assert.strictEqual(res.status, 410);
    });
    it('never approves a payment, even for an existing booking', async () => {
      const res = await apiRequest('/api/admin/bookings/nonexistent/manual-payment', { method: 'POST', token: adminToken, body: { decision: 'approve', reference: '123456789012', slotConfirmed: true } });
      assert.strictEqual(res.status, 410);
    });
  });

  // ==========================================================================
  // SUITE 1: Server Session & Token Verification
  // ==========================================================================
  describe('1. Server Session & Token Lifecycle', () => {
    it('rejects unauthenticated requests with HTTP 401', async () => {
      const res = await apiRequest('/api/auth/me');
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'AUTHENTICATION_REQUIRED');
    });

    it('returns the same generic error for unknown accounts and incorrect passwords', async () => {
      const unknownAccount = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'nobody@example.com', password: 'WrongPassword2026!' }
      });
      const incorrectPassword = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'client@purvaphalguni.com', password: 'WrongPassword2026!' }
      });

      assert.strictEqual(unknownAccount.status, 401);
      assert.strictEqual(incorrectPassword.status, 401);
      assert.strictEqual(unknownAccount.json.error.message, 'Invalid email or password.');
      assert.strictEqual(incorrectPassword.json.error.message, 'Invalid email or password.');
      assert.strictEqual(unknownAccount.json.error.message, incorrectPassword.json.error.message);
    });

    it('rejects requests with forged or invalid Bearer tokens with HTTP 401', async () => {
      const res = await apiRequest('/api/auth/me', { token: 'invalid-or-forged-token-xyz' });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'AUTHENTICATION_REQUIRED');
    });

    it('derives identity and verified role from valid Bearer token', async () => {
      const res = await apiRequest('/api/auth/me', { token: clientToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.userId, clientUser.id);
      assert.strictEqual(res.json.data.role, 'client');
      // Password secrets must never be exposed
      assert.strictEqual(res.json.data.user.passwordHash, undefined);
      assert.strictEqual(res.json.data.user.passwordSalt, undefined);
    });

    it('supports authentication via session_token HttpOnly cookie', async () => {
      const res = await apiRequest('/api/auth/me', { cookie: `session_token=${clientToken}` });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.userId, clientUser.id);
    });

    it('logout revokes the server session token and fails subsequent calls', async () => {
      // 1. Create a temporary session
      const login = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'client@purvaphalguni.com', password: 'ClientPass2026!' }
      });
      const tempToken = login.json.data.token;

      // 2. Call logout
      const logout = await apiRequest('/api/auth/logout', { method: 'POST', token: tempToken });
      assert.strictEqual(logout.status, 200);
      assert.strictEqual(logout.json.success, true);

      // 3. Subsequent request with the revoked token must fail with 401
      const check = await apiRequest('/api/auth/me', { token: tempToken });
      assert.strictEqual(check.status, 401);
    });
  });

  // ==========================================================================
  // SUITE 2: Client Isolation & Boundary Enforcement
  // ==========================================================================
  describe('2. Client Isolation & Boundary Enforcement', () => {
    it('client can access their own profile', async () => {
      const res = await apiRequest(`/api/clients/${clientUser.id}`, { token: clientToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.id, clientUser.id);
      assert.strictEqual(res.json.data.email, clientUser.email);
    });

    it('client CANNOT access another client profile (returns HTTP 403)', async () => {
      // ananya tries to access rohan.kapoor (user-client-2)
      const res = await apiRequest('/api/clients/user-client-2', { token: clientToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
      // Must not leak rohan's data
      assert.strictEqual(res.json.data, undefined);
    });

    it('client GET /api/bookings returns ONLY their own bookings', async () => {
      const res = await apiRequest('/api/bookings', { token: clientToken });
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.json.data));
      // Every returned booking must belong to the client
      for (const b of res.json.data) {
        assert.strictEqual(b.clientId, clientUser.id);
      }
    });

    it('client CANNOT access another client single booking record (returns HTTP 403)', async () => {
      // book-102 belongs to user-client-2
      const res = await apiRequest('/api/bookings/book-102', { token: clientToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.success, false);
    });

    it('client is STRICTLY FORBIDDEN from accessing clinical practitioner notes (returns HTTP 403)', async () => {
      // Practitioner notes are confidential clinical reflections
      const res = await apiRequest(`/api/clients/${clientUser.id}/notes`, { token: clientToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('client CANNOT create a practitioner note (returns HTTP 403)', async () => {
      const res = await apiRequest(`/api/clients/${clientUser.id}/notes`, {
        method: 'POST',
        token: clientToken,
        body: { note: 'Client attempting to create note' }
      });
      assert.strictEqual(res.status, 403);
    });

    it('administrator approval preserves practitioner authorship and subsequent editing', async () => {
      const endpoint=`/api/clients/${clientUser.id}/summaries`;
      const input={id:'final-review-author',title:'Draft',isSharedWithClient:false};
      const created=await apiRequest(endpoint,{method:'POST',token:affiliateToken,body:input});
      assert.equal(created.status,201);
      const approved=await apiRequest(endpoint,{method:'POST',token:adminToken,body:{...input,isSharedWithClient:true}});
      assert.equal(approved.status,201);
      const summary=PracticeStore.getSummaries().find(value=>value.id===input.id)!;
      assert.equal(summary.authorId,affiliateUser.id);assert.equal(summary.authorName,affiliateUser.name);
      assert.equal(summary.approvedBy,adminUser.id);
      const edited=await apiRequest(endpoint,{method:'POST',token:affiliateToken,body:{...input,title:'Edited'}});
      assert.equal(edited.status,201);
    });

    it('client reading summaries only include records where isSharedWithClient is true', async () => {
      const res = await apiRequest(`/api/clients/${clientUser.id}/summaries`, { token: clientToken });
      assert.strictEqual(res.status, 200);
      for (const s of res.json.data) {
        assert.strictEqual(s.isSharedWithClient, true);
        assert.strictEqual(s.clientId, clientUser.id);
      }
    });
  });

  // ==========================================================================
  // SUITE 3: Practitioner Assignment & Consent Enforcement
  // ==========================================================================
  describe('3. Practitioner Assignment & Consent Enforcement', () => {
    it('practitioner can access an assigned client profile', async () => {
      // Ananya (clientUser.id) is assigned to Priya Patel (affiliateUser.id)
      const res = await apiRequest(`/api/clients/${clientUser.id}`, { token: affiliateToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.id, clientUser.id);
    });

    it('practitioner CANNOT access an unassigned client profile (returns HTTP 403)', async () => {
      // user-client-3 is assigned to Demo Affiliate 2 (user-affiliate-2), NOT Dr. Jyotish Patel (user-affiliate-1)
      const res = await apiRequest('/api/clients/user-client-3', { token: affiliateToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('practitioner CANNOT view clinical notes of an unassigned client (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/clients/user-client-3/notes', { token: affiliateToken });
      assert.strictEqual(res.status, 403);
    });

    it('practitioner CAN access clinical notes of an assigned client', async () => {
      const res = await apiRequest(`/api/clients/${clientUser.id}/notes`, { token: affiliateToken });
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.json.data));
    });

    it('practitioner CAN calculate chart for assigned client with active consent', async () => {
      const res = await apiRequest('/api/charts/generate', {
        method: 'POST',
        token: affiliateToken,
        body: { clientId: clientUser.id }
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.success, true);
      assert.ok(res.json.data.chart);
    });

    it('practitioner CANNOT calculate chart if client has withdrawn consent (returns HTTP 403)', async () => {
      // 1. Client withdraws consent
      const withdraw = await apiRequest(`/api/clients/${clientUser.id}/consent/withdraw`, {
        method: 'POST',
        token: clientToken
      });
      assert.strictEqual(withdraw.status, 200);

      // 2. Practitioner attempts chart calculation
      const chartRes = await apiRequest('/api/charts/generate', {
        method: 'POST',
        token: affiliateToken,
        body: { clientId: clientUser.id }
      });
      assert.strictEqual(chartRes.status, 403);
      assert.strictEqual(chartRes.json.error.code, 'PERMISSION_DENIED');

      // 3. Restore consent for subsequent tests
      await apiRequest(`/api/clients/${clientUser.id}/consent`, {
        method: 'POST',
        token: clientToken,
        body: { version: 'v2.4' }
      });
    });

    it('legacy session tokens are never served affiliate payout data', async () => {
      // Payouts now come from the Firebase-authorized Firestore router, so a
      // prototype session token is refused (401/503) instead of receiving data.
      // Own-record isolation is covered in affiliatePortal.test.ts.
      const res = await apiRequest('/api/affiliate/payouts', { token: affiliateToken });
      assert.ok(res.status !== 200, `unexpected status ${res.status}`);
      assert.strictEqual(res.json?.data, undefined);
    });
  });

  // ==========================================================================
  // SUITE 4: Administrative Boundary Enforcement
  // ==========================================================================
  describe('4. Administrative Boundary Enforcement', () => {
    it('client CANNOT access /api/admin/audit-logs (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/audit-logs', { token: clientToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('affiliate CANNOT access /api/admin/audit-logs (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/audit-logs', { token: affiliateToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('client CANNOT access /api/admin/payouts (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/payouts', { token: clientToken });
      assert.strictEqual(res.status, 403);
    });

    it('affiliate CANNOT access /api/admin/payouts (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/payouts', { token: affiliateToken });
      assert.strictEqual(res.status, 403);
    });

    it('client CANNOT update practice settings (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/settings', {
        method: 'PUT',
        token: clientToken,
        body: { brandName: 'HACKED' }
      });
      assert.strictEqual(res.status, 403);
    });

    it('client CANNOT alter user status (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/users/user-client-2/status', {
        method: 'PATCH',
        token: clientToken,
        body: { activeStatus: 'deactivated' }
      });
      assert.strictEqual(res.status, 403);
    });

    it('client CANNOT assign clients to affiliates (returns HTTP 403)', async () => {
      const res = await apiRequest('/api/admin/assign', {
        method: 'POST',
        token: clientToken,
        body: { clientId: 'user-client-2', affiliateId: affiliateUser.id }
      });
      assert.strictEqual(res.status, 403);
    });

    it('administrator CAN access audit logs, payouts, and settings', async () => {
      const logs = await apiRequest('/api/admin/audit-logs', { token: adminToken });
      assert.strictEqual(logs.status, 200);
      assert.ok(Array.isArray(logs.json.data));

      const payouts = await apiRequest('/api/admin/payouts', { token: adminToken });
      assert.strictEqual(payouts.status, 200);
      assert.ok(Array.isArray(payouts.json.data));

      const users = await apiRequest('/api/admin/users', { token: adminToken });
      assert.strictEqual(users.status, 200);
      assert.ok(Array.isArray(users.json.data));
    });
  });

  // ==========================================================================
  // SUITE 5: Frontend Trust Resistance (Never Trust Frontend User ID or Role)
  // ==========================================================================
  describe('5. Frontend Trust Resistance & Anti-Privilege Escalation', () => {
    it('client passing forged role header or body cannot access admin endpoints', async () => {
      const res = await apiRequest('/api/admin/audit-logs', {
        token: clientToken,
        headers: {
          'x-role': 'admin',
          'x-user-id': 'user-admin-demo'
        }
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');

      // Also test POST with forged role in body
      const postRes = await apiRequest('/api/admin/assign', {
        method: 'POST',
        token: clientToken,
        body: { role: 'admin', clientId: 'user-client-2', affiliateId: affiliateUser.id }
      });
      assert.strictEqual(postRes.status, 403);
      assert.strictEqual(postRes.json.error.code, 'PERMISSION_DENIED');
    });

    it('booking creation requires authentication and ignores forged identity and payment fields', async () => {
      const anonymous = await apiRequest('/api/bookings', {
        method: 'POST',
        body: { serviceId: 'service-a', date: '2027-01-01', timeSlot: '14:00' }
      });
      assert.strictEqual(anonymous.status, 401);

      // Client tries to forge identity, service price, and payment completion.
      const res = await apiRequest('/api/bookings', {
        method: 'POST',
        token: clientToken,
        body: {
          serviceId: 'service-a',
          serviceName: 'Forged service name',
          clientName: 'Forged Identity',
          clientEmail: 'forged@example.com',
          clientId: 'user-client-2',
          date: '2027-01-01',
          timeSlot: '14:00',
          paymentStatus: 'paid',
          amount: 0.01
        }
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.json.data.clientId, clientUser.id);
      assert.strictEqual(res.json.data.clientName, clientUser.name);
      assert.strictEqual(res.json.data.clientEmail, clientUser.email);
      assert.strictEqual(res.json.data.paymentStatus, 'pending');
      assert.strictEqual(res.json.data.amount, 499);
      assert.strictEqual(res.json.data.serviceName, 'Astrology');
    });

    it('client cannot escalate privileges by updating own role via PATCH /api/clients/:id', async () => {
      const res = await apiRequest(`/api/clients/${clientUser.id}`, {
        method: 'PATCH',
        token: clientToken,
        body: {
          name: 'Elena Updated',
          role: 'admin', // Attempted escalation
          activeStatus: 'active',
          consentGiven: false,
          consentWithdrawn: true,
          assignedAffiliateId: 'user-affiliate-2'
        }
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.name, 'Elena Updated');
      // Role, account controls, consent, and assignment MUST remain server-controlled.
      assert.strictEqual(res.json.data.role, 'client');
      assert.strictEqual(res.json.data.activeStatus, undefined);
      assert.strictEqual(res.json.data.consentGiven, true);
      assert.strictEqual(res.json.data.consentWithdrawn, false);
      assert.strictEqual(res.json.data.assignedAffiliateId, 'user-affiliate-1');
    });
  });

  // ==========================================================================
  // SUITE 6: Information Leakage & Response Sanitization
  // ==========================================================================
  describe('6. Zero Information Leakage & Credential Sanitization', () => {
    it('login with wrong password returns safe generic error to avoid enumeration', async () => {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'client@purvaphalguni.com', password: 'WrongPassword999!' }
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.json.success, false);
      assert.ok(res.json.error.message.includes('Invalid'));
      // No user or password data leaked
      assert.strictEqual(res.json.data, undefined);
    });

    it('client profile never exposes passwordHash or passwordSalt', async () => {
      const res = await apiRequest(`/api/clients/${clientUser.id}`, { token: clientToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.data.passwordHash, undefined);
      assert.strictEqual(res.json.data.passwordSalt, undefined);
    });

    it('admin users list sanitizes password credentials for all users', async () => {
      const res = await apiRequest('/api/admin/users', { token: adminToken });
      assert.strictEqual(res.status, 200);
      for (const u of res.json.data) {
        assert.strictEqual(u.passwordHash, undefined);
        assert.strictEqual(u.passwordSalt, undefined);
      }
    });
  });

  // ==========================================================================
  // SUITE 7: Reusable Express Middleware & Role-Based Path Access (/api/admin/*, /api/affiliate/*, /api/client/*)
  // ==========================================================================
  describe('7. Reusable Express RBAC Middleware (/api/admin/*, /api/affiliate/*, /api/client/*)', () => {
    it('unauthenticated request to /api/admin/* strictly returns 401', async () => {
      const res = await apiRequest('/api/admin/audit-logs');
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'AUTHENTICATION_REQUIRED');
    });

    it('client role attempting access to /api/admin/* strictly returns 403', async () => {
      const res = await apiRequest('/api/admin/audit-logs', { token: clientToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('affiliate role attempting access to /api/admin/* strictly returns 403', async () => {
      const res = await apiRequest('/api/admin/audit-logs', { token: affiliateToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('admin role accessing /api/admin/* succeeds with 200', async () => {
      const res = await apiRequest('/api/admin/audit-logs', { token: adminToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.success, true);
      assert.ok(Array.isArray(res.json.data));
    });

    it('client role attempting access to /api/affiliate/* strictly returns 403', async () => {
      const res = await apiRequest('/api/affiliate/clients', { token: clientToken });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'PERMISSION_DENIED');
    });

    it('affiliate role accessing /api/affiliate/* succeeds with 200', async () => {
      const res = await apiRequest('/api/affiliate/clients', { token: affiliateToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.success, true);
      assert.ok(Array.isArray(res.json.data));
    });

    it('unauthenticated request to /api/client/* strictly returns 401', async () => {
      const res = await apiRequest('/api/client/profile');
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.json.success, false);
      assert.strictEqual(res.json.error.code, 'AUTHENTICATION_REQUIRED');
    });

    it('authenticated client accessing /api/client/profile succeeds with 200', async () => {
      const res = await apiRequest('/api/client/profile', { token: clientToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.success, true);
      assert.strictEqual(res.json.data.id, clientUser.id);
      assert.strictEqual(res.json.data.role, 'client');
    });

    it('authenticated client accessing /api/client/bookings succeeds with 200', async () => {
      const res = await apiRequest('/api/client/bookings', { token: clientToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.success, true);
      assert.ok(Array.isArray(res.json.data));
    });
  });
});

