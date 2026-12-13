# Pre-production branch audit — 2026-12-13

## Audit identity and scope

- Repository: `mishranurag01/Project-PurvaPhalguni`
- Audited branch: `pre-production`
- Baseline: created directly from `production` at commit `c58ebb4bb790ac1102583a95cd0f9b2b43ba1b22`.
- Production branch was not modified by this audit.
- Audit method: GitHub repository source inspection, package/test manifest review, security and release reports, deployment configuration review, workflow review, and open GitHub issue review.
- This is a broad source/configuration audit, **not a claim of 100% runtime verification**. No private cloud console, live Firestore data, Render service, Cloudflare account, DNS, Firebase IAM, secret values, real payment, or production device was accessed. A true production certification requires those external checks after owner-managed backend setup.

## Executive verdict

**NOT READY FOR LIVE PRODUCTION.** The source has substantial security controls and a working CI/release foundation, but critical business workflows, data-governance controls, production runtime configuration, and end-to-end operational evidence remain incomplete or unverified.

The current branch is a valid engineering baseline for remediation. It must remain isolated on `pre-production`; do not merge to `production` or deploy as part of this work.

## Confirmed positive controls

1. **Repository baseline and CI**
   - The coordinated verification workflow uses SHA-pinned GitHub Actions, Node 24 and Java 21; it runs supply-chain checks, admin builds/tests, migration checks, release verification, fixture-only staging artifact compilation, and browser acceptance.
   - A successful GitHub Actions run named `Validate PurvaPhalguni` was visible for the audited production head. This does not substitute for the coordinated release candidate or live acceptance.
   - The coordinated workflow's push filter currently covers `VISION`, `feature/**`, and `fix/**`, but not `production` or `pre-production`. Its production candidate job is manual-dispatch only.

2. **Firestore security posture**
   - `firestore.rules` has a global deny-by-default catch-all, trusted-server-only writes for many sensitive/publication records, explicit active-membership checks, and role/assignment/consent checks for client/practitioner access.
   - Browser writes to booking/payment operational records are intentionally denied; privileged booking operations use trusted server code.
   - `isValidBooking(data)` is defined but unused. Do not call it from an allow rule merely to silence a compiler warning; first verify the intended data path. If bookings are server-only writes, remove the dead helper and its stale tests/docs only if safe and consistent with current schema.
   - Rules and emulator tests provide useful local assurance, but do not prove the rules deployed to the intended Firebase project or effective IAM.

3. **API ingress**
   - `src/server/app.ts` sets security headers, strict configured-origin CORS, bounded JSON/form parsing, request budgets, and mounts separate booking, Studio, affiliate, receipt and other routers.
   - `deploy/production/apiProxy.ts` implements a fixed HTTPS Render-origin proxy for `/api/*`, strips cookies and spoofed forwarding headers, forwards Firebase Authorization, rejects redirects/non-JSON unexpected content, bounds bodies, and disables caching.
   - `functions/api/[[path]].ts` delegates to that proxy. The proxy has regression tests.
   - These are source controls only; actual Pages Function deployment and Render reachability are unverified.

4. **Backup implementation**
   - Firestore backup code requires explicit project, service identity, encryption key and B2 configuration. GitHub workflow is gated by `PRODUCTION_FIREBASE_BACKUPS_ENABLED == 'true'`; it rejects the known development project.
   - The backup workflow is not proof that secrets/variables exist, the scheduled job has run, the backup can decrypt, or a restore has succeeded against an isolated target.
   - Backup data lifecycle, retention, restore and owner transfer remain operational gates.

5. **Payment safety**
   - Payment gateway and receipt issuance have separate feature gates and server-side verification boundaries.
   - The legacy `POST /api/bookings` route deliberately returns 503 in production/live-backend mode; this is fail-closed, not a completed booking checkout.
   - Manual UPI review, sandbox provider acceptance, webhook reconciliation and the complete customer booking lifecycle must be verified end-to-end before accepting money.

## Critical and high-priority gaps

### P0 — launch blockers

**A. Production backend/runtime is not established**
- `docs/HOSTING_RUNTIME_ASSESSMENT.md` states no confirmed production Express/Firebase Admin runtime, API URL, scheduler, or verified Studio host.
- `docs/PRODUCTION_RENDER_SETUP.md` describes a separate Render Node service and Pages proxy configuration, but is a setup guide, not evidence of a created/healthy service.
- Render Free sleeping behavior is unsuitable for reliable production booking/payment APIs. Production requires an owner-approved always-on/appropriate runtime, health/monitoring, restart policy and routing.
- Owner will perform Render/backend account setup and environment variables after code remediation. Code agent must provide exact variable names, validation and runbook, but must not create resources or require secrets in Git.

