# D-004 — single public pricing catalog, local implementation

**Status: focused local validation completed; see section F.** This report describes the D-004 changes prepared on `integration/booking-vision-reconciliation`, based on `3e87c0c8c812a92a14fdff318ad5668f35082721`. The final validation task authorizes one local commit after all required checks pass. No push, merge/rebase, PR, deployment, production Firebase operation, configuration or billing change is authorized or performed.

Worktree: `/tmp/purva-booking-reconciliation`. The root checkout and its unrelated attachments/Wrangler directories remain untouched. Pre-existing dependency symlinks are excluded from the commit.

## A. 403 investigation

The failing anonymous request previously observed was Firestore REST GET `projects/purvaphalguni092/databases/(default)/documents/publicAdministration/services` (HTTP 403). The active browser call site was `subscribeAdminPublic()` in `src/services/adminPublic.ts`: its `subscribePublicReadModel()` iterated settings/services/reviews and opened `onSnapshot(doc(db,'publicAdministration',key))`. `PracticeProvider` mounted that subscription. It was not the unused legacy `subscribeVisionCatalog()` listener.

Repository rules intended this document to be public **only** with a `{schemaVersion:1,value:...}` envelope and no other top-level fields. They did not require visitor authentication for that exact get. Unknown/malformed envelopes fail the predicate. All client writes were already denied. This identifies a testable local denial mechanism, **not a proven diagnosis of the deployed 403**. A 403 alone cannot distinguish deployed rules/version differences, malformed data, App Check enforcement, incorrect deployed Firebase configuration or another service-side policy. Firebase client initialization reads `firebase-applet-config.json` and routes only explicitly configured local demo sessions to emulators. No App Check initialization/bypass was found in the relevant repository path, and no App Check setting was changed. No new production request was made in this task.

The focused emulator regression contains the exact former envelope predicate as a small fixture and tests malformed denial versus valid anonymous access. The final focused emulator run successfully reproduced malformed-envelope denial and valid anonymous access under that exact predicate. This verifies the local mechanism, not the deployed cause. An authorized operator must compare deployed rules/App Check/project configuration and the envelope without exposing private records in a future stage. This implementation does not claim to fix a live deployed policy.

The code correction removes services from the old publication subscription and its fallback response consumption. Pricing now uses the already-established `publicCatalog/vision` path. Settings/reviews retain their existing safe feed. Rules locally remove public reads of `publicAdministration/services`; they do not broaden access to that collection. Legitimate Studio pricing uses its authenticated backend, not anonymous access to this obsolete pricing projection.

## B. Existing Studio workflow and chosen architecture

The existing pricing editor is `AdminPortal`'s Services & Pricing section, shared by the Studio workspace. Its existing `saveVisionPrice()` validates the draft, computes `price` from the selected tier, calls `PracticeStore.saveServices(nextServices,version,actor)`, then awaits `PracticeStore.waitForAdministration()`. The central synchronization layer sends `PUT /api/studio/administration/services`. Existing Firebase membership middleware and `assertTransactionAdmin()` remain unchanged. No pricing panel, input, switch, button or Save Changes interaction was added or redesigned.

