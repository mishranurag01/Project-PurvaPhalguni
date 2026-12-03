# Phase 4 — Unified Administration Security Audit and Local Integration

Date: 2026-10-31. Branch: `audit/unified-admin-security`.
Base: `feature/unified-admin`, commit `f4c08d6ee422a0f99ce93226fdd360b53691c1c2`.
The delivered audit commit SHA is recorded in the completion message.

## Scope and execution boundary

Reviewed Firestore rules, every active Studio/administration API route, retired administrative routes, alternative authentication middleware, shared resource validation/publication, booking/payment transactions, account/session guards and both frontend integration paths. Inspected the worktree before editing; it was clean. Unrelated files appearing during the session were preserved and excluded from the audit changes.

All data mutations and sign-ins used disposable **local** Auth/Firestore emulators, project `demo-purvaphalguni`, synthetic `example.test` identities and public fixture passwords. No real administrator credentials were used. No production Firebase access, deployment, DNS/Cloudflare/Razorpay configuration, paid service activation or protected-branch merge occurred.

For browser integration, ran the real website and Studio development applications on `127.0.0.1:4191` and `127.0.0.1:4192`, proxying the same trusted Express backend. Each browser context signed in independently using the **same** synthetic Firebase administrator UID. Both used the same emulator database. Non-loopback browser requests were aborted; browser background networking/proxy use was disabled and DNS resolution excluded external hosts. Browser tooling/binaries and diagnostic artifacts were kept outside the repository.

## Assessment

The audit reproduced four baseline failures before applying fixes: malformed status acceptance, missing transaction-level actor authorization, private metadata in a public response, and reserved-slot ownership corruption during practitioner transfer. Subsequent review also fixed inactive-practitioner access and inconsistent legacy authentication. Request budgets mitigate repeated expensive API calls; they are not a distributed denial-of-service solution.

The following JSON follows the Firebase Security Rules Auditor assessment format. The score is a local, non-exhaustive assessment, not a production security certification.

```json
{
  "score": 4,
  "summary": "Locally regression-verified hardening of authorization, publication and transaction boundaries; operational and device acceptance requirements remain.",
  "findings": [
    {"check":"Authority source / inactive accounts","severity":"major","issue":"Malformed statuses and enabled:false membership could be treated as active.","recommendation":"Implemented shared strict status/membership predicates and corresponding rules; missing legacy status remains compatible."},
    {"check":"Transaction authorization","severity":"major","issue":"Actor membership was checked before, rather than within, privileged mutation transactions.","recommendation":"Implemented transaction-bound administrator/profile reads across all privileged mutation paths."},
    {"check":"Public/private separation","severity":"major","issue":"Public API responses spread administrative metadata, and service writes accepted unknown fields.","recommendation":"Implemented explicit public DTOs and strict service publication fields, including compatibility defaults for legacy display fields."},
    {"check":"Ownership / transaction safety","severity":"major","issue":"Practitioner transfer could change a slot belonging to another booking and did not fully validate legacy schedules.","recommendation":"Implemented slot ownership and schedule validation before any writes."},
    {"check":"Inactive identities / assignment scope","severity":"major","issue":"Inactive practitioners could retain notes/summary access or send messages; a former booking assignee could retain booking access.","recommendation":"Implemented active-practitioner and current-assignment requirements in rules."},
    {"check":"Authentication consistency","severity":"moderate","issue":"Prototype sessions could remain accepted by alternative API paths with the live backend enabled.","recommendation":"Disabled prototype login/registration/session acceptance in live-backend or production mode."},
    {"check":"Resource exhaustion","severity":"moderate","issue":"No administration request budgets; multi-replica and large-query risks remain.","recommendation":"Implemented bounded per-process IP/account budgets; review edge/distributed limits and pagination before deployment."}
  ]
}
```

## Findings and fixes