**B. Firebase project alignment needs explicit resolution**
- The repository's tracked `firebase-applet-config.json` currently names `purvaphalguni092`.
- The owner's intended new Firebase production project is `purvaphalguni-production`; the older `purvaphalguni092` is development/testing.
- `src/tests/firebaseAdminConfig.test.ts` verifies that production requires explicit `FIREBASE_PROJECT_ID`, but its positive sample still uses the old project ID; that test is a generic config-unit test, not production project approval.
- The production build must use the intended public Firebase web config through approved build-time configuration, and the backend must independently use the same intended project through protected runtime config. Do not put private service-account material in tracked files or frontend variables.
- Verify all build paths (public website, Studio, Render API, Worker) and ensure staging/test project IDs cannot leak into production artifacts. Do not change Firebase data, Auth users, IAM, billing, rules or indexes.

**C. Booking and payment are not launch-ready**
- `src/server/bookingRequests.ts` supports an `unpaid_request` intake behind `STUDIO_BACKEND_ENABLED=true`, but its comment explicitly says it does not establish payment or availability. It derives Firebase identity, checks verified email, consent and active profile, and uses Firestore transactions/idempotency.
- The legacy booking endpoint is intentionally fail-closed in production (503).
- GitHub Issue #21 remains open and explicitly says trusted manual UPI approval, immutable audit, duplicate UTR prevention, server-derived price, slot and consent validation are unfinished.
- Issue #46 records the production backend host as a launch blocker.
- Payment routes, booking drafts, slot locking, service acceptance, refunds and Cashfree Worker must be audited together for state-machine consistency, transaction idempotency, replay protection, amount/currency correctness and authorization.
- Keep Razorpay disabled. Do not enable live Cashfree, webhook processing, payment capture, UPI account IDs or live checkout. Sandbox-only tests are allowed.

**D. Personal-data retention/erasure is a critical blocker**
- Open Issue #63 documents no proven end-to-end retention/erasure system across Auth, Firestore, logs, processors and backups; administrative audit retention and backup expiry/restore interactions remain unverified.
- Do not implement a blanket 365-day delete or arbitrary permanent retention. Build a data inventory, record classes, configurable policy model, dry-run/reporting, approval/audit trail, retry-safe deletion/anonymization workflow and tests. Actual retention periods/legal applicability require owner/legal approval before destructive execution.
- Never run deletion against production data as part of code QA. Tests must use synthetic emulator fixtures and a disposable isolated environment.
- Privacy Policy and consent language must match actual controls; do not claim compliance merely because documentation says so.

**E. Privacy and client-record completeness**
- Open Issue #73 requires metadata-only Firestore inventory and a canonical client lifecycle/data model across profile, birth details, booking, consultation, medical assessment, reports, service-specific records, consent, communication and audit relationships.
- The application handles potentially sensitive birth and health/clinical data. Minimize collection, segregate public projections, enforce per-client/practitioner/admin access, and prevent sensitive content from appearing in logs, notifications, analytics or public records.
- No production records should be exported, enumerated or mutated during this source-only audit.

### P1 — functional/release blockers

**F. UI/service catalog and booking journey**
- Open Issue #29 reports pricing synchronization, zero-price handling, original-price strikethrough and service lock/unlock inconsistencies. Verify the current source and tests before treating each as still present.
- Firestore `publicCatalog/vision` is intended as authoritative pricing/catalog data; do not introduce hardcoded prices or silently substitute defaults. Preserve exact current business prices and archived/locked services unless owner-approved catalog data says otherwise.
- Open Issue #24 requests verified birth-place selection (typed query must be selected from suggestions; store coordinates/timezone; changing text invalidates selection) for JHora chart accuracy. Verify current implementation; do not silently use visitor location or invent a provider/API key.
- Booking wizard has been reported unusable in prior owner testing. Reproduce all fields, draft save/resume/expiry, service catalog, authentication, consent, slot selection, payment state and retry/error handling. Do not report the flow ready based only on unit tests.

**G. Legacy prototype/session-backed paths**
- `docs/HOSTING_RUNTIME_ASSESSMENT.md` and `PROJECT_STATUS.md` acknowledge mixed Firebase and in-memory `PracticeStore` paths for some client/affiliate/admin surfaces.
- Inventory every visible action that claims to save, book, pay, confirm, message, issue, refund, publish or change permissions. A success toast/state must correspond to a persisted trusted backend mutation; otherwise mark the action unavailable/read-only or implement the proper route.
- Do not silently replace the existing product design or remove functionality. Keep the six-service horizontal carousel/autoplay, pricing policy, brand style and content.

