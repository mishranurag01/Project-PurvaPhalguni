# Phase 5 activation gate — owner action required

Baseline verified: clean `feature/phase5-android-notifications` at `dd5524bdc66446b16f4361479f742c65a3bdd65f`, with implementation `8be32d9d7b6e2bba6025f142019eff7bd5524d8d`. The implementation/completion reports were inspected; their local-test milestone is not live activation.

## Current evidence

| Milestone | Local evidence | Live status |
| --- | --- | --- |
| Project identity | Repository Web config and server default identify `purvaphalguni092`; `(default)` database | Console/API/IAM settings not established from repository |
| Public Web Push configuration | Existing worker registration is root-scoped module `/sw.js`, existing caching/update lifecycle preserved | Current tool environment has no configured VAPID public key; actual build-host variables unknown |
| Trusted backend runtime | Express `server.ts` and Firebase Admin SDK; worker is a Node CLI with process lifecycle, timers and server credentials | No production backend URL, deployed Node service, supervisor or scheduler manifest established |
| Administrator device registration | Synthetic API/renewal tests and protected storage implemented | No owner-authorized physical device selected or verified |
| Backend event/job processing | Emulator-tested trusted source events, leases, retries and deterministic jobs | Not executed against production |
| FCM acceptance | Mocked provider outcomes only; safe diagnostics say unconfirmed display | Not verified with real FCM |
| Android display | PWA behavior tested in headless Chromium | Not observed on Android; cannot be inferred from FCM acceptance |

Current readiness output is environment-specific: `workerProjectMatches=false`, `publicVapidKeyConfigured=false`, `serverCredentialDeclared=false`, `activationTimestampConfigured=false`, `liveDeliveryFlagEnabled=false`. This does not assert that the owner's separate deployment environment lacks credentials. Runtime metadata/ADC may exist there and must be checked there.

## Hosting decision

`docs/COORDINATED_ADMIN_RELEASE.md` and `docs/PRACTITIONER_STUDIO_STAGING_PLAN.md` identify static Cloudflare Pages frontends and an unresolved trusted backend deployment. No `/functions` implementation, Wrangler runtime configuration or deployed Node worker service is established. `server.ts` is an Express server; the notification worker is a long-running Node process. Static Pages build commands do not start either in production. A Pages Function is a Workers request runtime, not evidence that this continuous Node CLI can run unchanged. Do not configure a Pages build command to start the worker or expose service-account credentials to a frontend build.

Owner must identify the existing API host, Node version, startup command, secret/identity mechanism, restart/scheduler support, network egress and Firestore/FCM IAM. Run the worker only on an already approved compatible Node host. If no such host exists, activation stops until a hosting approach is separately approved; no paid resource or production proxy is created here.

