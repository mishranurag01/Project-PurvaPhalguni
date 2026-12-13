# Project PurvaPhalguni status

This handover distinguishes local verification from production deployment: no Firebase, Render, Cloudflare, or other production infrastructure was deployed or edited.

## Pre-production remediation (2026-12-13)

On branch `pre-production` (baseline `d9c584f`), release builds now resolve the
public Firebase Web config from build-time variables and fail closed if a
production build still points at the development project; `pre-production` and
`production` pushes are covered by the validation and coordinated-verification
workflows. Dependencies audit clean. The production backend, live booking
acceptance, payment calls and production restore remain owner-gated and were not
performed. Full evidence and residual risks:
`docs/PRE_PRODUCTION_REMEDIATION_2026-12-13.md`; owner steps:
`docs/OWNER_HANDOFF.md`.

Final pass on the same branch: `npm run test:all` is green (688 tests, 0
failures) once the sandbox proxy is out of the way (`NO_PROXY` note in
`docs/TESTING_GUIDE.md`), `npm run lint`, the release build and the Studio build
pass, and a build without release config still fails closed. The only red run is
`npm test` on its own, which stops in the emulator-gated suites by design.
In-browser rendering was checked against the production bundle at phone, tablet
and desktop widths with no layout or serious accessibility findings. The managed
dev preview stays blank through the workspace proxy by design: the development
server binds loopback and denies unknown Host headers, so preview from a phone
needs the production server or an explicit `DEV_REMOTE` allowlist. Details in the
remediation record.

Readiness report for handover: `reports/PRODUCTION_READINESS_2026-12-13.html`
(print to PDF). It separates code-complete work from owner-gated launch items.
The last browser pass in it ran against the production bundle at 1440×900 and
dismissed the first-visit notice before navigating — that notice is modal and
locks the page until dismissed, which is why earlier automated clicks on the
header failed; it is intended behaviour, not a defect. Verdict: code complete,
live launch still blocked on the production Firebase project, hosting runtime
and owner acceptance.

## Latest completion review

- Affiliate bulletins and payouts load through authorized Firebase reads (`src/server/affiliatePortal.ts`, `src/services/affiliatePortalService.ts`) instead of the in-memory `PracticeStore` view. Affiliates receive only bulletins addressed to them and only their own payout records; acknowledgement writes are persisted per affiliate.
- Receipt verification no longer depends on issuance signing credentials; issuance keeps its own fail-closed gate.
- The public browser CI audit now fails the job directly; `continue-on-error` was removed. Failure evidence is still uploaded with `if: always()`.
- Receipt package installation is included in CI and local setup. CI runs on `VISION` pushes as well as feature branches.
- Current signed-receipt guides describe the mounted routes, configuration aliases, fail-closed issuance, and compatibility requirements. Historical integration inventory is explicitly retained as historical.
- The public browser audit resolves its isolated, locked dependencies from `tools/browser`. Shared administration CSS is imported by the public entry point so coordinated release verification succeeds.
- `firebase-applet-config.json` is Firebase browser configuration, not a service-account private key. The client API key now comes from `VITE_FIREBASE_API_KEY` (see `.env.example`) instead of the repository; production builds fail closed without it. Live API restrictions, Security Rules deployment, and App Check coverage were not verified.
- Fresh completion checks: TypeScript (`npm run lint`), public and Studio production-mode builds, coordinated artifact verification, supply-chain checks, supply-chain tests, receipt package/integration tests, and receipt environment/distributed limiter tests passed.
- The first fresh full-suite attempt could not start because an orphaned Firestore emulator occupied port 8080. That process was stopped; the clean `npm run test:all` rerun passed with exit code 0: 424 application tests, 53 security tests, and 121 Firestore-rule tests, all with zero failures.
- The standalone public browser audit could not start because the isolated Playwright dependency is not installed locally. CI already installs the locked browser toolchain. No local standalone audit success is claimed.
- Managed preview does not recognize the custom root development command. Authenticated or deployed end-to-end scenarios are not verified by local release builds.

## Executive summary

