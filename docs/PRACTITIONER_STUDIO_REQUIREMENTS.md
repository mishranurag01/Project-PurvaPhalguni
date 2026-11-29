# PurvaPhalguni Practice Management + Studio — Product Requirements & Engineering Specification

**Status:** Design specification, not proof of implementation. **Owner:** Project PurvaPhalguni. **Working branch:** `feature/practitioner-studio` from `VISION`. **Last updated:** 2026-10-30.

Read this document together with [PRACTITIONER_STUDIO_CODEX_HANDOFF.md](./PRACTITIONER_STUDIO_CODEX_HANDOFF.md). This document records the agreed user experience, data flows, constraints, phased delivery and acceptance criteria. Existing code may differ: inspect and reconcile before editing.

## 0. What the user wants, in plain language

The owner wants to manage PurvaPhalguni consultation requests and appointments from the **existing website admin dashboard**, and later from a **separate installable Android-friendly web app called PurvaPhalguni Studio**. Both interfaces must display and edit the **same underlying records** and use the **same Firebase administrator account**. The mobile app should feel like an app (icon, standalone launch, responsive navigation), be installable from Chrome without a Play Store listing, and normally keep the admin signed in across app restarts. This is session persistence, **not an irrevocable lifetime login**.

The owner wants to know when a booking arrives, review it, manage its status, and manually send personalized WhatsApp messages from their **ordinary personal WhatsApp account**. Never automate sending or use unofficial WhatsApp Web bots. Open a prefilled `wa.me` draft and let the owner press Send. Do not present a request as confirmed until eligibility, consent, payment verification (when applicable), and scheduling rules are satisfied.

**Implementation order requested:** existing admin first → persistent backend + messaging and notification inbox → separate Studio PWA → shared authentication/synchronization → Android push/email fallback → comprehensive testing → staging → production only with explicit approval.

## 1. Strict engineering constraints

- Work only on `feature/practitioner-studio` until explicitly instructed otherwise. Inspect branch and clean worktree before edits; do not overwrite user changes.
- No merges into `VISION`, `J.A.R.V.I.S` or `main`; no production deployment, Cloudflare DNS changes, live Firebase writes, Razorpay enablement, or paid cloud services without approval.
- Preserve public homepage appearance, six-service horizontal animation loop, current pricing controls and service locks, admin branding, client booking UX, and existing authorization boundaries. Any required change must be small, explained, and tested.
- Never expose private client data in push bodies, browser logs, URLs except phone and intended template text passed to WhatsApp with user action, or public Firestore documents.
- Keep Firebase Admin credentials server-side. Browser Firebase config is not an admin credential. Enforce access on trusted backend **and** Firestore rules; never trust an admin-only React route as authorization.
- Do not change payment states based on user-submitted flags, frontend success callbacks or unverifiable receipts. Razorpay remains disabled until separately authorized and verified.
- Run and report `npm run lint`, `npm run build`, `npm run test:all` where supported. Never claim passing tests without execution.
- Use feature flags and safe migration strategy; do not erase, overwrite or silently mix prototype PracticeStore data with authoritative Firestore data.

## 2. Current repository facts (inspect again; these can change)

- React + TypeScript + Vite + Tailwind frontend; Express API; Firebase Auth and Firestore; Cloudflare Pages hosting.
- Admin: `src/components/admin/AdminPortal.tsx`; booking wizard: `src/components/public/BookingWizard.tsx`.
- Booking types: `src/types/practice.ts`; context: `src/context/PracticeContext.tsx`; prototype store: `src/services/store.ts`; booking service: `src/services/api/bookingService.ts`; server: `src/server/api.ts`.
- Firebase: `src/services/firebase.ts`, `firestore.rules`; payment client: `src/services/payments/paymentGateway.ts`; payment Worker: `deploy/payments/`.
- Phase 2 starter work on this feature branch: `src/components/admin/StudioManagementPanel.tsx`, `src/services/studio/{bookingRepository,notificationRepository,messageTemplates}.ts`, `src/tests/studioMessageTemplates.test.ts`, and admin notification rules. **These are preliminary and untested**. Review/fix before relying on them.
- BookingSession currently has `pending_verification|confirmed|rescheduled|completed|cancelled`; `paymentStatus` is `paid|pending|refunded`. Firestore booking writes are denied to browser clients. The old server booking endpoint intentionally returns 503 while secure checkout is not implemented. Do not remove that gate casually.
- `VISION` was verified ahead of `J.A.R.V.I.S` when this branch was created. Do not assume it remains so.

## 3. Admin dashboard — expected behavior

Add a **Practice Management / Message Studio** area that matches existing compact admin aesthetics; do not introduce oversized text or unrelated marketing UI.

