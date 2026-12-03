# Clean Code Merge Readiness

Date: 2026-11-23

## Branch and comparison

- Working branch: `clean-code`.
- Starting commit for this regression pass: `c87cccdefd9c822ab392b0b4509374e4db769032`. The final verification commit is the `clean-code` HEAD containing this report.
- `origin/VISION`: `1b834a2450dd9fe87a50277e1785f4a830830c18`; the merge base is `origin/VISION`.
- The starting commit was six commits ahead and zero commits behind `origin/VISION` after fetching remote references.
- The previous READY assessment was superseded by a manually observed public pricing regression. This pass changes the catalog-to-React handoff, the Sixfold presentation fallback, focused tests, and this report.
- No changes were made to `VISION`, `J.A.R.V.I.S`, `main`, `public/`, `.agents/`, or `skills-lock.json`.

## Cleanup and performance work already on the branch

- Removed obsolete booking-audit screenshots outside `public/` and reconciled their manifests and audit documentation.
- Removed confirmed dead components and unused dependencies, and moved the public About feature and Studio workspace into their feature modules.
- Deferred public catalog/settings subscriptions by 350 ms and homepage auth restoration by 1.5 seconds. Login, protected routes, and booking still start auth restoration immediately.
- Preserved Observatory's independent two-second activation, immediate relevant-scroll/hash activation, and sequential chart module loading.
- Deferred Studio workspace code until the authorization gate returns an authorized user. Session, membership, administrator permission, and revocation checks remain on the gate path.
- The performance report previously counted HTML modulepreloads but missed Firebase's static ESM import from the public entry. This pass moved the settings-only Studio API import to the settings-save action and corrected that measurement. The public entry now excludes Firebase from its static dependency graph; Firebase remains available to deferred data/auth features.
- Detailed historical and current bundle measurements are in [PERFORMANCE_OPTIMIZATION_REPORT.md](PERFORMANCE_OPTIMIZATION_REPORT.md).

## Daily Affirmation findings and fixes

- The accessibility test expected no `aria-label` and the obsolete phrase “Your Daily Affirmation”. The component already provided the named “Reveal your Affirmation of the Day” button, visible current copy, and a polite status region after reveal. The test now checks that existing accessibility contract.
- `dailyAffirmation()` randomized again on each call when browser storage was absent, so it did not guarantee a stable affirmation throughout an IST day. It now retains the selected text in memory for the current affirmation day while preserving storage persistence and the 04:00 IST rollover.
- The test now checks the exact 04:00 IST boundary, time remaining before/at rollover, stable selection during a day, and a different deterministic selection after rollover without browser storage.

## Public Services and pricing regression

- Manual testing reported “Service prices are temporarily unavailable” and missing six-card gallery content. The configured live `publicCatalog/vision` document was independently read and parsed successfully: it contains six valid services and their published prices. This ruled out a missing publication in that environment.
- Confirmed root cause: `subscribeVisionCatalog` hydrated `PracticeStore` before invoking the provider's catalog callback. The synchronous store notification ran `refreshState` while `catalogServicesRef.current` was still null, setting `services` to an empty array. The later callback updated only the ref and status. No subsequent store notification was guaranteed, so the empty Services UI persisted.
- `PracticeContext.tsx` now commits each ready catalog snapshot to React `services` state directly. It starts with an empty service array rather than showing bundled demo prices before authority is established, and clears payable prices during loading or transport failure. Store refreshes use the current catalog status and snapshot.
- `SixfoldJourney.tsx` now keeps the six stable presentation cards from existing bundled identities, artwork and descriptions. A card uses Studio-published data only when a matching ready catalog record exists. Without it the card shows “Price temporarily unavailable” and cannot book; navigation and carousel behavior remain available. The card keys and count stay stable as live prices arrive. No payment, quote, rule, Firebase initialization, or `public/` file changed.

## Automated validation

### Emulator startup resolution

