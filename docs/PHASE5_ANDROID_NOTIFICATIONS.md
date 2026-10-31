# Phase 5 — Android Notifications & Communication

Phase 5 remains **in progress**. This extends the permanent eight-phase roadmap; it does not replace or renumber it. Baseline: `feature/coordinated-sync-architecture`, `299bdd06604724c6176cd45f7c9efade6bc4e228`, refreshed from origin on 2026-10-31. Original worktree was clean. Dedicated branch: `feature/phase5-android-notifications`. No production writes, deployment, provider calls, push or emails were performed.

## Audit

Existing shared `adminNotifications` inbox is written transactionally by trusted booking intake, cancellation, appointment confirmation and bank-evidence reconciliation. Server read/unread API uses array union/removal and active-admin checks; Firestore listeners synchronize both Admin and Studio. Studio already has mobile Inbox navigation, offline public-only cache, release metadata and a waiting-worker update lifecycle. These remain in place.

Messaging is a session-memory prototype (`messageService.ts`), not a trusted persisted backend conversation service. Razorpay is explicitly disabled; signature helpers alone do not prove capture. Pending-request cancellation is supported, while a trusted rescheduling workflow and verified online payment-failure ingestion do not exist. No server SMTP/email delivery provider was found. Existing WhatsApp templates require a human action; they are not background delivery.

## Implemented

- FCM token acquisition using the **existing** module service worker, with an explicit enable action, permission denied handling and rollback on registration failure. No startup permission prompt. FCM was selected over a second Web Push/VAPID server stack because Firebase client/Admin SDKs are already installed. Public VAPID key is configuration, not a secret.
- Shared Admin/Studio controls: device enable/disable and server-backed per-admin email consent. Website does not register Studio's service worker and directs users to installed Studio for push enablement. Device preferences are token-specific enabled/disabled records, not category filters.
- Admin-gated, rate-limited registration; strict input shape; UID comes from verified identity. Token hash identifies a device; reassignment to another UID is rejected. Maximum 20 devices per admin. Token, delivery ledger, budgets and preferences remain under existing default-deny Firestore rules. No second database.
- Data-only generic background alert, event tag, foreground suppression in favor of existing realtime inbox, fixed same-origin Inbox navigation. No client names, text, payment values or booking details on lock screen. Inbox click retains existing authorized booking navigation; push deliberately opens Inbox.
- One-shot trusted worker (`scripts/deliverNotifications.ts`) reads server-authored inbox events. No privileged HTTP send API. Per-event/per-admin transaction claim prevents repeated dispatch. Rechecks membership, account status and device removal before send. Removes expired/invalid tokens and registrations older than 30 days; deletes revoked-admin devices when processing an event for that admin.
- New payment-review action alert is transactionally created when an administrator records manual payment evidence. Payment success continues to originate from bank reconciliation, never checkout assertions.
- Email adapter boundary accepts only UID and a deterministic idempotency key. Provider must resolve an independently verified admin address, send generic content, and enforce that key. Opt-in fallback only when no push was accepted; bounded to ten email attempts per admin per UTC day. No actual provider adapter is wired into the worker.
- Both Studio's access gate and compatibility auth-service sign-out attempt server removal and local FCM deletion, including when backend removal fails. Revocation is enforced again at delivery.

## Delivery semantics and limits

Inbox remains authoritative. FCM acceptance does not prove handset display, so accepted push does not trigger automatic email. Push may be delayed or suppressed by browser permission, offline state, Android power management, browser force-stop, or OS settings.

This worker currently uses **at-most-once dispatch**, not guaranteed delivery: claim is persisted before external calls. A crash, transient provider error or uncertain timeout can leave a claimed event unsent. Do not delete a claim and blindly retry; reconcile provider state first. It is not ready for production reliability claims. Ledger cleanup/retention and operational alerting still need deployment design. There is a small unavoidable race between authorization check and an external send; payloads stay generic.

The one-shot scans at most 100 events from the last hour and 100 administrators. No scheduler, trigger or paid resource is created. It needs pagination/backlog monitoring and a reliable scheduled runtime before production. Events older than one hour remain inbox-only. Token refresh/heartbeat is currently performed by explicit re-enablement; devices need re-enabling within 30 days. Revoked users without a recent event need a periodic cleanup job. Queued push already accepted by FCM may outlive sign-out; no private payload is exposed.

Reschedule, new-client-message and verified online payment-failure notifications are **not implemented end to end**. Notification type definitions reserve those kinds, but do not fabricate source events. Implement authoritative workflows with transactional event IDs and bind them to this shared inbox before declaring Phase 5 code complete.

## Manual configuration and release gates

