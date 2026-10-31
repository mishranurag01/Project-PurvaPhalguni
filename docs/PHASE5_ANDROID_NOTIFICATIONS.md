# Phase 5 — Android Notifications & Communication

This is the completion report for the existing permanent roadmap's **Phase 5**, not a new roadmap. Administrator notification implementation is the scope. Client email, SMS, WhatsApp, reminders and client push are explicitly deferred to [Issue #30](https://github.com/mishranurag01/Project-PurvaPhalguni/issues/30), whose scope was verified through GitHub. Administrator email is optional, preserved as an integration interface and consent preference, and **all actual email delivery remains disabled**. No provider is required to complete this phase. Phase 6 is not started.

Branch: `feature/phase5-android-notifications`. Continuation base: `4a6ddd9909f0b70fcd588379c7cac0e326ed82fb`, originally based on synchronization commit `299bdd06604724c6176cd45f7c9efade6bc4e228`. The worktree was clean at continuation. The final exact commit is recorded in the companion completion record and final response; no push, merge or deployment is authorized or performed.

## 1. Implemented features and trusted sources

The existing shared Admin/Studio notification inbox and read receipts are preserved. Device controls, protected registration, FCM data-only push and generic Inbox navigation remain shared across both shells. New work completes durable dispatch, page-by-page event fan-out, per-device jobs, worker recovery, bounded retries, persisted duplicate suppression, stable-device token renewal, maintenance for deleted/revoked administrators, failure diagnostics, per-attempt audit records, rate limiting and an operator-only dead-letter recovery tool.

| Administrator event | Trusted source and result |
| --- | --- |
| New booking request | `bookingRequests.ts`: notification created in the intake transaction; supported |
| Cancellation | `bookingManagement.ts`: supported pending-request cancellation transaction; supported for this existing operation |
| Confirmation | `bookingConfirmation.ts`: authoritative scheduling/payment-or-free-service validation; supported |
| Payment evidence review | `manualReconciliation.ts`: administrator records evidence; review alert does not assert that payment succeeded |
| Verified reconciliation | `manualReconciliation.ts`: independently imported bank evidence is matched before success event; supported |
| Rescheduling | No enabled trusted persisted rescheduling operation exists; no notification is fabricated |
| New client message | `messageService.ts` is an in-memory prototype; no trusted persisted ingestion exists; no notification is fabricated |
| Razorpay failure | Signature helpers exist, but no enabled authenticated webhook receiver/capture pipeline exists; no failure is fabricated |

The last three conditions satisfy this phase's conditional scope: they are not reasons to invent business operations. Existing WhatsApp templates still require deliberate human action; no automated client communications are added.

## 2. Delivery architecture

`adminNotifications` in the existing default database remains the authoritative source. Trusted source transactions already give events deterministic IDs; browsers cannot create or mutate events. The worker scans source IDs with a persisted, wrapping cursor. Wrapping catches late or out-of-order IDs behind the previous cursor. A fixed owner-selected cutover timestamp prevents replaying historical inbox entries. Per-event processing markers persist the administrator cursor, so restarts resume fan-out instead of truncating at 100 events/admins. Admin pages and source pages are bounded and resumable.

Each eligible device receives a deterministic job ID from `(eventId, administratorUid, deviceRecordId)`. Job creation and membership checks happen in a Firestore transaction. Existing legacy one-time claims are never blindly replayed. New devices are not backfilled with events predating their registration. Unsupported/old historical events remain in the inbox.

Due jobs are queried in bounded pages using the single `nextAttemptAt` field. Terminal jobs remove this field and leave the due queue. Multiple processes can safely compete for work: a five-minute transactional lease and random fencing ID prevent simultaneous ordinary sends and prevent late workers from overwriting newer results. A crashed worker's lease automatically becomes due again. Successful devices are not retried just because another device fails. The CLI runs continuously on an existing trusted host or once under an existing scheduler; no Cloud Function, Cloud Scheduler or other infrastructure is provisioned.

The worker supports the project's current Firebase Admin SDK. Its FCM transport uses a 15-second request timeout and SDK retries, within the five-minute lease. Upgrading the Admin SDK must preserve this timeout/lease relationship.

## 3. Devices, preferences and token renewal