| ID | Severity | Evidence | Fix / outcome |
|---|---|---|---|
| F01 | Major | Baseline `/session` returned 200 for `activeStatus:false`. Negative cases also cover null, empty, unknown status, numeric values and disabled membership flags. | `accountStatus.ts` is shared by API/auth/session consumers. Only absent legacy status or exact `active` grants active status; membership `enabled`, if present, must be true. Rules use the same policy. Pending/suspended/deactivated and malformed records cannot grant administrator access. |
| F02 | Major | Baseline direct mutation committed after actor deactivation. A new HTTP test revokes membership between token/membership verification and entry into a template transaction. | `assertTransactionAdmin` reads both actor records **inside** each mutation transaction, including templates, receipts, resources, reported audit events, booking actions, UPI reconciliation, confirmation, slot publishing and practitioner transfers. Revocation conflicts with commit or denies the retried transaction. HTTP race now returns 403 without changing the template. |
| F03 | Major | A synthetic `internalMemo` canary placed in private administrative metadata appeared in anonymous public JSON. Unknown outer service fields were accepted for publication. | Explicit shared public field contracts; schema-checked DTO projections for `/api/administration-public`, `/api/settings` and `/api/services`; unknown service fields rejected on writes. Read projections supply only missing display defaults (strike-through flags/button label), preserving prices/locks and stored records. No private metadata is automatically published by spread. |
| F04 | Major | Baseline transfer changed a reserved slot whose `bookingId` and practitioner belonged to someone else. | Validate slot ID/type, existence, booking ownership and source practitioner; validate canonical source/target appointment windows; reject overlapping source or target appointments; validate transfer target input types/status before writing. Invalid transfers roll back entirely. Existing payment verification and appointment times are not editable by transfer. |
| F05 | Major | Rule review found no active-practitioner requirement in notes/summary assignment checks or message-sender validation, and booking access did not require current client assignment. | Active status is required for practitioner client-data access and message creation. Booking reads require current assignment as well as existing consent checks. Regression cases verify suspended practitioners and former assignees are denied. |
| F06 | Moderate | Alternative middleware accepted cached prototype sessions independently of the live Firebase administration gate. | Prototype login, prototype registration and cached legacy session acceptance are disabled when the trusted backend is enabled or in production. Isolated development prototype tests still work. Firebase token verification checks both membership and profile status, including disabled membership. |
| F07 | Moderate, mitigated | Expensive token verification/Firestore reads and mutation attempts had no per-instance request budget. | Bounded fixed-window budgets before authentication by socket IP, after authentication by verified UID/read-write category, and on public projections. 429 includes `Retry-After`; limits do not trust arbitrary `X-Forwarded-For`. No new infrastructure or paid limiter was activated. |
| F08 | Minor | Rule validation omitted `activeStatus`, so a valid status-bearing profile could fail unrelated owner edits. | Admit a correctly typed optional status in the profile schema while retaining owner `diff().hasOnly(...)` restrictions. Owner name editing succeeds; owner role/status changes still fail. |
| F09 | Minor | Booking-action validation coerced an array action to a string, and transfer targets could be coerced from non-string inputs. | Require actual strings/object shapes and string resource identifiers; malformed actions/targets and coerced numeric/boolean IDs fail before domain writes. |

## Firestore rule coverage

| Surface | Intended boundary and checks |
|---|---|
| `admins/{uid}` | Membership is trusted-owner provisioned. No browser, including an administrator, can create/update/delete membership. Own membership reads support revocation listeners. Active administrators may inspect membership metadata. |
| `users/{uid}` | Owner or active administrator reads. Owner creation fixes role to client and cannot assign a practitioner. Owner updates cannot change ID, role, assignment or status. Existing consent timestamp/history validation remains. Active status-bearing profiles remain editable for allowed owner fields. |
| `bookings/{id}` | Active administrator, owner, or active current assignee with consent. **No browser writes**, including administrators. |
| `adminNotifications/{id}` | Active administrator reads; no browser writes. Read receipts go through the verified API and use server-derived UID. |
| Notes / summaries | Ownership, role, current assignment and consent guards retained; active-practitioner requirement added. Clients cannot read private notes or unshared summaries. |
| Messages | Sender identity/role validated. Inactive accounts cannot create role-authored messages. Existing recipient read-receipt restrictions remain. |
| Public contact / catalog | Intentionally public document reads; no browser writes or collection listing. Only the trusted API publishes constrained records. These documents must contain public data only. |
| Administration, audit events, bank credits, payment claims, booking events, templates, slots, schedule locks | Default-deny for browser access except separately documented booking/inbox read models. Tests attempt reads/writes as anonymous, client, practitioner and administrator. Unknown collections and unknown descendants remain denied. |

