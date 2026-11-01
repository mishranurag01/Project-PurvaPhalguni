# Unified administration parity audit

Base: `feature/studio-pwa` at `126162e`. Initial worktree clean. This matrix was written before application edits.

## Before implementation

| Capability | Website AdminPortal | Studio PWA | Existing authority / gap |
|---|---|---|---|
| Overview, revenue, workload | Yes | Request and inbox summary | Website mixes memory with persistent booking feed |
| Six services, prices, discount/festive tiers, strike-through, locks, button labels | Yes | Missing | `publicCatalog/vision` for price/locks; duration/archive controls memory only |
| Website content, brand, disclaimer, contact | Yes | Missing | Only contact in `publicSettings/contact`; other fields memory |
| Clients, assignment, profiles | Yes | Missing | Legacy `PracticeStore` controls; Firebase `users` also exists |
| Affiliates, tiers, permissions, commission, capacity, suspend/remove/reassign | Yes | Missing | Legacy memory mutations |
| Bookings, search, detail | Yes | Yes | Shared Firestore `bookings`, latest 100 feed |
| Reconciliation, evidence, conflicts, slots, confirmation, cancellation/review | Via Studio panel | Yes | Trusted `/api/studio`, versioned Firestore transactions |
| Payments, refunds display, partner payouts and ledger | Yes | Reconciliation only | Legacy payout ledger in memory; actual booking payment authority on backend |
| WhatsApp drafts, templates, manual send | Via Studio panel | Yes | Shared template endpoint and eligibility logic |
| Notifications, per-admin read receipts | Via Studio panel | Yes | Firestore inbox, trusted receipt endpoint |
| Review approval/deletion, medical-claim guard | Yes | Missing | Legacy memory |
| Astrology workspace and consent | Yes | Missing | Shared JHora service / legacy users |
| Knowledge notes, documents | Yes | Missing | Legacy memory |
| Research consent withdrawal, anonymized CSV | Yes | Missing | Legacy memory |
| Audit history | Yes | Missing | Legacy memory; trusted booking actions separately persisted |
| Admin password | Legacy password control | Firebase login only | Must use Firebase reauthentication/update, not prototype digest |
| Install, connectivity, app version, safe service worker | N/A | Yes | Studio shell only |

## Architecture constraints

Use the existing Firebase project, default database, `admins/{uid}` membership and `users/{uid}` status checks. Never seed demo records into production. Existing public six-service animation, booking validation, price defaults and disabled Razorpay integration must stay unchanged. The two frontend artifacts require separate builds and coordinated releases; publishing one does not publish the other.

## Completion report

Implementation and verification results are appended below after validation. UI availability alone does not establish central persistence; any remaining legacy state must be reported explicitly.

## Implemented parity

Both website `/admin` and Studio `#/admin` render `UnifiedAdminWorkspace` → `AdminPortal`. Studio retains its Home, Bookings, Messages, Inbox and installation/settings shortcuts. These shortcuts use the same overview hook, booking repository, notification repository and management panel as the website.

| Feature | Website | Studio | Shared implementation / authority |
|---|---|---|---|
| Overview, requests, UTC today, payment review, unread alerts | Shared | Shared | `AdminOverview`, `useDashboard`, Firestore bookings/inbox |
| Services, archive/lock state, duration | Shared | Shared | `AdminPortal`; `administration/services` metadata + existing `publicCatalog/vision`; confirmation checks saved duration |
| Original/discount/festive prices, active tier, strike-through flags, button text | Shared | Shared | Shared validation, explicit save, revision-pinned drafts; existing catalog |
| Brand, stories, policies, disclaimer, footer contact | Shared | Shared | `administration/settings` + existing `publicSettings/contact`; atomic publication |
| Clients and practitioner assignment | Shared | Shared | Actual `users/{uid}` records; immutable role/consent evidence in generic profile edits |
| Affiliate profiles, commissions, tiers, permission matrix, capacity, payout details/status | Shared | Shared | Existing affiliate components + actual users; profile drafts retain original revisions |
| Deactivation/removal and caseload transfer | Shared | Shared | Trusted transaction reassigns clients, existing confirmed appointments and reserved slots; active-target/overlap checks |
| Booking search, filters, details, pending review/cancellation | Shared | Shared | Existing Firestore feed, shared panel, existing versioned booking API |
| UPI claims, independent bank reconciliation, availability, checked confirmation | Shared | Shared | Existing trusted payment/slot transactions; payment-review and availability refresh automatically |
| Payments/refund display and partner ledger | Shared | Shared | Real booking payment records; central append-only manual payout ledger with backend actor attribution |
| WhatsApp previews, template editing/saving, manual launch | Shared | Shared | Same templates/API; automatic refresh preserves unsaved drafts and their starting version |
| Notifications and individual read receipts | Shared | Shared | Existing Firestore inbox and trusted read-receipt API |
| Review moderation/deletion and medical-claim approval guard | Shared | Shared | Central reviews; shared validation plus existing-flag server guard; approved public projection only |
| Astrology workspace and consent checks | Shared | Shared | Existing chart provider, actual client roster; calculation occurs on workspace/client change rather than every render |
| Knowledge notes and document controls | Shared | Shared | Existing components, central `knowledge_notes` / `documents` |
| Research withdrawal, deidentified records and CSV | Shared | Shared | Central research resources; existing withdrawal/export controls |
| Audit history | Shared | Shared | Immutable backend resource events; view/chart/export/password reports explicitly labeled administrator-reported and attributed to verified UID |
| Administrator password | Shared | Shared | Firebase reauthentication + password update for the same account; prototype digests are not used |