- An explicit Enable action alone calls `Notification.requestPermission()`. Startup, focus, reconnect and renewal never prompt.
- A random stable device ID is saved with the signed-in UID as a local opt-in marker. Raw registration tokens are not placed in localStorage, URLs, diagnostic responses or logs. The Firebase SDK manages its own origin-scoped token cache.
- The API derives UID from verified Firebase identity, checks active membership inside the write transaction, and limits an administrator to 20 devices. Token ownership records prevent attaching a different administrator's registered token. The client cannot choose a UID or send a privileged push.
- Renewal checks the persisted opt-in and server status on authorized app startup, focus, visibility/reconnect and a 15-minute visible-app interval. It obtains the current SDK token and atomically replaces the stable device record, retaining its registration time. Rotated tokens do not accumulate new device slots.
- Disable creates a durable server tombstone. Automatic renewal carries a distinct server flag and cannot clear that tombstone, including when disable races a renewal transaction. Invalid/expired registrations can be renewed after a backend cleanup because absence is distinguished from deliberate disable. An explicit new Enable clears the disable tombstone.
- Sign-out immediately tells the worker to suppress alerts, closes displayed Studio notifications, serializes cleanup behind pending registration, unregisters server state where reachable, attempts local FCM deletion even on backend failure and removes opt-in. Server authorization and per-send membership checks remain authoritative. Offline cleanup may leave a stale backend record temporarily, but local suppression remains set and the worker removes invalid/stale records.
- A previous-version installation without the stable opt-in marker needs one explicit Enable after upgrade to adopt automatic renewal. Legacy registration removal remains supported. Clearing site storage likewise requires explicit enablement again.
- Maintenance pages remove devices older than 30 days and those whose administrator membership was deleted/deactivated or whose account was restricted, even if no new event exists. Orphan token-owner mappings are also paginated and removed. Invalid-token responses delete only the exact token sent; a concurrent replacement survives.

## 4. Retry, duplicate and failure behavior

States include `pending`, `sending`, `retry_wait`, `rate_limited`, `provider_accepted`, `dead_letter`, `invalid_token`, `expired_token`, `expired_event`, and cancelled states for revoked membership, removed devices/events or an event already read by that administrator.

Retries use exponential backoff starting at one minute, jitter, and any exposed provider Retry-After value. Permanent credential/payload errors become dead letters; unknown transport outcomes are retried conservatively. Eight automatic attempts and a seven-day event lifetime bound recovery; expired alerts remain available in the shared inbox. FCM may retain an accepted data message for up to 24 hours (`TTL: 86400`); this does not prove display or trigger an automatic resend after acceptance. A transactional budget allows up to 60 send attempts per administrator per minute across devices/workers; exceeding the budget defers the job without consuming an attempt. Existing API request limits remain intact.

Every attempt has a bounded, sanitized audit record with its attempt/recovery generation, state, timestamps, safe error code and optional FCM message ID. No token, client text, private payment details or raw exception is logged. Operator requeues preserve earlier audit generations. Read-only diagnostics return up to 100 records for the current administrator only. Complete operator diagnostics are the server-only queue, event markers, cursors and audit collections.

`npm run notifications:retry -- JOB_ID` is a trusted operator tool, not an API. It requires an explicit recovery flag and operator label, checks active membership/device and event expiry, and requeues only an unexpired dead letter. Accepted, cancelled and expired jobs cannot be reset through this tool. Record diagnosis and authorization before using it. It never sends a message itself.

FCM offers no end-to-end exactly-once display contract. Recovery after an ambiguous timeout or crash may submit the same event again. The service worker reserves event IDs transactionally in IndexedDB, retains them for 30 days, uses the same notification tag and `renotify:false`, and suppresses repeated display requests across worker restarts. Failed `showNotification` calls release the reservation. A crash between reserving and displaying can suppress an alert that was not displayed; the inbox is the recovery surface. Clearing browser storage can remove duplicate history. These browser/OS boundaries are explicit limitations, not claims of guaranteed display.

**`provider_accepted` means FCM accepted the request, never that a device displayed or a human read it.** Every job/diagnostic retains `displayStatus: unconfirmed` or `displayConfirmed: false`. No synthetic display acknowledgement is fabricated. Read state is updated by the authenticated shared inbox API and synchronizes independently.

## 5. Firebase configuration readiness and external prerequisites

Local inspection confirms existing project ID `purvaphalguni092`, Auth domain `purvaphalguni092.firebaseapp.com`, Web app ID `1:543885009758:web:5574bebd24f33d2df4e5cf`, and the existing `(default)` database. No separate Studio notification database is created. Local Studio builds deliberately select `demo-purvaphalguni` and loopback emulators. Release builds require explicit public Studio config matching the website project. The established service worker is `/sw.js`, root-scoped, module-based and registered with `updateViaCache: none`.

The owner's production Console/IAM/domain settings and physical device are external prerequisites; local code cannot prove them. Previous CLI metadata discovery found expired credentials, so the deployed database edition and effective IAM grants remain unverified. The owner must refresh authorized access and verify the existing instance/edition; do not create another database. New queries use a single equality/range/order field plus document-ID cursors, with default indexing expected for the existing native SDK architecture. Check existing index exemptions before enabling the worker.

Use `docs/notifications.env.example` as a blank configuration checklist, not as working credentials:

1. In the existing Firebase project's Cloud Messaging settings, confirm FCM HTTP v1 and the FCM Registration API are enabled. Review the currently installed SDK's supported Web registration API; this code uses its supported `getToken`/`deleteToken` interface. No SDK/provider upgrade is required for local completion.
2. Obtain the **public** Web Push VAPID key from the project's Web Push certificate settings. Set `VITE_STUDIO_VAPID_KEY` in the **Studio build environment** and rebuild. Never expose a service-account key, OAuth credential or private VAPID key. Permission controls explain when the public key/support is missing.
3. Supply `STUDIO_FIREBASE_CONFIG_JSON` with only `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, and optional `measurementId`. The repository config additionally has `firestoreDatabaseId`; copying the entire object is intentionally rejected by the strict public-config guard. Preserve the guard and explicitly select the listed public fields. `messagingSenderId` must belong to the same project.
4. Use the approved HTTPS Studio origin (currently `https://studio.purvaphalguni.com` in the local origin policy), valid TLS, authorized Firebase Authentication domain, and approved backend routing/CORS (`STUDIO_ALLOWED_ORIGINS` for additional Studio hosts and backend `ALLOWED_ORIGINS` where applicable). Serve `/sw.js`, `/push-policy.js`, manifest, icons and generated assets on the Studio origin. Do not serve an emulator build publicly. Website Admin continues without registering Studio's worker.
5. Run the API with `STUDIO_BACKEND_ENABLED=true` on a trusted existing host. The worker requires explicit `FIREBASE_PROJECT_ID=purvaphalguni092` and server-only Application Default Credentials/workload identity, `GOOGLE_APPLICATION_CREDENTIALS`, or the existing secret `FIREBASE_SERVICE_ACCOUNT_JSON`. Firebase CLI login alone is not a substitute for deployed Admin SDK identity. Credentials/project must match.
6. Grant the runtime only needed access: FCM HTTP v1 `cloudmessaging.messages.create` (for example the Firebase Cloud Messaging **API** Admin role), appropriate Firestore native data read/write permissions, and the existing API's Firebase Auth revoked-token/user checks. Browser Firestore rules never grant access to device, outbox, audit, cursor, token-owner, budget or tombstone records. Firebase Admin SDK access bypasses browser rules and is controlled by IAM.
7. Choose a fixed ISO UTC activation time including milliseconds in `NOTIFICATION_DELIVERY_START_AT`; persist it across restarts. Do not continually set it to now. Keep `NOTIFICATION_DELIVERY_ENABLED=false` until an approved existing runtime and targeted device acceptance are ready. Start using `npm run notifications:worker`, or `npm run notifications:worker -- --once` under an already available scheduler. Supervise/restart the process and monitor worker-error logs, cursor age, due backlog, retries and dead letters. No new paid runtime or scheduler is required by this implementation; an owner-controlled existing machine may run it.
8. No email provider, sender domain, client communications provider, payment request or paid notification provider is needed. FCM itself is listed as no-cost, but existing Firestore/hosting/runtime usage still follows project quotas and billing. No new infrastructure, keys, resources or billing changes were created. Operational retention of audit/budget/tombstone history should follow the owner's policy; it is not silently deleted in this phase.