This changeset isolates legacy fixtures from release artifacts, removes unreachable prototype API services, standardizes active service names, and completes the receipt subsystem naming migration without changing persisted receipt contracts. It also moves active consultation workflows to trusted server routes, prevents local UI state from claiming a confirmed administrative save, and removes development terminology from public-facing components.

The public and Studio release builds exclude the fixture accounts, fixture credential material, synthetic fixture IDs, and mock-payment markers scanned by the release-artifact check.

## Completed tasks

### Consolidated structural-audit cleanup

- Affiliate portal bulletins and payouts are served by `src/server/affiliatePortal.ts` from Firestore (`bulletins`, `payouts` collections) behind authenticated, role-checked routes; affiliates receive only bulletins targeted at them and only their own payout records, and acknowledgement writes are persisted per affiliate.
- `src/services/affiliatePortalService.ts` replaces the `PracticeStore.getBulletins()` / `PracticeStore.getPayouts()` read path, so data survives refresh and restarts instead of living in memory.
- Affiliate clients, bookings and notes remain on the prototype store and are out of this scope.
- The receipt verification route resolves tokens without requiring issuance signing credentials; revocation status and rate limiting still apply. Issuance stays disabled unless explicitly enabled.
- Receipt signing/verification documentation and the integration map were corrected (`docs/RECEIPT_SIGNING_MIGRATION.md`, `docs/P5-RECEIPTS-INTEGRATION-MAP.md`, `docs/receipts/receipts-readme.md`).
- README technology description corrected to the actual stack.

### Release fixture isolation and catalog safety

- Added release-only empty `PracticeStore` defaults and Vite aliases for public production and Studio release builds.
- Kept `demoData.ts` for development, emulator, browser, and unit fixtures only.
- Replaced `DEMO_SERVICES` fallback in the administration resource reader with the validated published `publicCatalog/vision` record. Missing or invalid published catalog data now returns a 503 response rather than fictional service records.
- Retained only price-free local presentation metadata for the six-card public services fallback.
- Renamed the active public services component to `ServicesSection`; retained the historical `#sixfold-journey` anchor for inbound-link compatibility.

### Prototype service audit

- Removed the unreachable prototype API barrel, client, and 13 domain service modules under `src/services/api/` after repository-wide consumer searches.
- Moved the active Firebase authentication module to `identityAccessService.ts` and renamed its production export to `IdentityAccessService`.
- Added `consultationRecordsService.ts` for authorized practitioner note and summary operations.
- Updated the practitioner portal to load assigned clients, bookings, notes, and summaries from trusted endpoints. It no longer creates invented bookings, note IDs, summary IDs, or chart prose.
- Updated the client portal to load shared summaries from the trusted route and show failures rather than treating unavailable data as an empty successful result.
- Prevented local-only booking delivery, payout, practitioner management, and permission paths from reporting confirmation before the administration service confirms the write.
- Removed the permanent-purge UI option because the trusted endpoint deactivates access and preserves existing records.

### Receipt subsystem migration

- Renamed server modules and factories to receipt terminology: issuance, verification, signing, and rate limiting services.
- Added receipt environment parsing that accepts the preferred `RECEIPT_*` variables and legacy `PEPPERPOTTS_*` aliases only when both values agree; conflicting values fail closed.
- Added the environment migration guide in `docs/RECEIPT_SIGNING_MIGRATION.md`.
- Renamed the active acknowledgement UI module to `ReceiptAcknowledgementActions` and receipt-focused internal symbols.
- Kept externally bound compatibility identifiers unchanged: receipt URLs, QR verification paths, token formats, collection names, persisted references, and package APIs.
- Receipt issuance remains disabled unless an operator explicitly enables it.

### Public UI and browser quality

- Removed demo watermark language from the reviews section so approved published reviews are not labeled as fictitious.
- Corrected the browser audit's consent-dialog timing and current control labels.
- Corrected public contrast and accessible-name issues found by the audit.

## Verification record

The latest completion review above is the current local result. Older imported handover counts and browser results are not a fresh verification of this workspace. Public and Studio builds use production mode for artifact checks; no deployment is implied. Large-chunk warnings remain.

## Pending tasks

### Production configuration and manual verification

