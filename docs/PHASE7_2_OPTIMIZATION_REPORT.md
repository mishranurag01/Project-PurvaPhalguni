# Phase 7.2 — traffic, Firestore and backend optimization

Local preparation only, 2026-11-02. Branch: `feature/phase7-traffic-firestore-optimization`, created from the verified clean `feature/phase7-staging-deployment-preparation` at `6c54e3c`. No existing changes were discarded. No push, merge, deployment, cloud access, provisioning, billing activation, secrets change or Workers migration was performed. The existing desktop/Android stack was left running; tests used separate loopback ports and disposable demo data.

## Implementation and boundaries

- Replaced five-second public API polling and the overlapping contact/catalog listeners with **three** `publicAdministration/{settings,services,reviews}` document listeners. Schema v1 projections use the existing explicit public field allowlists, including nested pricing, strike-through flags, availability, approved non-medical reviews and contact fields. Trusted administration transactions publish canonical changes and projections atomically. Browsers cannot write projections or read/list private administration records. A single shared legacy API fallback per subscription handles missing publications or a five-second startup deadline when SDK transport cannot connect; the deadline is cancelled when all publications arrive. It does not poll. Complete backfill and working direct Firestore connectivity are required for ongoing zero-API public synchronization. The one-time fallback is a snapshot; permanently blocked Firestore requires a reload for later changes and must be resolved before staging approval. Ordinary offline reconnect uses the SDK to resume live updates.
- Trusted transactions emit revision counters, without private content, in active-admin-only signal documents. Administration fetches only changed resources; user changes fetch up to 50 sanitized profiles per request and reproduce the existing canonical version hash. The bounded users listener also catches rule-permitted signup/profile edits. Existing >1,000-user editing guard remains fail-closed. Audit history remains bounded to 150 entries and refreshes on demand while its tab is visible.
- Templates, notification preferences and payment/availability views refresh on relevant changes and foreground/reconnect rather than recurring timers. Change refreshes coalesce events, retain invalidations arriving during reads, defer hidden work and retry failures with bounded exponential backoff. Draft, pending-save, generation and conflict guards remain in place. Booking version changes refresh payment review. No financial/private API response was made public. Backfill has a one-time cost of up to N profile reads plus five canonical/legacy reads and five committed publication/readiness writes; it is excluded from steady-state measurements.
- Concurrent identical Studio GETs share only their in-flight promise, scoped by identity and token, with cloned results. There is no TTL authorization cache. Session probes and all mutations remain fresh. Admin booking/notification consumers share one ref-counted SDK subscription per Firebase User object; private values are erased after the last subscriber or an error. Firebase already multiplexes some identical listeners, so this change alone is **not** claimed as a measured billing reduction.
- Availability queries exclude expired slots before the existing 200-row bound. Appointment conflict queries select only confirmed/rescheduled bookings before the existing 501-row guard, retaining invalid/missing legacy dates for fail-closed checks. Schedule locks, transactions, ownership, consent, idempotency, revocation, inactive-account checks and rate budgets remain enforced. Required composite index definitions are included.
- Node/Express remains the backend. Existing staging proxy paths, gate and origin restrictions remain compatible. Candidate preparation includes a guarded, explicit read-model backfill CLI, rules and hashed index manifest. No startup/public backfill endpoint was added. Legacy public catalog/contact publications and public API remain compatible with old clients.
- Homepage, Observatory/JHora client, D1/D9/D6/dasha/location/timezone logic, current sky, Cartomancy, animations and the approximately 1.5-second Sixfold deferred load were not changed. JHora remains a direct browser integration. Razorpay remains disabled/fail-closed; no prices or service activation defaults changed.

## Reproducible evidence

`npm run measure:traffic` archives the actual baseline source at `6c54e3c` into a fresh temporary directory, loads both Express implementations against separate equally seeded demo databases and replays five visible logical minutes. It does not switch or modify the checkout. Both cohorts include public browsing, administration, templates, preferences, payment/slot review, five session checks, booking intake + idempotent retry, review/cancel actions, a service update, preference update and client profile edit. Synthetic fixtures include 10 profiles, 150 audit events and 190 slots (180 expired, 10 future).

HTTP counts, response bytes, loopback durations and backend SDK operations are **measured**, with actual transactions and unchanged rate thresholds under an injected logical budget clock. The workload cadence/invalidation events are simulated, not five minutes of live human/browser activity. Initial/changed SDK listener costs are represented by equivalent emulator document gets; this is **not** a cloud billing meter. Empty queries count at least one read; transaction retries count reads and only successful committed writes. Security Rules dependent reads, index-entry billing, reconnect transport billing and provider costs are excluded from these operation counts. Setup/backfill is outside both measurement windows. `routeWork` provides per-route counts, bytes, durations and document operations. `repeatedReadRequests` means repeated GETs by normalized route, not proof every repetition is unnecessary.

