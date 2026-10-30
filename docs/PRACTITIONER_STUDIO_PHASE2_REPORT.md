# Practitioner Studio Phase 2 implementation report

> Subsequent approved increment: [manual UPI reconciliation and guarded confirmation](./PRACTITIONER_STUDIO_MANUAL_UPI.md) supersedes the initial restrictions on those workflows below. This document retains the initial Phase 2 implementation history.

Date: 2026-10-30. Branch: `feature/practitioner-studio`.

## Outcome and scope

Read both agreed requirements and handoff documents completely. The initial
worktree was clean; `git pull --ff-only origin feature/practitioner-studio`
confirmed it was already current. Implemented the owner's subsequently approved
unpaid consultation-request workflow, persistent admin review/cancellation,
saved WhatsApp templates and notification read receipts. This is a verified local
Phase 2 increment, not staging or production acceptance of the full roadmap.

No merge, push, deployment, production Firebase write/configuration change,
Razorpay enablement, DNS change, cloud provisioning or paid service was performed.
All integration writes used `demo-purvaphalguni` Auth/Firestore emulators. New
backend functionality stays disabled by default behind STUDIO_BACKEND_ENABLED.

## Changes and rationale

### Trusted intake and management

Files: `src/server/bookingRequests.ts`, `bookingValidation.ts`,
`bookingManagement.ts`, `studio.ts`, `app.ts`; `src/types/practice.ts`;
`.env.example`.

- Added explicit POST /api/bookings unpaid_request handling. Verified Firebase
  identity determines client UID/email; an active matching client profile is
  required. Legacy sessions cannot authorize the new persistent workflow.
- New records always start pending_verification/payment pending. Clients cannot
  supply status, amount, currency, identity or payment-verification fields.
- Read persisted catalog availability and active INR tier transactionally. Reject
  missing/inconsistent catalog pricing and preserve four locked medical services.
- Validate consent version, acknowledgments, date/time, optional international
  phone, independent WhatsApp contact consent, intention and birth coordinates.
  Store server UTC timestamps and the explicit GMT preference as Etc/UTC.
- Atomically create booking, audit event and generic admin alert. UID-scoped
  submission keys and normalized input digests prevent retry duplicates; changed
  key reuse returns 409. No prototype-data import or silent fallback occurs.
- Admin action API permits recording a review or cancelling a pending request.
  Actions require expected version, bounded reason and operation ID. Transactions
  prevent lost updates and deduplicate retries/audit/notification creation.
- No new endpoint can verify payment, confirm, reschedule or complete an
  appointment. Payment remains unchanged by cancellation. Confirmation continues
  to require future trusted payment verification and validated scheduling.
- Added version-checked template persistence and per-admin read receipt endpoints.
  New Studio APIs verify revoked tokens and admin membership on each request,
  reject restricted profiles, and return no-store responses with safe errors.

### Existing admin, client view and booking wizard

Files: `src/components/admin/{AdminPortal,StudioManagementPanel}.tsx`,
`src/components/client/ClientPortal.tsx`,
`src/components/public/BookingWizard.tsx`, `src/services/studio/*.ts`.

- Admin overview/bookings and Studio now use authoritative Firestore booking
  reads. The existing searchable/filterable booking table remains available.
  Studio shows reference, client contact, INR amount, submission/request times,
  practitioner preference/assignment, consent and pending/payment status.
- Added loading, empty, permission/network error and cached/synchronizing states.
  Feeds never substitute prototype/sample records after an error.
- Client portal reads only the signed-in client's Firestore records. Removed
  local-only cancellation that falsely suggested an authoritative update;
  clients are directed to the administrator for changes.
- Replaced the wizard's demo timeout/confirmed-record write with authenticated
  unpaid request submission and a server receipt. Payment and appointment
  confirmation are explicitly disclaimed throughout submission/receipt.
- Removed fictional contact/birth defaults and fabricated coordinate-resolution
  claims. Clients supply coordinates explicitly. Email is the signed-in identity;
  practitioner selection is only a preference, not an assignment or slot hold.
- Submission retries retain the same key/payload in component memory. Uncertain
  network outcomes prevent changing details under that key; definitive validation
  rejection permits correction. No private intake or tokens are custom-persisted
  into browser localStorage. Requests time out rather than leaving busy controls
  indefinitely pending.
- Four templates can be edited and saved persistently, with conflict errors and
  explicit reload for other-device edits. Default-versus-saved state is visible.
- WhatsApp requires explicit recorded contact consent, a + country-code number,
  matching request/cancellation state and no unresolved placeholders. Previews use
  React text and encoded wa.me drafts; Send remains a manual WhatsApp action.
  Confirmation/reminder launches stay disabled pending trusted confirmation.
- Notification center displays read/unread state, supports authorized persistent
  toggles, and opens booking details. Referenced records outside the latest feed
  are fetched individually. Opening WhatsApp never claims delivery.
- Public homepage, sixfold animation source, public navigation, pricing controls
  and service-lock configuration were not edited.

### Security rules and architecture

Files: `firestore.rules`, `docs/PRACTITIONER_STUDIO_PHASE2_ENGINEERING.md`.