**H. CI and release candidate**
- Add `production` and `pre-production` to the correct verification workflow trigger (or an equivalent explicit PR/push policy) while ensuring pushes cannot deploy.
- Keep production release artifact generation separate from deployment. Manual release candidate generation may be retained, but branch tests must run on pre-production.
- Ensure Pages Function routes are packaged in the intended Cloudflare deployment workflow; prevent legacy static-only workflows from publishing an incomplete frontend.
- A fixture build with `--fixture` is build-only and cannot be described as a real production-configured release.
- Verify release metadata, Firebase config provenance, API origin injection, CSP/security headers, source maps, noindex/robots policy, caching and artifact credential scans.

**I. Backups and disaster recovery**
- Verify encrypted backup file format, integrity/authenticity, key versioning, object naming, B2 endpoint/bucket configuration, lifecycle/retention and failure alerts.
- Add isolated emulator restore tests and a documented restore drill/runbook; never restore over production in automated tests.
- Ensure backup workflow is scheduled, protected and auditable once the owner configures secrets; do not activate it by guessing repository variables.
- Owner still needs to configure/verify actual GitHub Actions variables/secrets, B2 credentials and backup restore.

### P2 — hardening and maintainability

**J. Security and dependency maintenance**
- The 2026-11-23 security report says earlier findings H-01, M-01..M-03 and L-01..L-03 were resolved locally; it records one LOW `fast-xml-parser` advisory (GHSA-474x-hrwr-fgx4 / CVE-2026-126066) via `firebase-admin` dependency and intentionally did not change lockfiles.
- Re-run current root and browser dependency audits on pre-production; assess safe patched versions and update lockfiles with regression tests if compatible.
- Run Gitleaks/Semgrep/Trivy/supply-chain checks. Distinguish public Firebase client configuration and synthetic test fixtures from private credentials. Do not put scanner suppressions around genuine secrets.
- Review CSP, headers, cookies, CSRF assumptions, CORS, request budgets, trusted proxy handling, webhook raw-body signature verification, audit log redaction and dependency update automation.
- PQC issue #79 is an inventory/planning task, not an instruction to change live TLS/payment/receipt cryptography. Do not replace provider algorithms or receipt signatures without interoperability plan and owner approval.

**K. Accessibility/performance/product quality**
- Prior Phase 6/7 reports record browser/axe passes for specific isolated builds but still require manual screen-reader/voice-control, 200% zoom, actual mobile device and production-origin verification.
- Large website/Studio chunks and Vite native config-loader import-extension warnings remain. Optimize with measured lazy loading/code splitting without removing features or changing product visuals.
- Check mobile booking usability, form validation, keyboard focus, loading/error/empty states and reduced motion.
- Verify all six services and existing product content; no unapproved price, service availability, astrology interpretation or medical claim changes.

## Current open issue register (must be revalidated against code)

- #63 — personal-data retention/erasure (critical).
- #46 — production backend hosting/runtime.
- #21 — trusted manual UPI payment and booking workflow.
- #29 — catalog pricing/strikethrough/availability.
- #24 — verified birth-place selection for JHora.
- #73 — Firestore client-record inventory/lifecycle model.
- #72 — future business-account ownership/backup transfer (handover task; not necessarily initial launch blocker).
- #79 — PQC inventory and staged readiness plan (do not change crypto in this remediation without separate approval).
- #30/#22/#17 — client notifications, email and FAQ assistant are deferred; do not activate as part of initial launch unless existing product scope and owner approval explicitly require them.
- #20 — dead code, dependencies and bundle performance.

Open issues may be stale. The implementation agent must inspect current code and close/update issues only when evidence proves completion; do not blindly implement or close issue checklists.

## Required remediation objective

Make the codebase on `pre-production` a coherent, secure, testable release candidate that can be configured by the owner on a production Node host later. Complete all code-only work that does not require private credentials, cloud account access, billing, DNS, live data, legal determinations or deployment approval. Produce an exact owner handoff for those external steps.

## Explicitly out of scope / forbidden

- Do not change, push to, merge into or rebase `production`, `J.A.R.V.I.S`, `VISION` or `main`.
- Do not deploy Cloudflare Pages/Workers, Render, Firebase rules/indexes/functions, or change DNS.
- Do not create Render services, Cloudflare projects, Firebase projects, service accounts, IAM roles, B2 keys, or paid resources.
- Do not enable billing, live payments, Cashfree production, Razorpay, live UPI, receipt issuance, notifications, email or AI assistant.
- Do not run destructive retention/erasure or data migration against production.
- Do not commit secrets, service-account JSON, API private keys, signing keys, proxy tokens or real client data.
- Do not invent legal retention periods, clinical policy, prices, catalog availability, or provider API capabilities.
- Do not remove six-service carousel/autoplay, brand identity, core content or accessibility features to make tests pass.

## Final acceptance standard