Inactive administrators cannot obtain administrator access through an owner or practitioner branch. Owner access to their **own** profile/records and eligible historical messages is a separate data-owner entitlement; deactivation does not claim to erase user-owned data. Current consent checks remain separate from administrator membership. Clinical/confirmation consent evidence after withdrawal is still validated by the existing backend.

Checklist review: create/update validation, authority source, ownership, immutable IDs/roles/consent markers, required fields, type/size bounds, public collection access, unknown fields, default-deny descendants and app query compatibility were assessed. Emulator syntax/rule execution was used; no deploy or deploy dry-run contacted production.

## Administrator API inventory

Every active `/api/studio/*` endpoint passes the shared gate: feature flag; Firebase `verifyIdToken(token, true)`; trusted membership/status and profile-status checks; account request budget. Bearer tokens are required; prototype session cookies, claimed body roles and forged user IDs do not grant access. Responses are `no-store`, including denial/throttling responses.

| Endpoint | Authorization / validation / transaction behavior |
|---|---|
| `GET /session` | Verified token, active membership/profile, matching UID session probe. |
| `GET /administration` | Same gate; bounded roster/resources/audit view; no credential digests in user DTOs. |
| `PUT /administration/:key` | Resource allowlist, bounded shared validation, content-hash conflict detection, transaction-bound actor, immutable roles/consent evidence and server-authored audit. Generic booking/bank/payment-claim writes rejected. |
| `POST /administration/affiliates/:id/remove` | Strict source/target/reason, transaction-bound actor, active target, bounded transfer, slot ownership and overlap checks. Payment proof/times retained. |
| `POST /administration/events` | Allowlisted reported actions and bounded details; server actor/time. Events are explicitly administrator-reported rather than verified payment evidence. |
| `GET /templates` | Known template IDs, saved record validation, bounded template set. |
| `PUT /templates/:id` | Known ID, body/version/field validation, optimistic version check and transaction-bound actor. |
| `PATCH /notifications/:id/read` | Strict ID and read boolean; server UID only; atomic array update with current actor authorization. |
| `POST /bookings/:id/actions` | Allowlisted string action, reason, version and operation ID. Only pending review/cancellation; no payment-field edits. Atomic actor, booking/event/idempotency checks. |
| `GET /bookings/:id/payment-review` | Same administrator gate and ID validation. Current claim plus existing evidence audit view; query growth remains a pagination concern. |
| `GET /slots` | Same administrator gate; bounded availability query and future/unreserved filtering. |
| `POST /slots` | Supported service, active practitioner, canonical future window and operation ID. Transaction-bound actor and idempotency. |
| `POST /bookings/:id/manual-upi` | Strict claim/reconcile inputs, exact INR parsing, server bank-credit lookup, receiving account, amount/date/status/allocation checks. Atomic actor, evidence, claim, booking, notification and audit updates. |
| `POST /bookings/:id/confirm` | Transaction-bound actor; saved service duration; current enabled service, active client/practitioner, current consent; independently reconciled bank credit or legitimate server-recorded zero-price eligibility; slot/overlap/lock checks and operation idempotency. |
| `/api/admin/*` | Retired with 410 in production/live-backend mode; cannot supply a second live administrative authority. Frozen prototype implementation remains for isolated development tests. |
| Other role-aware legacy API paths | Alternative Firebase middleware now applies strict status/membership and rejects cached legacy sessions in live mode. Their non-administration domain models were not redesigned in this phase. |
| Public projection/compatibility GETs | Anonymous by design, explicit public DTOs, `no-store`, IP budget. Never a source of private user/payment data. |

