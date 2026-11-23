# Project PurvaPhalguni status

Last reviewed locally on `VISION`. This handover distinguishes local verification from production deployment: no Firebase, Render, Cloudflare, or other production infrastructure was deployed or edited.

## Executive summary

This changeset isolates legacy fixtures from release artifacts, removes unreachable prototype API services, standardizes active service names, and completes the receipt subsystem naming migration without changing persisted receipt contracts. It also moves active consultation workflows to trusted server routes, prevents local UI state from claiming a confirmed administrative save, and removes development terminology from public-facing components.

The public and Studio release builds exclude the fixture accounts, fixture credential material, synthetic fixture IDs, and mock-payment markers scanned by the release-artifact check.

## Completed tasks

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

## Verified changes

- `npm run lint` completed successfully after the final source changes.
- `npm run test:all` completed successfully before the final public-only accessibility changes: 424 application tests, 53 security tests, and 121 Firestore rules tests passed.
- A final all-suite rerun reached a resource-sensitive 35-second development-launcher timeout and the previous affirmation-label assertion. The assertion was updated for the WCAG fix; its clean focused rerun passed all 22 relevant development-launcher, Render, and affirmation tests. The final all-suite result is therefore recorded as partially rerun rather than claimed as a clean repeat.
- Focused Studio administration and phase-four suite: 28 tests passed.
- `npm run test:pepperpotts`: 29 package/cryptographic tests and 7 route/UI tests passed.
- `npm run build` completed successfully after the final public UI changes.
- Studio release build (`npm run build:studio -- --mode release` with safe Firebase public configuration) completed successfully before the final public-only UI changes. The final UI edits do not affect Studio source.
- `npm run test:public:browser` completed using a temporary external Playwright toolchain: 11 checks passed, with 0 functional failures and 0 accessibility/layout findings.
- Release-artifact scan inspected 119 public and Studio JavaScript, HTML, and JSON outputs. It found 0 fixture-account email matches, 0 fixture credential hash/salt matches, 0 synthetic fixture record ID matches, and 0 mock payment marker matches.

## Pending tasks

### Production configuration and manual verification

- Add the preferred receipt variables to Render or the applicable server environment using the documented migration order. This requires access to protected values and must preserve all old token-key versions during the transition.
- Verify signed-receipt issuance and historical receipt verification in a non-production environment with real protected signing keys and certificates. Issuance must stay disabled until explicitly approved.
- Confirm that Cloudflare continues routing existing `/api/pepperpotts/verify` traffic if signed receipt verification is activated. Do not rename that route until aliases and historical QR URLs have been tested.
- Verify the deployed Studio Firebase configuration uses production Firebase settings and does not set local emulator hosts. Release artifact scanning found no emulator host or demo-project marker.
- Run release-environment smoke tests against the deployed backend after the configuration migration. This local changeset intentionally did not contact external infrastructure.

### Product and architecture follow-up

- `PracticeStore` remains a local presentation/cache coordinator for legacy surfaces. New portal actions must use a trusted Firebase or server route before presenting a successful save.
- The local astrology calculation provider still describes itself as a local prototype and states that an external JHora API is not connected. Confirm the intended production chart-engine contract before changing public capability wording.
- The release builds retain the Vite chunk-size warning for large Firebase and Studio chunks. This is a performance follow-up, not a failed build.
- Review historical documentation containing Pepperpotts terminology. Retain references that explain compatibility or past operational behavior; update only documents that present it as the current production-facing name.

## Known issues and risks

- Browser tests require Playwright and `axe-core`, which are not repository dependencies in this checkout. The test was run from a temporary directory without changing `package.json`, lockfiles, or the repository. Make these explicit development dependencies if repeatability in clean environments is required.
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
5. Add Playwright and `axe-core` to the reproducible development toolchain, then reduce the Vite bundle-size warnings through deliberate code splitting.

## Git commit and synchronization details

- Working branch: `VISION`.
- Remote target: `origin/VISION`.
- Base before this changeset: `0763edcfb940afe006f1866afdd9f9e66117ebe4`.
- Local commit SHA: `37c405d` (`refactor: isolate release fixtures and standardize receipts`).
- Push verification is recorded here after final push.
- Excluded from the commit: the pre-existing untracked `.agents/` directory and `skills-lock.json`, temporary test tooling under `/tmp`, build outputs, and generated browser-audit evidence.
