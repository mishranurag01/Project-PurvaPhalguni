# API Authentication & Authorization Contract — PURVAPHALGUNI

This document specifies the server-side authentication mechanisms, authorization boundaries, role-based access control (RBAC), attribute-based access control (ABAC), and database security policies governing Project PurvaPhalguni.

---

## 1. Architectural Security Principles

### Principle 1: Server-Authoritative Identity (Never Trust Frontend Input)
The server **never trusts** user identifiers, roles, permission tiers, or status flags supplied by client-side state, URL parameters, headers (`X-Role`, `X-User-Id`), or request bodies.
- Authenticated identity is derived **strictly and exclusively** from a verified server session token.
- Any attempt by a client to submit `{ role: 'admin' }` or forge `clientId` is completely rejected or overridden by the server-authoritative session identity.

### Principle 2: Complete Mediation
Every incoming read and write operation is mediated by the backend authorization layer (`src/server/authMiddleware.ts` and `src/server/api.ts`). Route guards in the frontend SPA (`src/context/PracticeContext.tsx`) exist solely for UX routing; the backend server is the only trusted security boundary.

### Principle 3: Least Privilege & Clinical Confidentiality
- **Clients**: Access only their own private records (bookings, profile, and client-released summaries). Clients have **zero access** to clinical practitioner notes (`GET /api/clients/:id/notes` returns `403 Forbidden`).
- **Practitioners (Affiliates)**: Access only clients assigned to them (`assignedAffiliateId === session.userId`). Astrological chart calculations require active informed consent.
- **Administrators**: Restricted to verified administrative credentials with full audit trail logging.

### Principle 4: Fail-Closed & Zero Information Leakage
If a session token is missing, expired, revoked, or invalid, requests immediately fail with `401 Unauthorized`. If access to a foreign record is attempted, requests fail with `403 Forbidden` without revealing whether private records exist or exposing sensitive client data. Passwords, salts, and hashes are stripped from all responses.

---

## 2. Authentication Contract

### Token & Session Specifications
- **Token Generation**: Cryptographically secure 256-bit random tokens generated via Node.js Web Crypto / `crypto.randomBytes(32).toString('hex')`.
- **Transmission Channels**:
  1. `Authorization: Bearer <token>` header.
  2. `Cookie: session_token=<token>` (`HttpOnly; Secure; SameSite=Lax; Path=/`).
- **Session Lifecycle**:
  - Default TTL: 24 hours (`86,400,000 ms`).
  - Active session revocation on logout (`POST /api/auth/logout`).
  - Bulk revocation on user status change (suspension / deactivation).

---

## 3. Endpoints & Access Control Matrix