### 3.1 Booking inbox
- Show new requests, pending review/payment, confirmed, rescheduled, completed, cancelled; include searchable/filterable table and details panel.
- Display booking reference, client name, email, optional phone, selected service, amount in **INR**, submitted time, requested date/time or availability, current booking and payment status, consent evidence, and assigned practitioner if applicable.
- Clearly distinguish **request received**, **payment pending**, **payment verified**, **appointment confirmed**. Never show a payment as verified solely from the UI.
- Admin can review requests and perform **permitted** transitions through authenticated backend endpoints, with validation, audit trail and conflict handling. E.g. a paid booking may be confirmed after slot validation; a request may be cancelled. Define transition matrix in code/tests before implementing.
- Empty, loading, permission-denied, offline and backend-error states must be explicit; do not replace an error with fake sample data.
- Avoid duplicate submissions and duplicate booking records; use idempotency keys and server-generated timestamps. Avoid timezone ambiguity; store UTC timestamps and the intended appointment timezone separately.

### 3.2 Manual WhatsApp Message Studio
- Provide editable templates for: request received; appointment confirmed; appointment reminder; appointment cancelled. Optional future additions: rescheduling, follow-up.
- Placeholders: `{{name}}`, `{{service}}`, `{{reference}}`, `{{date}}`, `{{time}}`. Render safely; leave unknown placeholders visible or flag them. Do not use HTML injection.
- Template edits must eventually persist securely for authorized admins and synchronize across desktop and mobile. Starter implementation only keeps edits in React state: finish persistence and validation.
- Show recipient phone and preview. Require a valid phone and appropriate contact consent. Do not guess country codes. Normalize/validate E.164-style numbers on backend; frontend can present an editable country-code-aware field where needed.
- Button **Open in WhatsApp** constructs a properly encoded `https://wa.me/<digits>?text=<encoded>` URL and opens the draft. The admin manually taps Send. Never report the message as delivered based on opening the link.
- Do not connect to unofficial WhatsApp automation or send from a personal WhatsApp account without manual action.

### 3.3 Admin notification center
- Show chronological alerts for booking request received, booking cancelled/rescheduled, review needed, and trusted payment verified.
- Each alert has event ID, type, booking reference, safe title/summary, creation timestamp, and read/unread status; selecting it opens the relevant booking.
- Read/unread changes require authenticated, authorized updates. Prevent duplicate alerts for retries/webhooks with deterministic event IDs or transactional deduplication.
- Persist notifications in Firestore through a **trusted server**. Firestore client rules allow admin read only; add only narrowly scoped admin write operations for read receipts if needed (or use a trusted endpoint).
- No FCM push required to finish initial admin inbox; push is a later phase.

## 4. Trusted booking persistence and security design

Design before coding. Present migration and data model in a short engineering note for review.

### 4.1 Suggested logical records (names can be adapted to existing schema)
- `bookings/{bookingId}`: authoritative request/appointment with client UID, service ID, validated INR amount/currency, status, payment status, appointment schedule, consent version and timestamp, server timestamps, version number, contact details under strict access control.
- `adminNotifications/{eventId}`: minimal event summary, booking ID, type, createdAt, dedupe key; read receipts stored separately or securely updated.
- `studioTemplates/{templateId}`: editable template body, updatedBy, updatedAt, version.
- `bookingEvents/{eventId}` or per-booking audit subcollection: server-authored state transitions, actor UID, timestamp, reason, previous/new state, source.
- Later `adminDevices/{tokenId}` or UID-scoped equivalent for push token lifecycle; do not implement token storage until push design is approved.

These are conceptual schemas, **not authorization to create live collections**.

### 4.2 Backend behavior
- Inspect existing Express/Firebase Admin deployment architecture before choosing server location. Cloudflare Pages may serve static frontend while Express is not deployed; verify, don't assume.
- Booking request creation: validate Firebase ID token; derive client UID from token, not body; validate service availability and server-authoritative pricing; validate consent and schedule; generate idempotency key; write atomically; return safe response.
- If payments are not enabled, explicitly decide with owner whether **unpaid consultation requests** can be submitted. If yes, record as pending review/payment, never confirmed. If no, retain current 503 and build admin-only management against test fixtures until payment integration is approved.
- Payment verification: preserve disabled Razorpay gate; do not implement fake verification. Later use trusted server-side order/capture/webhook verification, replay protection, reconciliation and audit logs.
- Status transitions: role-based authorization; server-side state machine; protect against races and double booking; audit each transition.
- Security: deny-by-default Firestore rules, admin-only inbox/templates, client access only to their own permitted booking data, no client writes to payment/verification/admin notification records. Tests must cover role escalation and cross-client access.
- Data minimization, retention, consent and DPDP considerations; avoid putting sensitive birth details or consultation intentions in notifications.

## 5. Separate Studio mobile PWA (later, after Phase 2 accepted)

**Proposed** URL: `studio.purvaphalguni.com`. Not yet provisioned. Share Firebase project and authorized backend, not an independent booking database. Use one repository with a clearly separated mobile entry/build configuration or another maintainable arrangement after inspection.

Mobile-first screens:
1. **Home:** compact greeting, count of new requests, today's appointments, pending reviews, recent activity.
2. **Bookings:** filter/search, details, safe permitted actions, sync with admin.
3. **Messages:** same persisted templates, booking selector, editable preview, manual WhatsApp launch.
4. **Notifications:** inbox, unread indicators, tap through to booking.
5. **Settings:** account, session/device info, notification preferences, sign out.