- **Authoritative configuration:** the existing versioned `administration/services` resource and trusted Studio save endpoint. Only an unversioned legacy `publicCatalog/vision` publication retains its established read overlay for compatibility. Revisioned public data never overrides private authority. Private saved service objects remain unchanged by public normalization.
- **One public catalog document:** `publicCatalog/vision`, deliberately retained instead of introducing `publicCatalog/services`. Booking intake, free-service confirmation and issued pricing snapshot identifiers already use this path. No second public pricing document is created.
- **Envelope:** `{schemaVersion:1,revision:<positive integer>,publishedAt:<server ISO timestamp>,services:[all six public-safe records]}`. All six stable IDs, metadata needed by existing consumers, availability, currency and configurable original/discounted/festive/activeTier/visibility flags are present. Unknown administrative fields are projected out. Full input is bounded to 128 KB, below Firestore's document limit.
- **Atomic publication:** `prepareServicePublication()` reads the previous public revision inside the existing authorized `writeAdminResource()` transaction. The same transaction writes the private resource, safe catalog, administration event and change signal. A thrown validation/commit error cannot return save success with a partial publication. The existing whole-resource version check rejects stale/concurrent saves rather than merging stale arrays. All six identities are validated and preserved, including established combined-service code aliases (`M+A`, `M+C`, `M+A+C`).
- **No-op behavior:** an unchanged safe publication is not rewritten or revision-incremented. A completely unchanged authoritative save returns the existing version without creating redundant writes/events. Malformed publication envelopes or extra fields do not qualify as no-ops.
- **Legacy compatibility:** an old `{services:[...]}` document is parsed as revision zero. Only non-price metadata is supplied from existing bundled metadata; money, availability and pricing configuration must come from the persisted row. Missing/mismatched money fails closed. Absent activeTier retains the established discounted default. The first normal, authorized Studio save publishes explicit tier/revision metadata; no migration is executed or required for legacy reading. An ambiguous changed revision-zero snapshot is reported rather than overwriting cached prices. Rollout must coordinate writers so obsolete code does not overwrite revisioned publications.
- **One shared transport:** the module singleton in `visionServiceCatalog.ts` owns `onSnapshot()` for that exact document. A dependency-injected controller shares cached state with consumers, defers final cleanup by one microtask for Strict Mode replay, rejects older/conflicting revisions, ignores callbacks from closed generations, and retains the last valid catalog during errors. Firebase handles normal transport recovery; an online event permits a single retry after error. There is no polling loop or per-card listener.
- **Existing state reused:** the catalog hydrates the existing PracticeStore/PracticeProvider, so homepage/carousel/details/wizard/current-rate displays consume the same service state. Public prices start empty until a catalog is available; unrelated metadata events cannot restore bundled prices. Loading/error status is exposed and shown next to pricing views. Private Studio connection handling prevents public snapshots from overwriting admin drafts and restores cached public state after disconnection.
- **Other public metadata:** the old feed subscribes only to settings/reviews. Its one-time fallback requests those resources explicitly, avoiding a redundant pricing read. Existing HTTP callers omitting the optional resource filter retain their compatibility response; they do not create another editable or persisted pricing catalog.
- **Existing operator publisher:** `publishPublicReadModels()` uses the same catalog publisher and no longer creates a services copy under publicAdministration. Its private-profile safety checks are unchanged. Its local emulator behavior was exercised by the selected Studio API regression; no operator publication command or production publication was run.

## C. Every changed/new file

| File | Change and purpose |
|---|---|
| `firestore.rules` | Narrow catalog-envelope get permission; all client writes/listing denied; obsolete publicAdministration/services pricing read removed. |
| `src/shared/publicServiceCatalog.ts` (new) | Exact path/IDs, shared safe normalization, legacy parsing, revision schema, compact price acknowledgement. No fixed payable prices. |
| `src/server/publicServiceCatalog.ts` (new) | Prepares revisioned safe publication within the existing transaction; detects no-ops and invalid revision state. |
| `src/server/adminResources.ts` | Existing Save Changes transaction validates and publishes the complete catalog atomically; stops duplicate pricing publication. |
| `src/server/publicReadModels.ts` | Existing operator read-model publisher uses the same catalog mechanism. |
| `src/services/sharedCatalogSubscription.ts` (new) | Shared cache/transport controller, cleanup, revision protection and error recovery, independently unit-testable. |
| `src/services/visionServiceCatalog.ts` | Reuses existing helper and save compatibility entry point; connects the singleton to Firestore and existing store/admin boundaries. |
| `src/services/publicSubscription.ts` | Allows a restricted resource list while preserving existing default utility behavior. |
| `src/services/adminPublic.ts` | Old feed now handles settings/reviews only; services cannot overwrite the shared catalog through HTTP fallback. |
| `src/server/adminPublic.ts` | Allowlisted optional resource filter avoids redundant pricing fallback reads; no-query compatibility remains. |
| `src/context/PracticeContext.tsx` | Mounts the shared catalog and exposes status; gates public service state against fabricated bundled fallback prices. |
| `src/App.tsx` | Small loading/error notices for pricing views; existing design/routes remain. |
| `src/server/bookingQuote.ts` (new) | Compares client acknowledgement with independently computed trusted catalog quote; typed review conflict on stale/missing acknowledgement. |
| `src/domain/bookingValidation.ts` | Bounded optional acknowledgement parsing; client money/status fields remain forbidden. |
| `src/server/bookingRequests.ts` | Checks acknowledgement before issuing a new quote; returns `catalog_changed`; excludes acknowledgement from replay digest so valid retries retain their quote. |
| `src/server/bookingRequestPolicy.ts` | Excludes the comparison hint from equivalent-request identity. |
| `src/services/studio/bookingRequests.ts` | Treats the explicit catalog-changed response as a correctable, known-unsaved outcome, preserving uncertain network retry semantics. |
| `src/components/public/BookingWizard.tsx` | Sends selected price acknowledgement; review wording and return to review on price conflict. No wizard redesign or new pricing control. |
| `src/tests/publicCatalog.test.ts` (new) | Normalization, legacy money, shared listener lifecycle/revisions, backend acknowledgement and free-service regression tests. |
| `src/tests/publicCatalogFirestore.test.ts` (new) | Focused rules/403/publication/concurrency/rollback/stable-quote tests; no Auth emulator required. |
| `src/tests/studioApi.test.ts` | Existing quote fixtures include reviewed prices; publication assertions use the single catalog. Affected tests executed through name filters; see section F. |
| `src/tests/bookingDrafts.test.ts` | Existing intake fixture includes the price acknowledgement. Affected tests executed through name filters; see section F. |
| `src/tests/epsilonSecurity.test.ts` | Existing intake fixture includes the price acknowledgement. Affected tests executed through name filters; the full security suite was not run. |
| `src/tests/firestoreRules.test.ts` | Existing old-publication assertion reflects removal of the obsolete services read. Full rules suite not run. |
| `scripts/testBookingRuntimeBrowser.ts` | Existing explicit API fixtures acknowledge actual emulator catalog tiers; script not run. |
| `docs/booking-audit/d004-public-catalog-local-implementation.md` (new) | This required implementation and verification report. |