PWA installation, its connection strip, app-version display and scoped offline shell remain Studio shell facilities. The website does not register Studio's service worker. This is a shell distinction, not a second implementation of administration business features. No messages, push notifications, emails or money transfers are sent by this change. Partner payout controls record manual ledger entries; they do not execute a payment rail.

## Central data and authorization

- Both shells use the existing Firebase project and default database. Studio release builds reject a different project ID from the website. Local demo/emulator tooling remains isolated and is not a production account/database.
- Each origin signs into the same existing administrator account independently. Tokens are not copied between origins. `AdminAccessGate` and its session controller are shared; the existing `/api/studio/session` and request middleware verify the Firebase token, administrator membership and active profile status. Browser-supplied role labels cannot grant access.
- `users/{uid}`, bookings, notifications, templates, bank evidence and slots retain their existing authorities. No second Studio roster or booking database is introduced.
- Previously temporary settings, reviews, knowledge, documents, research, bulletins and the manual payout ledger persist through `/api/studio/administration` in `administration/{resource}`. Price/lock and contact projections are updated in the same Firestore transaction as administrative metadata. Reads overlay the existing catalog/contact records, so those existing records remain authoritative for their public fields.
- The read API returns content hashes. Writes compare the hash inside a transaction and reject stale edits with HTTP 409. Price, content and profile drafts retain their original revision across automatic refresh. A failed save rolls the local view back to the last acknowledged records and locks editing until reload; earlier successfully committed operations remain saved. A lost response may still have committed on the server, so reload verifies its outcome. No offline write queue is persisted.
- `PracticeStore` is an in-memory view while administration is connected. Its shared adapter serializes central writes, exposes pending/error state and hydrates server responses without writing them back. The same component/adapter runs in both shells. Private datasets are cleared when the workspace closes.
- Bookings and notifications use existing real-time Firestore listeners. Administrative resources, templates and payment/availability details refresh every five seconds while visible, with foreground/connection refreshes where applicable. Public content refreshes through `/api/administration-public`; the catalog/contact listeners remain in place. Editors preserve drafts instead of silently substituting remote content.
- Rules now apply active administrator checks consistently. Public catalog/contact reads remain public; their browser SDK writes are disabled. The shared backend enforces their schema and revision checks. All browser reads/writes to private `administration` and `administrationEvents` documents remain denied by the default-deny rules; the API is the access path.
- `/api/admin/*` is retired with HTTP 410 in production or when the unified backend is enabled. Its frozen in-memory implementation remains only for isolated prototype tests. Public compatibility `/api/settings` and `/api/services` use the same central records when the backend is enabled. New production administration must not be added to prototype endpoints.

Existing Firebase records are read in place. Previously session-only data has no recoverable server history; no demo users, reviews, research participants or local browser session data are automatically imported. Empty private resources start empty. Existing public service defaults and source files for pricing, six-service animation and booking validation were not changed. Confirmation now checks the saved central duration; without saved metadata it retains the existing 40/30-minute defaults. Razorpay activation/configuration was not changed.

## Adding future features once

1. Add the section to `src/shared/adminFeatures.ts` and implement its shared workspace/component in `src/components/admin`. Both shells expose that registry automatically through `AdminPortal`; Studio shortcut links are optional navigation, not separate feature implementations.
2. Add a resource/schema to `src/shared/adminResources.ts`, or extend the appropriate existing trusted domain service. Use the shared validation in UI and backend. Keep identity/role/payment evidence out of generic editable payloads.
3. Extend the shared repository/adapter and trusted handler, add revision/authorization/business-rule tests, and update this matrix. Use existing booking/payment transactions for those domains rather than generic store setters.
4. Run `npm run verify:admin`. It runs lint, both default frontend builds and the full application/rules suite. The `test` script now also includes the previously omitted chart-time, chart-normalizer and disabled-Razorpay regression suites.