| Five-minute replay | Baseline | Optimized | Reduction |
| --- | ---: | ---: | ---: |
| API requests | 321 | 22 | 93.15% |
| Document reads / listener equivalents | 22968 | 301 | 98.69% |
| API response bytes | 3295185 | 62059 | 98.12% |

Committed writes: **13 → 16** (three additional writes). Mean HTTP duration: 26.88 → 19.87 ms; this local timing is not a cloud latency guarantee. Both cohorts use six transaction attempts. Ordinary read repetition by route falls from 308 to 10; fresh session checks are deliberately retained.

The baseline public workflow makes 60 API calls in the replay; complete optimized public publications arriving before the startup deadline make zero. A cold browser may make one fallback request when native SDK transport starts slowly; the live acceptance requires at most one startup request and zero additional requests across a former polling interval. This is deliberately reported as zero-or-one, not guaranteed zero for every cold visit. Browser acceptance separately checks a real former polling interval, native Firebase transport and direct JHora request attempts, with a synthetic IP-location response and all other external providers blocked. JHora external calls in the backend replay are zero because astrology calculations are not exercised there; this does not imply visitors never call JHora. Local mean HTTP latency is diagnostic only, affected by warmup and laptop contention, not a cloud speed SLA. Write amplification from projections/signals is reported rather than hidden.

### Run locally

Use a disposable emulator instance; never point these scripts at production or at an emulator containing wanted fixtures. The browser acceptance resets its demo database. Java 21+, Node 24, installed dependencies and headless Chromium are required. Tests must not share an emulator while running concurrently.

```bash
npm run lint
# Default clean test environment (stop no existing stack; choose separate ports below if busy):
npx --yes firebase-tools@14.23.0 emulators:exec --only auth,firestore \
  --project demo-purvaphalguni \
  "npm run test:traffic:all && npm run measure:traffic && npm run model:traffic"
# Browser acceptance, in a separate emulator execution:
npx --yes firebase-tools@14.23.0 emulators:exec --only auth,firestore \
  --project demo-purvaphalguni "npm run test:admin:browser"
npm run build:admin
npm run staging:prepare -- deploy/staging/config.example.json --fixture
npm run staging:verify
npm run test:studio:pwa:browser
npm run test:public:browser
```

`test:traffic:all` serializes the same application/security/rules assertions for this memory-constrained laptop. The ordinary `test:all` command remains available. A pre-existing one-second messaging test now fixes its synthetic budget clock within that subtest, so slow emulator I/O cannot accidentally turn an immediate duplicate into a later allowed request; production rate logic is unchanged.

For an exact isolated emulator configuration, run from the repository root:

```bash
node --input-type=module -e 'import fs from "node:fs"; import path from "node:path"; fs.writeFileSync("/tmp/phase72-firebase.json", JSON.stringify({firestore:{rules:path.resolve("firestore.rules"),indexes:path.resolve("firestore.indexes.json")},emulators:{auth:{host:"127.0.0.1",port:9598},firestore:{host:"127.0.0.1",port:8588,websocketPort:9350},hub:{host:"127.0.0.1",port:4499},logging:{host:"127.0.0.1",port:4599},ui:{enabled:false}}}));'
METADATA_SERVER_DETECTION=none JAVA_TOOL_OPTIONS='-Xmx384m -XX:ActiveProcessorCount=2' \
  npx --yes firebase-tools@14.23.0 emulators:exec --config /tmp/phase72-firebase.json \
  --only auth,firestore --project demo-purvaphalguni \
  "npm run test:traffic:all && npm run measure:traffic && npm run model:traffic"
AUDIT_WEB_PORT=4395 AUDIT_STUDIO_PORT=4396 METADATA_SERVER_DETECTION=none \
  npx --yes firebase-tools@14.23.0 emulators:exec --config /tmp/phase72-firebase.json \
  --only auth,firestore --project demo-purvaphalguni "npm run test:admin:browser"
```