References: [FCM pricing](https://firebase.google.com/pricing), [Web setup](https://firebase.google.com/docs/cloud-messaging/web/get-started), [existing service worker support](https://firebase.google.com/docs/cloud-messaging/web/receive-messages), [token management](https://firebase.google.com/docs/cloud-messaging/manage-tokens), [error handling](https://firebase.google.com/docs/cloud-messaging/error-codes), [FCM IAM](https://docs.cloud.google.com/iam/docs/roles-permissions/firebasecloudmessaging). These establish supported configuration; they do not attest to the owner's live project state.

## 6. Security verification

All existing default-deny rules remain unchanged. Protected APIs verify Firebase tokens including revocation, active administrator membership and account status; mutations recheck authority transactionally. Queue jobs are created from server-written events, never from privileged browser send requests. Per-send checks stop restricted admins, removed/disabled devices and already-read events. Minimal data payload contains only an event ID. Notification titles/bodies are generic; click URLs are fixed to same-origin `/#/notifications`, where the existing access gate verifies authorization before private records load.

No client-facing notification pipeline is introduced. No secret is added to frontend config or artifacts. New collections inherit default-deny; emulator tests explicitly reject browser access, including administrator browser writes. Tests cover provider failure sanitization, foreign token ownership, device renewal races, read cancellation, revocation, sign-out, attempt caps, transactional duplicate claims, backoff, recovery fencing and operator replay restrictions. A small race between a committed authorization check and an external send cannot be eliminated; generic payloads and local disable suppression limit its effect. A push already accepted before sign-out cannot be recalled.

## 7. Automated validation

Local validation on 2026-10-31:

| Check | Result |
| --- | --- |
| TypeScript lint / whitespace check | Passed |
| Website and Studio local builds | Passed |
| Full emulator application/notification, security and rules suite | 193 application/notification + 16 security + 77 rules = **286 passed**, zero failures/skips |
| Cross-client browser acceptance | 18/18 passed |
| Built-PWA browser acceptance | 7/7 passed, including actual IndexedDB deduplication and update persistence |
| Coordinated production-mode build and release metadata/project/contract verification | Passed locally, no deployment |
| Physical Android push / effective live IAM, VAPID and domain verification | Pending owner configuration/device acceptance |

The release check initially rejected a full config object containing `firestoreDatabaseId`; selecting only the allowed public fields passed without weakening the guard. The sandbox-only release checker initially could not open a local tsx IPC socket; the approved verification run passed. Vite reports existing large-chunk and future JSON-import advisory warnings. These did not fail the final builds. The final suite adds a trusted-event clock-skew regression so a slightly ahead backend clock cannot silently discard an event. Delivery providers, permission callbacks and display callbacks are mocked; browser IndexedDB, caching, navigation and safe updates are exercised on loopback. No test calls live FCM, email or payment providers. Physical Android push remains a separate acceptance milestone.

## 8. Android real-device acceptance procedure

After explicit approval for any required deployment/configuration, use an owner-authorized administrator and test device only:

1. Verify the coordinated release IDs/project, valid TLS, root worker scope and installed Android Chrome PWA. Confirm a clean first launch does not prompt. Existing installations should explicitly enable once to adopt stable-device renewal.
2. Deny notification permission and confirm Inbox/read receipts still work. Use browser/site settings to grant permission, then press Enable. Confirm one protected device record, no secrets in the bundle, and no client details on lock screen.
3. Create a synthetic unpaid booking through the trusted intake. Confirm a shared Inbox event and, with the app backgrounded, a generic OS notification. Inspect the queue: FCM acceptance remains unconfirmed even if the human sees a notification. Record actual visual display separately in the acceptance log.
4. Tap the notification. Confirm same-origin Inbox navigation and authenticated booking drill-down; a signed-out device must see the access screen. Check foreground Inbox updates without a second alert.
5. Register a second authorized device. Confirm one job per device; replay/worker restart must not repeat ordinary delivery. Disable one device and confirm the other continues. Test offline disable, online cleanup and site-permission revocation.
6. Simulate transient/expired-token failures in an isolated test backend with mocked providers, restart during a lease, inspect retry/dead-letter diagnostics and test approved operator recovery. On the real authorized device, confirm normal token refresh/re-registration and that renewed tokens replace one stable record. Do not send to arbitrary tokens or emulate payment failures against live payment services.
7. Read/unread an event in website Admin and confirm Studio updates. Read an event while a retry is waiting and confirm the retry is cancelled. Revoke/deactivate the administrator and confirm both UIs lock, local notifications close/suppress, and maintenance removes devices.
8. Verify offline recovery and a waiting service-worker update while editing. Save drafts, close all Studio windows and reopen; confirm the new worker activates and dedup history remains. Repeat background/closed-window delivery under Android notification settings, battery restrictions and Do Not Disturb, recording browser/OS versions and delays.
9. Confirm neither client email/SMS/WhatsApp/reminders nor administrator email is emitted. Record real-device acceptance as pending until these checks have actually been performed; local automated success is not production delivery verification.

## 9. Changed implementation areas

- Delivery/outbox/maintenance/operator recovery: `src/server/notificationDelivery.ts`, `scripts/deliverNotifications.ts`, `scripts/retryNotificationDelivery.ts`, `package.json`.
- Registration/ownership/tombstones/diagnostics: `src/server/notificationDevices.ts`.
- Shared token lifecycle and permission orchestration: `src/services/studio/pushNotifications.ts`, `src/shared/notificationPermission.ts`, `src/components/admin/AdminAccessGate.tsx`.
- Shared controls: `NotificationControls.tsx`, new `NotificationDiagnostics.tsx`.
- Existing worker integration and persistent receipts: `studio/public/sw.js`, new `studio/public/push-policy.js`.
- Tests: `notificationDelivery.test.ts`, `studioApi.test.ts`, `firestoreRules.test.ts`, `scripts/testStudioPwaBrowser.ts`.
- Owner configuration and report: `docs/notifications.env.example`, this report and the exact-commit completion record.

## 10. Completion milestone

**Phase 5 administrator notification implementation is complete and locally verified.** The companion completion record records the exact implementation commit. Real Android display and live configuration remain external acceptance prerequisites; email and conditionally nonexistent business operations do not block this revised administrator-only scope. No Phase 6 work, push, merge or deployment is performed.