1. Review FCM availability and cost for the existing project; enable required FCM HTTP v1 / Registration APIs only with approval. Configure Web Push certificate in Firebase Console and supply its public key as `VITE_STUDIO_VAPID_KEY` at Studio build time. Keep private credentials server-only.
2. Use approved release Firebase configuration for the same shared project, HTTPS Studio origin, authorized Auth domains, API origin allowlist and an IAM runtime identity authorized for FCM and required Firestore access. Preserve current release metadata and separate emulator builds. Never put service-account JSON in frontend environment variables.
3. Approve a trusted worker runtime/schedule. `NOTIFICATION_DELIVERY_ENABLED=true` is an explicit live-send gate; **do not execute it in tests**. The script rejects emulator configuration. Add bounded pagination, retries/reconciliation monitoring, retention and periodic token cleanup before release.
4. Email: select an approved provider and cost model; verify sender domain (SPF/DKIM/DMARC), provision server-only credentials, define a sender and verified administrator recipient source, implement provider idempotency, bounce/suppression handling and generic templates. Supply the adapter to the worker only after staging review. Saving email consent currently causes no emails.
5. Complete trusted messaging, rescheduling and online payment-event ingestion; no fabricated payment failure may change state or produce a privileged notification.
6. On an actual Android Chrome-installed PWA, verify explicit grant/deny, background and closed-app delivery, foreground inbox, safe click routing through sign-in, offline sign-out/revocation, token renewal, two admins on one device, permission changes and waiting-worker updates. No physical-device/production delivery verification has occurred.

## Local validation

See final delivery report for exact latest results. Automated providers are mocked, emulator identities are synthetic, and browser checks use loopback only. Existing PWA browser acceptance covers public caching, offline recovery and waiting-worker activation. New tests cover permission grant/denial, registration rollback, sign-out cleanup, generic background handling, click allowlisting, durable duplicate prevention, expired-token removal, revocation, fallback and default-deny token/preferences rules. Existing read-receipt tests verify shared unread-state mutations. Full two-client browser acceptance is a separate check, and real-device delivery remains pending.

## Files changed

| Area | Files |
| --- | --- |
| Backend | `src/server/notificationDevices.ts`, `notificationDelivery.ts`, `studio.ts`, `manualReconciliation.ts` |
| Worker | `scripts/deliverNotifications.ts` |
| Shared frontend | `src/services/studio/pushNotifications.ts`, `notificationRepository.ts`, `src/shared/notificationPermission.ts`, `src/services/firebase.ts` (emulator-browser transport only) |
| Shared UI/session | `src/components/admin/NotificationControls.tsx`, `StudioManagementPanel.tsx`, `AdminAccessGate.tsx`, `src/services/api/authService.ts` |
| PWA | `studio/public/sw.js` |
| Tests | `src/tests/notificationDelivery.test.ts`, `studioApi.test.ts`, `firestoreRules.test.ts`, `scripts/testUnifiedAdminBrowser.ts`, `package.json` |
| Report | `docs/PHASE5_ANDROID_NOTIFICATIONS.md` |

FCM compatibility reference: [Firebase Web receive-message documentation](https://firebase.google.com/docs/cloud-messaging/web/receive-messages) and [Web setup prerequisites](https://firebase.google.com/docs/cloud-messaging/web/get-started). The SDK supports passing an existing service-worker registration to token acquisition; actual Android delivery has yet to be validated.

### Verified local results (2026-10-31)

- TypeScript lint: passed.
- Website and Studio builds: passed; Vite reports large-chunk advisories. No build failure.
- Isolated Auth/Firestore emulator run: **183 application tests + 16 security tests + 77 rules tests passed**, zero failures/skips. The new manual-payment review event required updating the prior event-count assertion to check exact event kinds; the fresh full rerun passed.
- Built Studio Chromium PWA acceptance: **5/5 passed**, including public-only caching, offline recovery and safe waiting-worker activation.
- New tests never call FCM, email or payment providers. Real Android and production delivery: pending.
- Tooling retries: sandbox Git/build restrictions required approved execution outside sandbox. Cached tools/browser binaries were used; occupied emulator ports were avoided with isolated loopback ports. An initial reconciliation assertion failed because of the added review event; the final full suite passed after correcting the assertion.

### Security assessment

No production access or security-rule relaxation was introduced. All new collections inherit default-deny rules. APIs remain behind revoked-token verification, active administrator membership, account status checks and request budgets; mutations repeat authorization in the transaction. Payloads are generic and privileged delivery is unavailable from browsers. Remaining release risks are the at-most-once uncertainty window, bounded worker scans, token renewal/retention, incomplete upstream event sources, provider setup and real-device behavior listed above. These prevent marking Phase 5 complete.

Production metadata discovery was read-only and could not verify the deployed database edition: the local Firebase CLI credentials have expired (`firebase login --reauth` required by the project owner before live metadata checks). No login, database creation or production configuration change was attempted. Validate edition/SDK compatibility and existing single-field index policy before release. The new queries use one field at a time (`uid` equality or `createdAt` range).

The final two-client browser acceptance passed **18/18 checks**, including shared notification receipts, bidirectional administration/template synchronization, all 14 shared sections at six viewport widths, mobile navigation, pending-save protection, offline locking, sign-out and administrator deactivation. Earlier attempts timed out during initial API/Firestore connections. The harness now prebundles `firebase/messaging`, and browser-only loopback emulator Firestore uses long polling; production and Node clients retain SDK transport defaults. The fresh browser run passed with these adjustments. Initial browser failures are not counted as passes.

Final status: **implemented foundation verified locally; Phase 5 implementation remains partial**. Rescheduling, persisted client-message ingestion, verified online payment-failure events, production-grade worker recovery/pagination and actual email-provider wiring remain unfinished. Physical Android and production delivery have not been verified. This work must not be treated as a production release or as Phase 5 completion.