- Node.js: 24.21.0; Java: OpenJDK 21.0.12.1. The configured Auth and Firestore ports (`127.0.0.1:9099` and `127.0.0.1:8080`) were free.
- The original `test:all` pin, Firebase CLI 14.23.0, requested Firestore Emulator 1.19.8. That binary was absent from the cache; the existing cache contained `cloud-firestore-emulator-v1.22.0.jar` (136,707,194 bytes). The earlier stall occurred while the pinned CLI attempted to download its uncached version. CLI 14.23.0 also ignored `FIRESTORE_EMULATOR_VERSION=1.22.0` and still requested 1.19.8. Java, port binding, and test environment assertions were not the cause.
- `test:all` now pins Firebase CLI 15.34.1, matching the cached Firestore emulator version. The Auth emulator is served by the CLI. Both emulators started successfully and shut down cleanly; `emulators:exec` supplied `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, and the demo project.

### Test results

- Previously blocked `customerPayments.test.ts`: 6 passed, 0 failed.
- Full repository command: `npm run test:all` — exited 0 using the updated CLI pin, with no emulator-version override.
- `npm test`: 422 passed, 0 failed. This includes Firebase Auth integration, booking draft/payment persistence, Studio API persistence, and the full application test list.
- The `npm test` script's `test:security` stage: 53 passed, 0 failed.
- `npm run test:rules`: 121 passed, 0 failed.
- Previously run Daily Affirmation/RenderWake tests: 13 passed, 0 failed. Focused public navigation/traffic and Studio navigation/PWA/access tests: 44 passed, 0 failed.
- `npm run lint` (`tsc --noEmit`): passed.
- `git diff --check`: passed.

## Builds and performance regression checks

- Current public build output: 23,813,040 bytes. Current Studio output: 1,458,704 bytes. The earlier 23,812,782-byte public figure was measured before this carousel fix.
- Public initial JavaScript, computed from the HTML entry, modulepreloads, and static ESM graph: 394,025 bytes (123,495 gzip), across seven JS assets. The 581,290-byte Firebase chunk is not statically reachable from the homepage entry.
- Public initial CSS including the existing font stylesheet: 181,229 bytes (28,728 gzip). Studio initial JS: 808,364 bytes (243,701 gzip); Studio initial CSS: 229,891 bytes (112,597 gzip).
- HTTP preview smoke check: public index and all nine referenced JS/CSS assets returned HTTP 200; Studio index and both referenced assets returned HTTP 200. This verified document and asset serving, not rendered interactions.
- Public and Studio builds passed after this fix. The public build took 43.26 seconds while other checks were active; the prior isolated build times were 15.98 and 15.08 seconds. Builds retain the existing Vite extensionless config-import warnings and the Firebase chunk advisory above 500 kB; the Firebase chunk remains out of the public homepage's static entry graph.
- Source review confirmed the 350 ms public-data start, 1.5 s homepage auth delay, immediate auth on protected/booking routes, Observatory two-second and scroll/hash activation, and Studio authorization-before-workspace rendering. Existing focused navigation, PWA, server-auth authorization, and public-data tests passed.

## Browser checks, warnings, and risks

- A Chromium check against the local public development server rendered the configured live six-service Firestore publication after asynchronous startup. A subsequent check against the production preview verified six prices and an active booking action in the homepage carousel, plus six prices in Services view. With Firestore requests blocked in a fresh browser context, all six cards remained visible, showed “Price temporarily unavailable”, exposed no booking action, and responded to autoplay, wheel navigation, dragging, and swiping. This is an automated browser check, not a complete manual acceptance pass.
- This regression pass ran `npx tsx --test src/tests/servicePrice.test.tsx src/tests/publicCatalog.test.ts src/tests/servicePricing.test.ts`: 31 passed, 0 failed. New cases cover six offline cards, absence of fabricated prices and booking actions, and the ready publication rendering active price and booking eligibility. `npx tsx --test src/tests/publicCatalog.test.ts src/tests/servicePricing.test.ts src/tests/servicePrice.test.tsx src/tests/bookingPayment.test.ts` also passed: 36 passed, 0 failed.
- `FIREBASE_CLI_DISABLE_UPDATE_CHECK=1 CI=true timeout 360s firebase emulators:exec --only auth,firestore --project demo-purvaphalguni "npx tsx --test --test-concurrency=1 --test-timeout=120000 src/tests/publicCatalogFirestore.test.ts"`: 8 passed, 0 failed. It covered anonymous catalog reads, Studio publication, revision updates, subscription cleanup, stale quote rejection, and preservation of issued quote amounts. An earlier 180-second attempt was interrupted during test execution and is not counted as a pass.
- `npm run lint`, `npm run build`, `npm run build:studio`, and `git diff --check` passed. The new browser regression script passed against the production preview. No file under `public/` changed.
- Public and Studio builds retain Vite config-loader warnings about extensionless imports. The public Firebase vendor chunk remains above Vite's 500 kB advisory threshold, but it is excluded from the homepage's static entry graph. These are non-blocking warnings.
- Emulator-backed Auth, booking/payment persistence, Studio persistence, and Firestore rules checks passed. The Firestore rules runner emits expected permission-denied logs for negative authorization assertions; the test result is 121 passed, 0 failed.
- Comprehensive integration/security and manual browser acceptance remain deferred to J.A.R.V.I.S.

## Verdict

The public pricing regression and offline six-card behavior are resolved in source, component tests, emulator publication tests, and Chromium checks. Previously completed full Auth, booking/payment persistence, and Firestore rules suites remain valid because this pass did not change those modules. Manual browser acceptance remains deferred to J.A.R.V.I.S.

READY FOR MERGE INTO VISION