References: [Pages Functions runtime](https://developers.cloudflare.com/pages/functions/), [Pages Functions setup](https://developers.cloudflare.com/pages/functions/get-started/), [Firebase Web FCM setup](https://firebase.google.com/docs/cloud-messaging/web/get-started/).

## Precise owner actions — no secrets in chat or Git

1. Identify the real API/worker host and public API URL. On that host, use its established server-only ADC/workload identity or managed credential secret. Do not paste private keys, registration tokens, authorization headers or credential JSON into this report, Git or chat. If Console access is unavailable, sign in as the authorized project owner; do not bypass it.
2. In Firebase project `purvaphalguni092`, verify the correct Web app/sender ID, FCM HTTP v1 and Registration API, and obtain the **public** Web Push VAPID key. Configure `VITE_STUDIO_VAPID_KEY` on the Studio release build host. Configure only the allowed public fields for `STUDIO_FIREBASE_CONFIG_JSON`; omit `firestoreDatabaseId` rather than weakening the existing strict guard. Rebuilding/publishing a release is a separate approval step.
3. Verify the runtime principal has `cloudmessaging.messages.create` (e.g. Firebase Cloud Messaging **API** Admin), required Firestore native read/write access, and the API's Auth user/revocation lookup permissions. Check the existing database edition/index policy. Do not grant broad Owner privileges as a shortcut. Verify the authorized HTTPS Studio domain, TLS, Firebase Auth domains and backend CORS/routing. The source's default Studio origin is `https://studio.purvaphalguni.com`; this is configuration intent, not a verified live deployment.
4. In the approved server environment run `npm run notifications:preflight`. It is offline/read-only, reports booleans only, and does not prove credential/IAM validity. Supply explicit worker project/cutover configuration as documented in `notifications.env.example`. Keep the general delivery worker disabled until deployment/device-test authorization. Do not keep moving the activation timestamp forward.
5. Choose one test administrator and one Android device explicitly owned/authorized for this test. Record device model, Android/Chrome versions, consent and timestamp. On Android, install the approved Studio PWA, sign in as that administrator, press Enable, and approve the OS/browser notification permission. No first-load permission prompt is added. Verify the resulting stable device record belongs to that UID and that website/Studio Inbox still synchronize.

## Restricted end-to-end test preparation

`npm run notifications:device-test` defaults to an **offline dry run**, sends nothing and writes nothing. The production branch of this operator CLI is not run by the assistant or CI. It requires exact owner-supplied existing target identifiers plus explicit `--execute` and `NOTIFICATION_DEVICE_TEST_APPROVED=true`. It does not create events, run global fan-out, drain unrelated jobs or send emails. The single-device enqueue option is covered by an emulator regression.

Only after the owner authorizes production writes and one real device send:

- Pause/leave disabled the **general worker** for the probe, so it cannot independently fan the chosen test event to other devices. Use an owner-approved synthetic event from an existing trusted booking operation; do not invent a client-triggered privileged send endpoint or a payment event. Confirm the event is unread, fresh, and later than the selected device registration.
- On the trusted host set `FIREBASE_PROJECT_ID=purvaphalguni092`, `NOTIFICATION_TEST_ADMIN_UID`, `NOTIFICATION_TEST_DEVICE_RECORD_ID` (the stored device document's 64-character ID, **not its token**), and `NOTIFICATION_TEST_EVENT_ID`. Keep these values in the authorized operator environment. Set the explicit approval flag only after confirming consent and target. Run `npm run notifications:device-test -- --execute` once. No such execution is performed in this work.
- The tool validates membership/device/event and creates or processes only the selected job. It refuses to replay an already accepted job. A result of `retry_wait`, `dead_letter`, cancellation or no eligible job is a failed/incomplete probe, not FCM acceptance. Review sanitized diagnostics; do not blind-replay accepted jobs. The general worker remains a separate approved activation action.
- Record **four distinct evidence items**: (1) authenticated registration/API ownership, (2) persisted event/job and audit attempt, (3) FCM `provider_accepted`/message ID, and (4) a human observing the actual Android notification drawer/lock screen and click behavior. Item 3 never proves item 4. The tool always reports Android display unverified.
- Test foreground Inbox, background and closed-window delivery, fixed Inbox click routing through the access gate, permission denial/revocation, sign-out, administrator deactivation, token renewal and a waiting-worker update. Generic alerts must contain no client/payment details. Follow the longer procedure in `PHASE5_ANDROID_NOTIFICATIONS.md`.

## Stop condition and next phase

**Live activation and real Android verification are paused at owner/runtime/credential/device gates.** No FCM send, production data mutation, Console setting change, deployment, new credentials or paid infrastructure is performed. Client notifications remain deferred to Issue #30 and email remains disabled.

All safely executable activation preparation is complete once its local regression checks pass. The separately authorized Phase 6 audit can proceed on a new branch from this verified Phase 5 preparation commit; it does not imply that real-device activation passed. Phase 7 deployment/staging actions remain subject to the outstanding runtime/configuration decision and approval.

Local activation-preparation validation: TypeScript lint passed; both new activation tests passed against local Auth/Firestore emulators with mocked sends. The live metadata command returned `Authentication Error: Your credentials are no longer valid` (not a successful project inspection). Owner must use their authorized `firebase login --reauth` session for read-only Console/edition checks; the local CLI update-cache warning is not a reason to use sudo or alter production credentials.

## Owner hosting clarification received during Phase 6

The owner confirmed `https://purvaphalguni-test.pages.dev/`, no connected custom domain, no knowingly deployed Express API or production worker, and no confirmed Oracle instance. Read-only requests from this environment returned 403, so no deployed API/revision was inferred. See `HOSTING_RUNTIME_ASSESSMENT.md` for the operational/local-only matrix and free/lowest-cost options. The next gate is an approved compatible backend/runtime and actual Studio origin, not purchase of a custom domain. All live milestones remain paused.

## Phase 6 remediation verification — 2026-11-01

The offline preflight and default device-test dry run were rerun. The latter reported `sends: 0` and `productionWrites: 0`; all real-device milestones remain unverified. Sanitized output is in `docs/phase6/notification-readiness.json`. Existing device ownership/renewal, revocation tombstones, sign-out cleanup, retry/lease fencing, deduplication and generic payload protections remain covered by local regressions. No device was registered, worker started, or real FCM message sent. The owner procedure and separate live-test approval above remain required.