- Add the preferred receipt variables to Render or the applicable server environment using the documented migration order. This requires access to protected values and must preserve all old token-key versions during the transition.
- Verify signed-receipt issuance and historical receipt verification in a non-production environment with real protected signing keys and certificates. Issuance must stay disabled until explicitly approved.
- Confirm that Cloudflare forwards `/api/receipt/verify` to the Node service if signed receipt verification is activated. The former path is not served and has no redirect, so historical QR URLs must be retested or redirected before any printed code is relied on.
- Verify the deployed Studio Firebase configuration uses production Firebase settings and does not set local emulator hosts. Release artifact scanning found no emulator host or demo-project marker.
- Run release-environment smoke tests against the deployed backend after the configuration migration. This local changeset intentionally did not contact external infrastructure.

### Product and architecture follow-up

- `PracticeStore` remains a local presentation/cache coordinator for legacy surfaces. New portal actions must use a trusted Firebase or server route before presenting a successful save.
- The local astrology calculation provider still describes itself as a local prototype and states that an external JHora API is not connected. Confirm the intended production chart-engine contract before changing public capability wording.
- The release builds retain the Vite chunk-size warning for large Firebase and Studio chunks. This is a performance follow-up, not a failed build.
- Naming cleanup complete: application source, packages, routes, tests and current documentation use receipt terminology; persisted identifiers (collections, token AAD prefix, `PEPPERPOTTS_*` aliases) remain as documented compatibility values, and dated audit reports keep the names they recorded.

## Known issues and risks

- Browser tools already have a separate locked manifest at `tools/browser/package.json`. The public audit resolves Playwright and `axe-core` from that manifest by default, while preserving explicit path overrides. CI installs this toolchain separately from application dependencies. The fresh local audit attempt failed at dependency resolution before running checks; no standalone browser or axe audit pass is claimed.
- The final browser audit writes its evidence to `/tmp/phase6-artifacts/public-audit.json`; it is not part of the repository or commit.
- Existing developer-only fixture files still contain test accounts and synthetic records. They are intentionally retained for local/emulator tests and are excluded from verified release bundles.
- Receipt route and storage compatibility is intentionally preserved under the historical route and collection names. This is required for issued QR URLs, tokens, and persisted records.

## Backend and infrastructure checklist

- [x] Server-side catalog fallback fails closed when publication data is unavailable.
- [x] Manual UPI and revisioned pricing tests passed locally.
- [x] Unauthorized Firestore write tests passed locally.
- [x] Receipt environment conflicts fail closed in local tests.
- [x] Receipt issuance remains disabled by default.
- [ ] Configure `RECEIPT_*` protected variables in the server environment.
- [ ] Validate protected certificate, signing key, token-key history, verification origin, and trusted-proxy settings outside production first.
- [ ] Verify Render runtime and Cloudflare route behavior after an approved configuration change.
- [ ] Run post-deploy booking, payment, Studio publishing, and historical receipt smoke tests.

## Recommended next-phase roadmap

1. Review and apply the receipt environment migration in a staging environment while issuance remains disabled.
2. Perform a controlled receipt compatibility test using an existing issued token and QR URL.
3. Confirm deployed Studio and public catalog behavior with authorized production accounts.
4. Replace any remaining local-only `PracticeStore` workflow only when its trusted backend contract is designed, authorized, and tested.
5. Run the existing isolated browser audit in its supported CI environment, resolve any functional/accessibility failures it reports, configure a managed preview for the custom server, and reduce Vite bundle-size warnings through deliberate code splitting.

## Git commit and synchronization details

- Working branch: `pre-production`; protected branches (`master`, `production`) are
  not touched.
- Remote: `origin` → https://github.com/mishranurag01/Project-PurvaPhalguni.git.
- Commits on this branch: `f1535d3` (release config separated from the
  development project) and `791b13d` (verification workflows gate
  `pre-production`/`production`). Documentation and the Firebase config comment
  follow in the next commit.
- No deployment, pull request or production configuration change was performed
  from this workspace; deployment stays manual.
- Build output, emulator logs, and temporary audit evidence are not source
  deliverables.