## Coordinated builds and deployments

`npm run build:admin` builds two independent outputs: website `dist/` and Studio `dist-studio/`. The default Studio output uses loopback demo emulators and must not be published as a production artifact. For a release, build Studio with `--mode release` and an explicit **public Web config for the same project as the website**. `firestoreDatabaseId` is not an accepted Studio Web-config field; omit it because both clients use the default database. Never supply Admin SDK credentials to a frontend build.

A future operator must build both frontends from the same reviewed commit, label both artifacts with that commit, and coordinate the compatible backend/rules release. Publish the backend contract first, publish each frontend to its own hosting target, and apply backend-only catalog/contact rules after consumers have moved to the shared API. Configure same-origin proxying for `/api/studio/*` and the website's public projection/compatibility routes to the same trusted backend. The existing backend feature flag and hosting requirements still apply; static hosting alone cannot run Express.

**Deploying the website does not deploy Studio, and deploying Studio does not deploy the website.** Neither frontend build deploys the backend or rules. Backend, rules, origins/Auth domains, DNS and each hosting target require their own coordinated release steps. None of those deployment/provisioning steps were performed here. No paid service was activated and no protected branch was merged.

## Verification and practical limits

Final verification on 2026-10-31:

| Check | Result |
|---|---|
| `npm run lint` | Pass |
| `npm run build` | Pass; website output `dist/` |
| `npm run build:studio` | Pass; default loopback demo output |
| Studio `--mode release`, using the website's existing public config with the unsupported database-ID field omitted | Pass; local compilation only, no deployment or Firebase connection |
| Application suite, including all previously omitted regression files | **170 passed, 0 failed, 0 skipped** |
| Firestore rules suite | **72 passed, 0 failed, 0 skipped** |
| `git diff --check` | Pass |

The full emulator command was `npx --yes firebase-tools@14.23.0 emulators:exec --config /tmp/unified-admin-firebase.json --only auth,firestore --project demo-purvaphalguni 'npm test && npm run test:rules'`. The temporary config only changes local ports and points to the repository's rules. This runs the same complete suite as `npm run test:all`. The original default-port attempt failed because unrelated emulators already occupied those ports; no existing process was terminated.

Build warnings remain for JavaScript chunks above 500 kB. There are no remaining automated check failures. Browser/real-device acceptance below remains outstanding.

- Local default emulator ports were occupied. Existing processes were preserved; a temporary config outside the repository selected Auth 9198 and Firestore 8188 for the same demo-only full suite.
- Early failures found and corrected: the old route test rejected the new `#/admin` screen; direct six-service rule validation exceeded Firestore's expression budget after stronger identity checks. Publication now has one backend-only path with shared schema tests. Several runs exposed emulator transaction-lock timeouts returning the existing retryable 503 contract in the concurrent reconciliation/confirmation test. The integration helper now performs bounded same-operation-ID retries for these two idempotent APIs, retaining all double-allocation and schedule-conflict assertions. No payment business rules were weakened.
- The existing latest-100 booking/inbox boundaries remain. Counts are bounded summaries, not a complete financial statement. The new administrative roster is bounded to 1,000 users; edits/transfer transactions enforce safe batch limits and require reviewed migration for oversized or incomplete legacy appointment data.
- Existing confirmed-appointment cancellation/rescheduling limitations remain; this change does not invent new payment or appointment state transitions. Explicit practitioner removal transfers existing reservations without changing payment verification or times.
- Remaining manual acceptance: two browser origins using the same emulator administrator; all modal/permission workflows and dirty-draft conflicts; narrow-screen/keyboard layout; Android install/standalone/offline/update behavior; owner-approved staging proxy/backend/rules integration. No real-device, visual-browser or production acceptance is claimed. No real WhatsApp message or payment was sent.

I've set up prototype Security Rules to keep the data in Firestore safe. They are designed to be secure for active administrator membership checks, backend-only publication and default-deny private resources. However, you should review and verify them before broadly sharing your app. If you'd like, I can help you harden these rules.


## Coordinated synchronization follow-up

See [COORDINATED_ADMIN_RELEASE.md](COORDINATED_ADMIN_RELEASE.md) for the current
release metadata, API compatibility gate, scoped UI foundation, recovery drafts,
PWA update detection and deployment prerequisites. The earlier paragraph stating
that failed drafts are discarded is superseded: they are now retained in private
session memory for manual recovery, while the live store returns to acknowledged
records. No production release or real-device acceptance is claimed.