| Endpoint | Method | Required Role | ABAC Constraints & Scope | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `/api/auth/login` | POST | Public | Validates email + scrypt password hash; issues session token & cookie. | `200`, `400`, `401` |
| `/api/auth/register-client` | POST | Public | Self-registration; hashes password with scrypt (RFC 7914); returns session. | `201`, `400` |
| `/api/auth/me` | GET | Any Auth | Returns server-derived identity and sanitized profile. | `200`, `401` |
| `/api/auth/logout` | POST | Any Auth | Revokes active server session token; clears session cookie. | `200`, `401` |
| `/api/bookings` | GET | Any Auth | **Client**: only where `clientId == session.userId`.<br>**Affiliate**: only where `affiliateId == session.userId`.<br>**Admin**: all platform bookings. | `200`, `401` |
| `/api/bookings/:id` | GET | Any Auth | Scoped to booking owner (client), assigned practitioner, or admin. | `200`, `401`, `403`, `404` |
| `/api/bookings` | POST | Public / Auth | If client authenticated, server overrides `clientId = session.userId`. In production or with `STUDIO_BACKEND_ENABLED=true` it stays fail-closed with `SECURE_CHECKOUT_NOT_CONFIGURED`; online checkout goes through the payment gateway Worker (`deploy/payments`). | `201`, `400`, `503` |
| `/api/bookings/:id/status` | PATCH | Any Auth | **Client**: Can only cancel own booking.<br>**Affiliate**: Can update status of assigned bookings.<br>**Admin**: Full status transition authority. | `200`, `401`, `403`, `404` |
| `/api/clients/:id` | GET | Client/Affiliate/Admin | **Client**: only if `id == session.userId`.<br>**Affiliate**: only if assigned (`assignedAffiliateId == session.userId`).<br>**Admin**: permitted. | `200`, `401`, `403`, `404` |
| `/api/clients/:id` | PATCH | Client/Admin | **Client**: can only update own profile (sensitive fields like `role` stripped).<br>**Affiliate**: `403 Forbidden`.<br>**Admin**: permitted. | `200`, `401`, `403`, `404` |
| `/api/clients/:id/notes` | GET | Affiliate/Admin | **Client**: `403 Forbidden` (strictly confidential clinical notes).<br>**Affiliate**: only if assigned to client.<br>**Admin**: permitted. | `200`, `401`, `403` |
| `/api/clients/:id/notes` | POST | Affiliate/Admin | **Client**: `403 Forbidden`.<br>**Affiliate**: only if assigned to client.<br>**Admin**: permitted. | `201`, `400`, `401`, `403` |
| `/api/clients/:id/summaries` | GET | Any Auth | **Client**: only summaries with `isSharedWithClient == true` and own ID.<br>**Affiliate**: only if assigned to client.<br>**Admin**: all summaries. | `200`, `401`, `403` |
| `/api/clients/:id/summaries` | POST | Affiliate/Admin | **Client**: `403 Forbidden`.<br>**Affiliate**: only for assigned client.<br>**Admin**: permitted. | `201`, `400`, `401`, `403` |
| `/api/clients/:id/consent` | GET | Client/Affiliate/Admin | Client (own ID), assigned practitioner, or admin. | `200`, `401`, `403` |
| `/api/clients/:id/consent` | POST | Client/Admin | Client records informed consent for their own account. | `200`, `401`, `403`, `404` |
| `/api/clients/:id/consent/withdraw` | POST | Client/Admin | Client revokes informed consent. | `200`, `401`, `403`, `404` |
| `/api/charts/generate` | POST | Any Auth | **Client**: only for own `clientId`.<br>**Affiliate**: only if assigned **AND** `consentGiven && !consentWithdrawn`.<br>**Admin**: permitted. | `200`, `400`, `401`, `403` |
| `/api/affiliate/clients` | GET | Affiliate | Returns list of clients assigned to `session.userId`. | `200`, `401`, `403` |
| `/api/affiliate/payouts` | GET | Affiliate | Authoritative Firestore read (`payouts` document); returns only payout records where `affiliateId == session.userId`. | `200`, `401`, `403`, `503` |
| `/api/affiliate/bulletins` | GET | Affiliate | Authoritative Firestore read (`bulletins` document); returns only bulletins targeted at `session.userId` (broadcast plus that affiliate). | `200`, `401`, `403`, `503` |
| `/api/affiliate/bulletins/:id/acknowledge` | POST | Affiliate | Records the signed-in affiliate's acknowledgement of one visible bulletin; re-validates role and active status inside the transaction. Affiliates cannot modify payout records. | `200`, `400`, `401`, `403`, `404`, `503` |
| `/api/admin/audit-logs` | GET | Admin | Practice compliance and audit log trail. | `200`, `401`, `403` |
| `/api/admin/payouts` | GET | Admin | All partner payouts across the sanctuary. | `200`, `401`, `403` |
| `/api/admin/users` | GET | Admin | Sanitized user records across all roles. | `200`, `401`, `403` |
| `/api/admin/users/:id/status` | PATCH | Admin | Updates user status (active, suspended, deactivated). | `200`, `401`, `403`, `404` |
| `/api/admin/assign` | POST | Admin | Assigns client to an affiliate practitioner. | `200`, `400`, `401`, `403`, `404` |
| `/api/admin/settings` | PUT | Admin | Updates brand metadata, legal disclaimers, and fee schedules. | `200`, `401`, `403` |
| `/api/admin/services` | POST | Admin | Creates consultation service tier. | `201`, `400`, `401`, `403` |
| `/api/admin/services/:id` | PATCH | Admin | Toggles active status or modifies service price. | `200`, `401`, `403`, `404` |

---

## 4. Standard Response Envelope

All API responses strictly conform to the following contract:

### Success Response
```json
{
  "success": true,
  "data": { ... },
  "message": "Optional human-readable confirmation message",
  "timestamp": 1792300000000
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "PERMISSION_DENIED",
    "message": "Access denied: You are not the assigned practitioner for this client."
  },
  "timestamp": 1792300000000
}
```

---

## 5. Database Security Policies (Row-Level Security & Firestore Rules)

When migrating from in-memory prototypes to production database backends, the following policies must be enforced at the database layer:

### PostgreSQL / Cloud SQL Row-Level Security (RLS) Policies

```sql
-- Enable RLS on core tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE practitioner_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE reading_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. Users table: Clients see only their own row; Admins see all; Practitioners see assigned clients
CREATE POLICY client_read_own_profile ON users
  FOR SELECT TO authenticated
  USING (id = current_setting('app.current_user_id')::text OR current_setting('app.current_role') = 'admin');

CREATE POLICY affiliate_read_assigned_clients ON users
  FOR SELECT TO authenticated
  USING (
    current_setting('app.current_role') = 'affiliate'
    AND assigned_affiliate_id = current_setting('app.current_user_id')::text
  );

-- 2. Practitioner Notes: STRICT CLINICAL CONFIDENTIALITY (Clients NEVER have access)
CREATE POLICY practitioner_notes_access ON practitioner_notes
  FOR ALL TO authenticated
  USING (
    current_setting('app.current_role') = 'admin'
    OR (
      current_setting('app.current_role') = 'affiliate'
      AND affiliate_id = current_setting('app.current_user_id')::text
    )
  );

-- 3. Bookings table: Clients see only their bookings; Affiliates see assigned; Admins see all
CREATE POLICY bookings_access ON bookings
  FOR SELECT TO authenticated
  USING (
    current_setting('app.current_role') = 'admin'
    OR client_id = current_setting('app.current_user_id')::text
    OR affiliate_id = current_setting('app.current_user_id')::text
  );

-- 4. Reading Summaries: Clients see only summaries explicitly shared with them
CREATE POLICY reading_summaries_client_access ON reading_summaries
  FOR SELECT TO authenticated
  USING (
    current_setting('app.current_role') = 'admin'
    OR (
      current_setting('app.current_role') = 'affiliate'
      AND affiliate_id = current_setting('app.current_user_id')::text
    )
    OR (
      current_setting('app.current_role') = 'client'
      AND client_id = current_setting('app.current_user_id')::text
      AND is_shared_with_client = true
    )
  );

-- 5. Audit Logs: Strictly Admin access
CREATE POLICY audit_logs_admin_only ON audit_logs
  FOR ALL TO authenticated
  USING (current_setting('app.current_role') = 'admin');
```

### Firestore Security Rules (`firestore.rules`)
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAuthenticated() {
      return request.auth != null;
    }
    function isAdmin() {
      return isAuthenticated() && request.auth.token.role == 'admin';
    }
    function isAffiliate() {
      return isAuthenticated() && request.auth.token.role == 'affiliate';
    }
    function isClient() {
      return isAuthenticated() && request.auth.token.role == 'client';
    }

    // Clients profile access
    match /users/{userId} {
      allow read: if isAdmin() || (isClient() && request.auth.uid == userId) ||
        (isAffiliate() && resource.data.assignedAffiliateId == request.auth.uid);
      allow update: if isAdmin() || (isClient() && request.auth.uid == userId &&
        !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'activeStatus', 'assignedAffiliateId']));
    }

    // Confidential practitioner notes: CLIENTS CAN NEVER READ OR WRITE
    match /practitioner_notes/{noteId} {
      allow read, write: if isAdmin() || (isAffiliate() && resource.data.affiliateId == request.auth.uid);
    }

    // Reading summaries: clients only read shared summaries
    match /reading_summaries/{summaryId} {
      allow read: if isAdmin() || (isAffiliate() && resource.data.affiliateId == request.auth.uid) ||
        (isClient() && resource.data.clientId == request.auth.uid && resource.data.isSharedWithClient == true);
      allow write: if isAdmin() || (isAffiliate() && request.resource.data.affiliateId == request.auth.uid);
    }

    // Audit logs: admin only
    match /audit_logs/{logId} {
      allow read, write: if isAdmin();
    }
  }
}
```