Manual payout ledger entries remain administrator bookkeeping, not bank-verified booking payment proof and not an executed payment rail. No new method of marking a booking paid was added. The administrator APIs and both frontends cannot write bank transactions, payment claims or booking verification directly through generic resources or browser SDK writes. Existing manual-bank and disabled-Razorpay regression suites remain in the complete suite.

## Request-budget policy and remaining operational risks

Per instance, each 60-second window permits 600 Studio requests per socket IP, 240 authenticated reads per UID, 120 mutations per UID, and 600 public projection requests per socket IP. The map is bounded to 5,000 identities/categories; expired entries are reclaimed and saturation refuses new entries. Factory-injected small policies are used only to test throttling. No request parameter can select a policy or bypass authentication.

Remaining risks / limits:

- These budgets are **per process**, reset on restart and are not coordinated across replicas. Auth/Firestore SDK traffic is outside this Express limiter. Deployment needs a reviewed edge/distributed policy, observability and capacity limits; none were provisioned.
- Express retains a 1 MiB body bound, but parsing occurs before route budgets. Network floods and parser CPU require hosting-layer limits/timeouts. CORS is not authentication. Proxy trust remains disabled; a future reverse-proxy deployment must review real client-IP handling instead of trusting arbitrary forwarded headers.
- The payment-review event query remains unpaginated to preserve existing full-history behavior. Large histories and whole-resource polling need reviewed pagination/cost controls. Existing latest-100 booking/inbox, 1,000-user roster and transaction batch bounds remain.
- Every mutation rechecks Firestore membership in its transaction. Firebase Auth token validity/revocation is checked at request entry; that separate service cannot be atomically joined to a Firestore transaction. Already-authorized in-flight reads can finish. Browser guards discard/unmount private views on revocation and reject stale authorization completions.
- Emulator Auth accepts emulator-format unsigned tokens. Local expiry/audience/disabled-user tests do not certify production signing-key/JWKS/credential/IAM configuration. Hosting must keep emulator configuration separate from real Firebase. No production authentication test was attempted.
- Explicit DTOs protect private administrative records. The catalog/contact Firestore documents are themselves intentionally public whole documents; trusted owners must never put secrets there. Invalid/unknown legacy metadata may need owner-reviewed cleanup before editing; no production data was inspected or migrated.
- Existing quote checks fail closed if saved prices and selected tiers disagree. This phase did not normalize prices, unlock services or change the current configuration. Owner-approved staging must confirm its existing quote configuration.
- Existing confirmed-appointment cancellation/rescheduling limitations remain. Transfers with incomplete/corrupt legacy reservations are now refused for review rather than partially repaired.
- Public review/content approval remains an operator responsibility. This audit is not a medical-claim classifier or a complete application penetration test.

## Local integration and automated verification

Final complete emulator run: **262 passed, 0 failed, 0 skipped**.

| Check | Result |
|---|---|
| `npm run lint` (`tsc --noEmit`) | Passed |
| Website production build | Passed |
| Studio production build | Passed |
| Existing application suites | 170 passed |
| Security API/unit regressions | 16 passed |
| Firestore rules suite | 76 passed |

Both builds emit the existing large-chunk advisory (>500 kB); no build errors. The complete suite ran under isolated loopback Auth/Firestore emulators using the pinned Firebase CLI and `npm test && npm run test:rules`.

The browser runner is `scripts/testUnifiedAdminBrowser.ts` (`npm run test:admin:browser`). It checks the actual shared gate/components and live Firestore listeners/refresh paths, not static HTML or mocked successful authorization. Separate Vite caches prevent the two development servers from sharing dependency optimizer state. Only its synthetic fixtures are seeded.