Design: dark cosmic/navy/gold PurvaPhalguni identity, readable typography, accessible contrast, responsive touch targets, subtle animation. Do not blindly copy the white desktop admin design. Provide app icon, manifest, standalone display, HTTPS, service worker with conservative caching, offline fallback and safe update behavior. **Never cache private client details in a publicly accessible cache**. Test Android Chrome installation.

## 6. Authentication and persistent login

- Same Firebase Auth admin identity on desktop and mobile; each device holds its own session.
- Use Firebase Auth local persistence for ordinary reopen/restart behavior; verify admin authorization after token refresh and on every privileged API request.
- Session can end on sign-out, revoked credentials, clearing site data, policy changes or token invalidation; do not promise permanent login.
- Avoid storing ID tokens or passwords in custom localStorage; rely on Firebase SDK session handling. No credentials in URL.
- Optional device lock/biometrics are future enhancements requiring an explicit design; do not imply a web PWA automatically supports biometric login.

## 7. Android push notifications and optional email (later)

- Use FCM web push **only after** verifying support on the user's actual Android browser/device and deployment context; permission must be requested in response to user action.
- Backend records event once, then asynchronously attempts push to registered authorized admin devices. Store and rotate/remove invalid tokens; require authenticated registration and ownership checks.
- Push content must be generic (e.g. "New booking request — open Studio") rather than client name, birth details, medical details or message text. Deep link to authenticated booking details.
- Notification inbox is the source of truth; push is best-effort and may be delayed by Android power/network/browser restrictions. Optional email fallback requires explicit choice of provider, data scope and cost.
- Do not enable billable Firebase Cloud Functions, third-party email services or new cloud resources without cost review and user approval.

## 8. Testing and acceptance criteria

### Automated
- `npm run lint` and `npm run build` pass.
- `npm run test:all` runs against local Firebase emulators; report environment prerequisites and exact failures.
- Unit tests: template interpolation, unknown placeholders, URL encoding/invalid phones, booking status state machine, currency and timezone normalization.
- Security tests: unauthenticated users, ordinary clients, affiliates, admins, cross-user reads, denied payment writes, denied notification creation, admin-only template edits, read receipt authorization.
- Integration tests: create pending request; read in admin; authorized transition; one notification per event; retries do not duplicate; invalid payment flags rejected.
- Regression tests: booking wizard, existing admin tabs, pricing controls, public navigation, service locks and sixfold animation.

### Manual acceptance
- A real **test** request appears on both interfaces when backend is deployed to a safe staging environment.
- Admin can review without accidentally confirming payment.
- WhatsApp opens prefilled message but does not send.
- Templates edited on desktop show on mobile.
- Android install works; login normally persists after restart; sign-out and revoked access behave correctly.
- Push notification reaches the test phone where permitted, and notification inbox still works if push fails.
- No production changes until user approves tested staging release.

## 9. Implementation milestones and required reports

**Milestone A — Stabilize starter code:** inspect diffs; fix lint/build/test failures; document current gaps. Report exact commands/results.

**Milestone B — Persistence architecture:** document schema, trusted backend deployment path, booking request policy, transition matrix, migration strategy, Firestore rules and threat model. **Stop for user approval if accepting unpaid booking requests or changing existing booking/payment semantics.**

**Milestone C — Backend + admin:** implement persistent booking flow, admin management, saved templates, notification inbox, security tests, integration tests. Commit only to feature branch.

**Milestone D — Mobile PWA:** after Phase 2 acceptance, build mobile UI, shared authentication and sync, installability and testing.

**Milestone E — Push + release:** push token management, notifications, fallback, staging test, cost review, explicit production approval.

At each milestone Codex should provide: changed files, why, tests actually run and their results, known limitations, commit SHA(s), next work and any user action required. Never auto-merge or deploy.

## 10. User actions versus agent actions

**Codex:** inspect, design, edit, test, commit to approved feature branch, summarize results. **Owner:** approve business-policy choices (unpaid requests/payment status), review visual behavior, authorize account-level Cloudflare/Firebase settings, install PWA, grant Android notification permission, approve production deployment. Do not request passwords or service-account secrets in chat.

## 11. First Codex instruction (copy/paste)

> Read `docs/PRACTITIONER_STUDIO_REQUIREMENTS.md` and `docs/PRACTITIONER_STUDIO_CODEX_HANDOFF.md` in full. Work only on `feature/practitioner-studio`. Verify the branch and worktree, inspect the existing changes, and run lint/build/test:all. Fix starter code failures first. Then propose a secure persistent booking architecture with explicit pending-vs-confirmed semantics, backend deployment assumptions, and migration plan. Implement safe, approved Phase 2 portions incrementally, with tests and local commits. Do not merge, deploy, enable Razorpay, change production Firebase, create billable services, or alter public website behavior. Stop and ask before any decision that changes booking/payment business rules. Report actual results and commit SHAs.