This uses absolute repository rules/index paths and loopback-only ports auth **9598**, Firestore **8588**, WebSocket **9350**, hub **4499**, logging **4599**, with UI disabled. Add `--config /tmp/phase72-firebase.json` to emulator commands, and set `AUDIT_WEB_PORT=4395 AUDIT_STUDIO_PORT=4396` for browser acceptance. `JAVA_TOOL_OPTIONS='-Xmx384m -XX:ActiveProcessorCount=2'` bounds emulator memory; `METADATA_SERVER_DETECTION=none` avoids unused metadata discovery in credential-free tests. `XDG_CONFIG_HOME=/tmp/phase72-cli-settings` isolates CLI account settings. `PLAYWRIGHT_MODULE_PATH`/`AXE_CORE_PATH` can identify preinstalled modules without adding application dependencies. The existing localhost:3100/3101/3001 stack and 8080/9099 emulators need no interruption.

Committed sanitized evidence: [replay results](PHASE7_2_TRAFFIC_RESULTS.json) and [daily model](PHASE7_2_USAGE_MODEL.json). Independent UI startup/focus races can produce additional authorized reads; the browser counters and daily reserve are separate from the logical replay.

Aggregate artifacts: `/tmp/purva-traffic-artifacts/{measurement,model}.json`; browser JSON under `/tmp/studio-phase5-artifacts/`. Only synthetic counters are retained; no tokens, credentials, request bodies, birth details, payment evidence or private booking contents are emitted by instrumentation. CI fetches the baseline history and runs the same measurement without deploying.

## High-side daily projections — not measurements

`npm run model:traffic` contains the assumptions and formulas. Visits last five visible minutes; 10% create a booking/register. Two operators have four busy views open four hours (960 view-minutes), with 384 changes/day, four service-change consumers, two preference consumers per operator, 392 additional foreground requests (25 reads each as an explicit budget allowance in both cohorts), 20 visible audit refreshes, 20 financial history events per booking, 10 future and 180 expired slots. Booking allowances include retries and payment/availability reads. Optimized public fallback allowance is 10% of visits. Visits are conservatively placed inside the busy four-hour service-edit window: four public change deliveries per visit are included in both cohorts. A further 25% reserve applies to optimized request/read utilization. These are independent days starting with 10 profiles, not a multi-week capacity forecast; at 500 registrations/day the existing 1,000-profile administration guard is reached in about two days. Profiles grow during the day; baseline repeated full downloads scale with average roster size. Inputs are deliberately busy and explicit, not extrapolated unique visitor analytics.

| Visits/day | Bookings | API before → after | API saving | Reads before → after | Read saving | Writes before → after | Worker utilization +25% | Firestore reads utilization +25% |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 10 | 61,696 → 3,174 | 94.86% | 4,694,324 → 32,752 | 99.3% | 1,008 → 1,584 | 3.97% | 81.88% |
| 500 | 50 | 86,496 → 4,174 | 95.17% | 5,120,004 → 51,992 | 98.98% | 1,968 → 2,544 | 5.22% | 129.98% |
| 1,000 | 100 | 117,496 → 5,424 | 95.38% | 5,652,104 → 76,042 | 98.65% | 3,168 → 3,744 | 6.78% | 190.1% |
| 2,000 | 200 | 179,496 → 7,924 | 95.59% | 6,716,304 → 124,142 | 98.15% | 5,568 → 6,144 | 9.9% | 310.36% |
| 5,000 | 500 | 365,496 → 15,424 | 95.78% | 9,908,904 → 268,442 | 97.29% | 12,768 → 13,344 | 19.28% | 671.11% |

The fallback fraction is assumed, not measured visitor analytics. At 100% fallback (one call on every visit), the 5,000-visit projection becomes 19,924 API requests/day (24,905 with reserve; 24.91% of Worker Free) and 290,942 reads (363,678 with reserve), still constrained by Firestore. The JSON includes this sensitivity case for all five visit levels.

Worker figures count only `/api/*` entry invocations, not Firestore, static assets, Auth traffic, JHora or CPU/subrequests. Firestore estimates include conservative SDK listener and rule-dependent reads but exclude abusive traffic, index entry charges, increasing historical notification scans and arbitrary financial history growth. Writes allow 24 committed operations per booking for manual payment/scheduling transitions, plus fixed administration costs; at 5,000 visits this is 13,344 writes (16,680 with reserve; 83.4% of the free daily write allowance). Writes are modeled separately; retries do not necessarily commit duplicate writes. More public live changes, reconnects, operators, bookings and larger histories can exhaust quota sooner.