Recorded successful headless run: **12 scenarios passed**, no unexpected browser JavaScript errors:

1. Both actual frontends sign in independently with the same synthetic Firebase administrator UID.
2. A stale Studio price draft receives 409 and cannot overwrite a website save.
3. Website prices and strike-through flags appear in Studio after reload; the stale draft itself is preserved/rejected rather than silently replaced.
4. A clean, already-open Studio price editor receives website price updates automatically.
5. Studio price, service-lock and button changes appear automatically in the already-open website editor.
6. Saved templates appear automatically in both directions.
7. A stale website template draft is rejected after a Studio save; explicit reload restores the newer record.
8. Website pending-booking cancellation streams into Studio while payment status remains pending.
9. The same administrator's notification read receipt appears in the other origin.
10. Offline Studio removes private UI and reauthorizes after reconnection.
11. A simulated expired-token HTTP 401 removes the website private UI; the independently signed-in Studio session is retained. Actual expired/audience-mismatched tokens are separately rejected by API tests.
12. Administrator deactivation removes protected workspaces in both running origins.

An expanded browser attempt run concurrently with the suite stopped after the website unexpectedly returned to sign-in; the isolated final run passed all 12 checks with exit code 0. The concurrent sign-out was not established as a product defect; concurrent independent emulator instances are not part of the accepted browser setup. An npm-based rerun stalled before execution; the installed CLI completed the final run. Initial harness failures involved Chromium loopback DNS/proxy exclusions, shared Vite optimizer caches, implicit textarea labels and response-wait sequencing. They were corrected in the runner; failed attempts were not reported as successful app acceptance. The full suite also caught a strict-projection compatibility issue with legacy display-only fields; read defaults now preserve monetary/lock fields while new writes remain strict.

## Reproduction and manual acceptance

Standard checks: `npm run lint`, `npm run build`, `npm run build:studio`, `npm run test:all`. The `test` script now includes `npm run test:security` after the existing application suites, avoiding concurrent mutation of shared emulator fixtures. Default emulator ports were already occupied, so temporary configs selected 9198/8188 for suites and 9298/8288 for browser testing. Existing processes were not stopped.

To run browser integration, install/provide Playwright (or `playwright-core` plus its Chromium binary) outside production, point `PLAYWRIGHT_MODULE_PATH`/`PLAYWRIGHT_BROWSERS_PATH` to it if necessary, and execute the browser script under Auth/Firestore `emulators:exec --project demo-purvaphalguni`. The script requires both loopback emulators, rejects service-account credential environment variables, supports alternate loopback ports, binds frontends only to loopback, and uses a synthetic fixture account. `AUDIT_WEB_PORT`, `AUDIT_STUDIO_PORT` and `AUDIT_BROWSER_RESULT` can select local ports/result output. A missing browser/tooling is a failed/unavailable check, not a fabricated pass.

**Still pending:** physical Android Chrome installation, icon/maskable appearance, standalone launch, installed service-worker offline navigation/cache/update lifecycle, background/foreground behavior on devices; broad visual, keyboard/screen-reader and full public signup/booking browser acceptance; owner-approved staging TLS/proxy/credential/IAM/distributed-limit and production signed-token configuration review. The successful browser run used development frontends, so it does not certify an installed PWA or deployed bundles. No real WhatsApp message, payout or Razorpay payment was sent.

No frontend, backend or rules deployment is implied by this audit or a successful build. Each frontend still requires its own coordinated release with the shared backend/rules. This branch is not merged into `VISION`, `J.A.R.V.I.S`, or `main`.

I've set up prototype Security Rules to keep the data in Firestore safe. They are designed to be secure for active membership, strict ownership/assignment and default-deny private resources. However, you should review and verify them before broadly sharing your app. If you'd like, I can help you harden these rules.