The starter adminNotifications rule denied collection queries even for admins.
Separated admin-only list access from individual-get ID validation. Browser
notification creation/updates/deletion remain denied. Booking, event and template
browser writes remain denied; templates use the authenticated backend API.
These are prototype rules requiring owner review before deployment.

The engineering note records schemas, runtime assumptions, approved policy,
management matrix, migration strategy, threats, rollout gates and limitations.
Static Cloudflare Pages hosting alone does not execute Express. No staging API
host or routing configuration was assumed to exist or provisioned.

## Commands actually executed and results

| Command | Result |
| --- | --- |
| git status --short / git branch --show-current | Clean initial tree; approved feature branch |
| git pull --ff-only origin feature/practitioner-studio | Already up to date; sandbox git write restriction required approved escalation |
| npm ci | Initial sandbox DNS failure; approved retry installed 371 packages, audit reported 0 vulnerabilities |
| npm run lint | Initial dependency-unavailable attempt could not find tsc; final execution passed |
| npm run build | Initial dependency-unavailable attempt could not find vite; final execution passed |
| npm run test:all | Initial sandbox tooling download failed DNS; approved emulator runs executed |
| npm run test:all, expanded suite before rule correction | Application/API: 109 passed; rules: 65 passed, 1 failed (admin notification collection query) |
| npm run test:all, after rule correction and read-model test | 110 application/API tests passed; 66 rules tests passed; 0 failures/skips; emulator command exit 0 |
| npx tsx --test src/tests/studioMessageTemplates.test.ts src/tests/bookingValidation.test.ts | Sandbox IPC socket initially denied; approved retry passed all 8 tests after final phone-validation tightening |
| npm run lint / npm run build after final interface changes | Both passed |
| git diff --check | Passed |

Build warning: Firebase/browser bundle exceeds Vite's 500 kB chunk warning
threshold. This is a non-blocking size warning, not a compilation failure.
Dependency install reported four lifecycle scripts blocked by the environment;
compilation and all executed tests worked without enabling those scripts.

The npm test script previously omitted the starter Studio tests. It now includes
Studio templates/API and booking validation/action/read-model tests in test:all.

New coverage includes: unauthorized/client/affiliate/forged-admin/legacy-session
access, admin removal, template input bounds and concurrent stale saves,
notification read receipt authorization and replay, client price/status/payment/
identity injection, consent and time validation, locked service enforcement,
concurrent idempotent request creation, one generic alert per event, audit counts,
review/cancellation retries, stale versions and denied confirmation/payment
changes. Rules tests cover cross-client isolation and denied direct payment,
notification, template and audit writes.

Local verification logs were saved under /tmp/practitioner-studio-*.log; they are
not repository artifacts and may not persist across environments.

## Remaining work and acceptance limits

1. **Staging infrastructure:** select/review the real backend runtime, Firebase
   instance/edition, same-origin API routing, credentials and allowed origins.
   Enable the feature flag only in an explicitly approved staging environment.
   Static hosting alone cannot run these endpoints.
2. **Catalog reconciliation:** intake intentionally rejects missing or mismatched
   persisted price/active-tier values. Existing prototype/default catalog values
   are not silently imported or repaired. Review actual staging catalog before
   intake acceptance; no live catalog was inspected or modified here.
3. **Confirmation and scheduling:** no appointment transitions are enabled beyond
   pending cancellation. Add eligibility/consent rechecks, real slot validation,
   atomic slot locks and independent payment evidence where required before any
   confirmation/reschedule/completion workflow. Checkout and Razorpay stay off.
4. **Admin scale and audit UI:** feeds initially limit admin bookings/notifications
   to 100 and label that limit. Add pagination/history, unread totals/filters and
   a persistent booking-event audit viewer. Events are persisted now, but the
   unrelated legacy admin audit tab still uses PracticeStore logs.
5. **Cross-device templates:** saved templates are shared via the backend; another
   device fetches them on opening Studio or pressing Reload. Background live
   template synchronization is not implemented; unsaved edits are not overwritten.
6. **Intake recovery/abuse/retention:** submission keys survive retries in the open
   wizard, not browser reloads. Define safe recovery across restarts, account-level
   abuse controls, retention/deletion and consent withdrawal integration before
   broader release. Other client profile/messages and affiliate assignment modules
   still contain prototype behavior outside this booking increment.
7. **Manual acceptance not performed:** no browser/device end-to-end run, real
   WhatsApp launch, real test phone, deployed staging synchronization, Android
   install, visual regression comparison or push-delivery test was performed.
   Automated pricing/service-lock tests and build passed; unchanged homepage and
   animation source are not a substitute for browser visual acceptance.
8. **Later phases:** separate Studio PWA, device/session UX, Android push, email
   fallback, cost review and production approval remain deferred as agreed.

## Local implementation commits

- `c7aa618ec5b8a040f6686210817572b237b0873c` — trusted persistent unpaid intake,
  secure admin operations, architecture note, rules correction and security tests.
- `4a161ca3038d2fe1136dbcd3cd1e49e96da605b7` — client/admin Firestore read models,
  unpaid request wizard, saved templates and notification interface.

This report is recorded in a subsequent documentation-only commit. All commits
remain local on feature/practitioner-studio.