Official references checked 2026-11-02: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (Free 100,000 requests/day and 10 ms CPU/request); [Firestore quotas](https://firebase.google.com/docs/firestore/quotas) (50,000 reads/day, 20,000 writes/day, 1 GiB storage and 10 GiB monthly outbound free); [Firestore billing](https://firebase.google.com/docs/firestore/pricing) (listeners, reconnects, dependent rules and index reads affect billing). Utilization is capacity arithmetic, not a promise of free operation or an approval to attach billing. Worker CPU/runtime feasibility remains a separate migration gate.

## Security, remaining limits and Phase 7.3 prerequisites

1. Owner must approve any staging rule/index publication, project/credentials, backfill and paired deployment. Private administration change feeds start only after a successful fresh backend-authorized initial read. The SDK profile subscription starts only when the trusted `profileFeedReady` marker is true. Backfill first disables that marker; only a successful schema check and atomic public publication enable it. The mandatory backfill preflight scans at most 1,001 profiles, refuses rosters over 1,000 and refuses legacy credential keys (without printing records). Native Auth schema/rules and trusted mutation validation reject those keys; the optimized private profile listener must not be activated on an unreviewed legacy dataset. Remediation needs owner approval; the script never deletes or migrates such fields. No live backfill, data remediation or deployment occurred here. Review public field allowlists and confirm publication privacy using staging fixtures before opening access. Firestore server SDK writes bypass rules; trusted writers remain the privacy boundary. Rules deny browser publication writes and collection listing; only the three named public documents are readable.
2. Rollout order after separate authorization: review/apply additive rules and indexes, wait for indexes ready, install compatible guarded Node backend, keep staging backend gate disabled while running `node api/publish-read-models.mjs` with the isolated staging runtime environment/ADC identity, inspect three sanitized documents, then enable backend and release paired shells. The CLI requires the full staging runtime configuration plus `STUDIO_BACKEND_ENABLED=false`. Never use demo emulators/production projects as staging. Old backends do not emit new signals/projections; mixed versions are not a supported long-term live-sync state. Owner rollback must keep compatible writers or restore old shells/polling together. No command here authorizes deployment.
3. Initial admin roster reads and full-roster transactional writes retain the >1,000-profile guard. Larger rosters require per-user mutation contracts and reviewed pagination, preserving existing optimistic concurrency and authorization. Delta reads reduce ongoing growth costs without silently truncating users.
4. Payment event history and client booking history remain complete. Safe cursor APIs/UI and financial review semantics need a separate change before bounding them. Payment history is no longer repeatedly downloaded every five seconds. Notification historical scanning is unchanged: replacing it without a durable producer/cursor/backfill could miss events. Dispatcher/provider activation remains outside this phase. Admin bookings/notification feeds retain existing bounded queries (100); audit history remains 150.
5. Private slot reads still return at most 200 future rows per relevant refresh; slot expiration alone is not a mutation event, so foreground/reconnect and server validation remain necessary. Transactional booking conflict checks remain authoritative. Composite indexes are prepared but cloud readiness was not verified; emulators do not enforce deployed composite index requirements.
6. Strict ₹0 cannot safely be certified at high conversion/operator activity: the high-side read model exceeds free Firestore reads at 500+ visits/day even before the full retry reserve under these busy operator/booking assumptions. Storage/egress/Auth/provider limits and spam are additional constraints. Do not enable paid services to mask this. Before production capacity commitments, measure actual read billing under an owner-approved isolated pilot; design reviewed financial/history pagination and notification outbox/backfill if still needed.
7. Node fallback is retained. Do not migrate to Workers until explicit approval and a separate compatibility proof for fresh Firebase revocation checks, Admin SDK/transport, transactions, payment/webhook integrity, durable rate limits and Free CPU limits. Request reduction does not establish runtime compatibility. No Phase 7.3 migration or Phase 8 work started.
8. The unchanged review-card date color (`#94A3B8` on white, 12px) has a pre-existing contrast weakness when cards are rendered. The unavailable-Firebase fixture initially exposed demo cards while waiting for transport; the startup fallback now delivers its authoritative empty review list and the audit waits for that response. No review CSS/design was changed. The current empty-review fixture passing axe does not certify populated review cards; a separate owner-approved contrast correction remains advisable.
9. No real Android device test or live HTTPS/cloud billing measurement was performed in this phase. Existing Phase 6 owner-verified installation remains historical evidence; repeat installed-device/offline/reconnect and deployed-index checks after an authorized paired staging rollout. External JHora responses and real notification/payment providers were not invoked.

## Verification outcome

| Check actually executed | Result |
| --- | --- |
| `npm run lint` (`tsc --noEmit`; repository has no separate ESLint script) | PASS |
| `test:traffic:all`, isolated Auth/Firestore emulators | 238 application, 16 security, 84 rules tests passed; zero failed |
| `measure:traffic`, actual baseline and optimized Express backends | PASS: 93.15% API, 98.69% document-read/equivalent, 98.12% API-byte reduction |
| `test:admin:browser`, compiled paired clients | 19 groups passed, including cross-client pricing/locks/templates, pending/stale drafts, notifications, booking stream, offline/reconnect, expired tokens, logout and deactivation |
| Actual public browser counters, final run | 0 API requests, 1 attempted direct JHora request (blocked provider), 3 Firestore transport requests; transport requests are not document reads |
| Slow cold-start observation | One earlier run used the bounded startup fallback; acceptance explicitly permits 0–1 startup calls and requires zero recurring calls. No claim of guaranteed zero cold-start API calls |
| `test:studio:pwa:browser`, default and rebuilt staging outputs | 7 checks passed on each: private-cache exclusion, offline reconnect, manifests/icons, waiting updates and notification receipt deduplication |
| `test:public:browser`, rebuilt staging output | 11 functional checks, zero functional failures and zero axe/layout findings in its authoritative empty-review fixture; populated-review limitation remains above |
| `CF_PAGES=1 npm run build:admin` | Website and Studio production-mode builds passed |
| `staging:prepare -- deploy/staging/config.example.json --fixture` and `staging:verify` | PASS: paired build-only candidate, config/credential-canary scan, rules/index hashes, proxy/static separation, unconfigured native API and backfill CLI both refuse startup |
| `model:traffic` and `git diff --check` | PASS; projections classified as modeled, no whitespace errors |

Earlier failed attempts are not counted as passes: concurrent emulator runs hit local memory/time limits; serialization resolved that contention. The messaging budget subtest's wall-clock race was fixed as described above. Browser work caught and fixed stale contact-field preservation, an incorrect fixture locator, and missing fallback for internally retried SDK transport failures. The public fixture now waits for its actual authoritative response rather than auditing transient demo data. A prior strict zero-cold-start assertion was replaced with the documented 0–1 startup/zero-recurring contract required by the fallback; measured values remain separately reported. No privacy/authentication/payment checks or application functionality were removed to meet a percentage.

All cloud/index/HTTPS/real-device and populated-data accessibility acceptance remains owner work. No live quota, Worker CPU, remote notification delivery or real payment result is claimed.

## Changed files

- `.github/workflows/verify-coordinated-admin.yml`
- `docs/PHASE7_2_OPTIMIZATION_REPORT.md`
- `docs/PHASE7_2_TRAFFIC_RESULTS.json`
- `docs/PHASE7_2_USAGE_MODEL.json`
- `docs/PHASE7_STAGING_PREPARATION.md`
- `firebase.json`
- `firestore.indexes.json`
- `firestore.rules`
- `package.json`
- `scripts/browserTraffic.ts`
- `scripts/measureTraffic.ts`
- `scripts/modelTraffic.ts`
- `scripts/prepareStaging.ts`
- `scripts/publishStagingReadModels.ts`
- `scripts/runTrafficChecks.ts`
- `scripts/seedStudioEmulators.ts`
- `scripts/testPublicWebsiteBrowser.ts`
- `scripts/testUnifiedAdminBrowser.ts`
- `scripts/trafficInstrumentation.ts`
- `scripts/verifyStagingCandidate.ts`
- `src/components/admin/AdminPortal.tsx`
- `src/components/admin/ManualUpiReconciliationPanel.tsx`
- `src/components/admin/NotificationControls.tsx`
- `src/components/admin/StudioManagementPanel.tsx`
- `src/components/admin/UnifiedAdminWorkspace.tsx`
- `src/context/PracticeContext.tsx`
- `src/server/adminAffiliate.ts`
- `src/server/adminPublicProjection.ts`
- `src/server/adminResources.ts`
- `src/server/bookingConfirmation.ts`
- `src/server/changeSignals.ts`
- `src/server/notificationDevices.ts`
- `src/server/publicReadModels.ts`
- `src/server/studio.ts`
- `src/services/adminPublic.ts`
- `src/services/adminSync.ts`
- `src/services/changeRefresh.ts`
- `src/services/inFlightReads.ts`
- `src/services/publicSubscription.ts`
- `src/services/sharedFeed.ts`
- `src/services/store.ts`
- `src/services/studio/bookingRepository.ts`
- `src/services/studio/changeSubscriptions.ts`
- `src/services/studio/notificationRepository.ts`
- `src/services/studio/studioApi.ts`
- `src/services/visionServiceCatalog.ts`
- `src/shared/canonicalValue.ts`
- `src/shared/publicProjection.ts`
- `src/tests/firestoreRules.test.ts`
- `src/tests/messageIngestion.test.ts`
- `src/tests/studioApi.test.ts`
- `src/tests/trafficOptimization.test.ts`