`src/components/admin/AdminPortal.tsx` is unchanged in this task. No dependency, index, Firebase configuration, font, service amount or saved production configuration was changed.

## D. Security

Only exact-document catalog get is allowed; collection listing, arbitrary document access and every client create/update/delete—including an authenticated administrator browser—are denied. Trusted Admin SDK publication still requires the existing transaction's current administrator membership check. Root, row and pricing keys are allowlisted; server normalization also validates types, identities, complete tiers, availability agreement, amounts and size. Private customer/bookings/payment/administration data never enters the public projection. Original authentication, authorization, consent, request budget, bank evidence and idempotency controls are preserved.

Local threat review: anonymous/customer/admin direct writes and deletes remain denied; collection scans cannot enumerate other documents; extra root/row/pricing fields do not qualify as safe publication reads; publisher strips non-public data; stale writes fail the version guard; inconsistent money fails validation before writes; revision overflow fails closed. Rules access and transaction-failure assertions passed in the final focused emulator run. The read predicate checks public field boundaries; full semantic validation remains in the trusted publisher. Repeating the full semantic validator for all six rows exceeded the Firestore Rules 1,000-expression budget, so it is not duplicated in read rules. No production deployment is implied by this local rules proposal.

## E. Pricing and booking integrity

X/Y/Z are configured data, never hardcoded payable amounts. activeTier remains the sole tier selector; existing display normalization and custom rounding are preserved. Legacy persisted ₹299, for example, remains ₹299 rather than being replaced by a bundled ₹0 example. Configured free offers still enter the existing no-payment acknowledgement path.

New booking requests include a bounded acknowledgement of the selected service/currency/tier/payable/availability. It is a comparison hint, not charge authority: the backend derives money from its trusted catalog inside the booking transaction and rejects missing/stale hints with a 409 `catalog_changed` response before creating a new quote. The wizard returns to its existing review stage; another explicit Save confirms the updated displayed price. Old clients without acknowledgements must reload before creating new bookings.

Issued quotes and payment instructions continue to use their persisted pricing snapshot and payment deadline. A later catalog publication does not silently increase the amount. Existing replay/reference recovery happens before current-price validation, and acknowledgement is excluded from request/equivalence hashes so the original transaction can be recovered. Expired payment instructions remain withheld; late evidence preservation, UTR pending status, independent bank reconciliation, free-service confirmation and verified receipt accounting are unchanged. The focused emulator tests and actual HTTP intake regressions verified these boundaries, including legacy quote replay without a new acknowledgement.

## F. Final focused validation

All commands ran from this worktree; logs are in `/tmp/purva-d004-final/`. The earlier seven setup-blocked checks were rerun successfully, with an eighth real-listener/rendered-UI data-flow test added. No full repository, full rules/security, scanner or browser suite was run.