A code-complete result means:
1. Every P0/P1 code-level blocker is fixed or is explicitly documented as owner/legal/infrastructure gated with exact evidence and no fake success state.
2. Lint, type checks, all applicable unit/integration/rules/security/supply-chain tests, website and Studio builds, release verification, staging artifact verification, browser functional/accessibility tests, and backup/retention emulator tests pass.
3. No test points to production; all data-mutating tests use synthetic disposable fixtures.
4. GitHub Actions on `pre-production` passes. The branch is clean and pushed. No merge to production.
5. A complete change log, test evidence, known residual risks, and exact Render/backend/environment handoff are committed in docs.
6. The final report clearly separates **code complete**, **owner setup pending**, **deployment not performed**, and **live acceptance not performed**.

A code-only completion must never be represented as full live-production readiness while the owner-managed backend/runtime, secrets, IAM, deployed rules, backup restore, domain/routing and authenticated end-to-end checks remain outstanding.

---

## Remediation status — 2026-12-13 (same branch)

Executed work and evidence are recorded in
`docs/PRE_PRODUCTION_REMEDIATION_2026-12-13.md`. Summary:

- **P0-B (Firebase release provenance): fixed in code.** Release builds resolve
  the public Firebase config from build-time variables; a production build that
  still resolves the development project now fails closed. Verified by unit
  tests, a failing production build without config, and a passing build whose
  `release.json`/CSP name the production project.
- **P0-H (CI coverage): fixed.** `pre-production` and `production` pushes are
  covered by validation and coordinated verification; production deployment
  remains manual-only.
- **P1-J (dependencies): verified clean.** `npm audit` reports 0 vulnerabilities
  and the supply-chain check reports 0 failures.
- **P0-A/C/D/E: owner- or environment-gated.** No production backend, live
  booking acceptance, payment call or production restore was performed.
- **P2 retention:** inventory and a hold-by-default design are documented; no
  automated deletion was added.

No production deployment, Firebase/IAM/billing change, DNS change or live
acceptance test was performed in this pass.

### Verification addendum — final pass (2026-12-13)

Run on the branch head after the last code change:

- `npm run lint` (`tsc --noEmit`): pass.
- `npm run test:all` with emulators: 688 tests, 0 failures (513 + 53 + 122).
  The one failure in the first run was the workspace HTTP proxy rejecting the
  spoofed `Host` header in `developmentAccess.test.ts`; with `127.0.0.2` in
  `NO_PROXY` the suite passes. `npm test` on its own stops inside the
  emulator-gated suites by design.
- `npm run build` with an explicit release config: pass; without it: fails
  closed with a non-zero exit. `npm run build:studio`: pass.
- `npm run test:supply-chain`: pass. `npm run scan:security`: `npm audit`
  scanner clean; semgrep, gitleaks and trivy are unavailable in this workspace,
  so those scanners report `ERROR` rather than clean — run them in CI.
- Browser check of the production bundle at phone, tablet and desktop widths:
  no layout, tap-target or serious accessibility findings; three advisory axe
  notes on `/login` and `/policy/privacy` are listed in the remediation record.

### Verification addendum — 390 px phone pass (2026-12-13)

- Browser check of the production bundle at 390×844: pass. Notice → dismiss →
  `PURVAPHALGUNI` → menu toggle → *Read About* → `/about` (“About — PurvaPhalguni”);
  no horizontal overflow, 0 clipped text, 0 low-contrast text.
- `/policy/privacy` at 390×844: no overflow, no clipped text, no contrast failure.
  The layout checker's four overlaps are fixed overlays (the first-visit notice
  and the draggable connect widget) over scrolling text, left as designed.
- Serving the bundle locally needs `CF_PAGES=1` at build time; otherwise asset
  URLs carry the `/Project-PurvaPhalguni/` Pages prefix and 404 from the site root.

### Verification addendum — 1440 px rerun (2026-12-13)

- Browser check of the production bundle at 1440×900: pass. The run asserts the
  first-visit notice, dismisses it, matches `PURVAPHALGUNI`, opens the navigation
  menu, clicks *Read About* and lands on `/about` (“About — PurvaPhalguni”) with
  no horizontal overflow and no layout finding.
- The two earlier 1440 red runs were harness artifacts, not app defects. One had
  no server listening on port 3000. The other clicked the header while the
  first-visit notice was open: that notice is modal and makes the page inert
  until dismissed, so header clicks cannot land.
- `npm run test:all` (with loopback out of `NO_PROXY`), `npm run lint`,
  `npm run test:supply-chain` and the release build were rerun on the same head
  with the same results as above; the build without release config still exits
  non-zero. Handover report: `reports/PRODUCTION_READINESS_2026-12-13.html`.