Common runner: `node_modules/.bin/tsx --test --test-concurrency=1`. Emulator runs also used `--test-timeout=90000`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8280`, `GCLOUD_PROJECT=demo-purvaphalguni`, and `METADATA_SERVER_DETECTION=none`. HTTP/auth runs additionally used `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9299` and `FIREBASE_PROJECT_ID=demo-purvaphalguni`.

| Target / additional runner arguments | Passing / failing | Duration | Environment |
|---|---:|---:|---|
| `src/tests/{publicCatalog.test.ts,servicePrice.test.tsx,visionPricing.test.ts,bookingValidation.test.ts,bookingWizard.test.ts,bookingPayment.test.ts,paymentReceipt.test.ts}` | 56 / 0 | 44.681 s | Pure/mocks and actual rendered components |
| `src/tests/publicCatalog.test.ts` after adding code-alias regression | 9 / 0 | 0.908 s | Pure/mocks; eight overlap previous row |
| `src/tests/publicCatalogFirestore.test.ts` | 8 / 0 | 24.950 s | Firestore emulator; includes actual shared SDK listener → store → public components → trusted quote |
| `--test-name-pattern='Browser administrators must publish\|central administration resources\|optimization read models\|suspended administrators cannot use legacy\|An admin can read their own verification' src/tests/firestoreRules.test.ts` | 5 / 0 | 15.376 s | Firestore emulator |
| `--test-name-pattern='Studio requires Firebase\|unpaid request intake\|manual UPI reconciliation\|legitimate free confirmations\|unified administration uses\|shared service configuration persists\|legacy administrative APIs\|confirmation honors\|selective administration' src/tests/studioApi.test.ts` | 9 / 0 | 35.717 s | Auth + Firestore emulators, actual HTTP |
| `--test-name-pattern='unpaid request intake' src/tests/studioApi.test.ts` after new stale/legacy-replay assertions | 1 / 0 | 8.061 s | Same emulators; subset of nine |
| `--test-name-pattern='legacy administrative APIs' src/tests/studioApi.test.ts` after new public resource-filter assertions | 1 / 0 | 5.013 s | Same emulators; subset of nine |
| `--test-name-pattern='draft auth\|expired drafts\|concurrent revision\|payment retries\|delayed DELETE\|booking quota\|Epsilon: atomic\|payment endpoints\|manual initialization\|customer claims\|independent matching\|free, expired' src/tests/{bookingDrafts,epsilonSecurity,customerPayments}.test.ts` | 18 / 0 | 41.427 s | Auth + Firestore emulators, actual HTTP |
| `--test-name-pattern='public browsing\|unavailable public SDK\|two interface sessions\|queued writes\|failed writes roll back\|explicit draft revision\|shared validators' src/tests/{trafficOptimization,unifiedAdmin}.test.ts` | 7 / 0 | 2.082 s | Mocks/pure |

**104 distinct passing tests, zero unresolved failures.** Subset reruns are not counted twice. Initial validation exposed and corrected the rules expression-budget problem, private normalization changing unchanged records, and free-service fixtures carrying the wrong service acknowledgement. Established service-code aliases were retained and tested. A fixture-reuse `uid-already-exists` setup failure was resolved by resetting only the task-owned disposable demo emulators; the clean run passed.

Emulator startup: cached Firestore jar v1.19.8, Java 21, `-Xms48m -Xmx256m -XX:ActiveProcessorCount=2 -Djava.net.preferIPv4Stack=true`, loopback port 8280; bounded readiness probe responded after 13.82 s. Auth-only cached Firebase CLI 14.23.0 used loopback port 9299. No new dependency was installed. Both task-owned emulators were stopped and ports checked closed before static/build verification.

- `GOMEMLIMIT=512MiB GOMAXPROCS=2 npm run lint` (`tsc --noEmit`): passed, 21.47 s.
- `npm run build`: passed, 21.59 s wall time. Existing extensionless config/runtime font path/chunk-size warnings remain.
- `npm run build:studio`: passed, 20.14 s wall time; existing chunk-size warnings remain.
- `git diff --check`: passed before staging; repeated before commit.

Deliberately deferred: full browser/real-device acceptance, unrelated broad suites, and authorized inspection of deployed rules/data/App Check/project configuration to establish the live 403 cause. None is represented as newly passed. Current local security, transaction, rendered pricing and HTTP quote checks have executed successfully; no production intervention is needed to commit this local implementation.

## G. Git / operational boundary

The only commit permitted by this validation task is a local D-004 commit on `integration/booking-vision-reconciliation`. The final response records its SHA and final status. Dependency symlinks `node_modules` and `tools/browser/node_modules` remain untracked and are excluded. No generated build artifacts, logs or credentials are included.

VISION remains `01f1a94d25d817cb1f6e64adce9d9f15223a6ac3`; main and J.A.R.V.I.S remain `5b2d987dce5f89f95c64b38c0c035c4ea9025bd9`. No push, merge/rebase, PR, deployment or production Firebase operation occurred.
