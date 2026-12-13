# ML.AI / CodeML.AI execution brief — complete pre-production remediation

**Repository:** `mishranurag01/Project-PurvaPhalguni`  
**Only authorized working branch:** `pre-production`  
**Baseline branch:** `production`  
**Audit:** `docs/PRE_PRODUCTION_AUDIT_2026-12-13.md`  
**Objective:** Finish all code-level work required for a secure, coherent, thoroughly tested production release candidate. The owner will perform the Render service creation and backend environment/secret configuration after you finish. Do not stop after merely listing findings. Inspect, implement, test, document, commit and push all authorized code changes on `pre-production`, then stop with a precise owner handoff.

## 1. Mandatory start procedure

1. Fetch GitHub and verify the current `pre-production` head. It was created directly from `production` at `c58ebb4bb790ac1102583a95cd0f9b2b43ba1b22`. Audit report commit `391993e867baaaf09da84b525b021a9b3a49115c` was subsequently added to `pre-production`.
2. Work only on `pre-production`. Never switch to or write to `production`, `J.A.R.V.I.S`, `VISION`, or `main`. Do not merge, rebase or cherry-pick into those branches.
3. Read the full audit, this brief, current `PROJECT_STATUS.md`, relevant architecture/runbooks, current open GitHub issues #63, #46, #21, #29, #24, #73, #72, #79, #30, #22, #17 and #20. Issue descriptions are leads, not proof: verify each reported issue against current code before changing it.
4. Establish clean baseline and run existing test suites/CI before editing. Record exact commit, commands, results, skipped checks and environment. Never hide or delete a failing test to obtain green CI.
5. Create a task checklist in `docs/PRE_PRODUCTION_EXECUTION_LOG.md` and update it as work proceeds. Group related changes into coherent commits. Push to `origin/pre-production` after each coherent, green milestone so progress is durable. Never force-push.

## 2. Product and architecture objective

PurvaPhalguni is a production website and practitioner Studio combining astrology, Ayurveda-oriented content and consultation workflows. The site must not present prototype/session-memory behavior as persisted production functionality. Preserve:
- the existing midnight-blue/antique-gold brand, typography, layouts, illustrations and product content;
- the six-service horizontal carousel/autoplay and all six service identities;
- owner-approved service pricing, original-price/discount display rules, and currently locked/archived services;
- existing JHora/chart behavior unless a verified defect is fixed without changing interpretation;
- accessibility, consent and privacy protections.

The release architecture intended by existing docs is:
- Cloudflare Pages for public website and Studio static assets, with the existing Pages Function proxy for same-origin `/api/*`;
- a separately hosted Node 24 Express/Firebase Admin API (owner will create/configure Render after code work);
- Firebase Auth and Firestore, using the owner's intended production project `purvaphalguni-production` for production, with `purvaphalguni092` retained as development/testing only;
- payment gateway Worker isolated from the API, sandbox-only until separately approved;
- encrypted Firestore backups to Backblaze B2, activated only after owner configures protected credentials and explicitly enables the workflow.

Do not assume Render exists. Do not create infrastructure. Do not put server secrets into Pages/frontend builds.

## 3. Highest priority — close code-level P0 blockers

### A. Firebase environment and project separation
- Trace every Firebase config path: public website, Studio, Node Admin SDK, Cloudflare Worker, scripts, tests, backup and release metadata.
- Production frontend builds must consume a public Firebase web config for `purvaphalguni-production` through the approved public build-time variables/config file. Browser API keys are public identifiers but must be appropriately restricted in Google Cloud; never treat them as service-account secrets.
- Production Node API must require explicit `FIREBASE_PROJECT_ID=purvaphalguni-production` and a server-only credential mechanism. Validate credential project identity against that explicit project before initializing Admin SDK. Fail closed on missing/mismatched project, demo IDs, emulator env, arbitrary credential overrides or wrong classification.
- Staging/development must remain explicitly isolated and must not accept production project config. Update tests to use the right project semantics; do not change test defaults accidentally.
- Do not put private service account JSON, private API keys, signing material or tokens in Git, logs, frontend env, build artifacts or chat.
- Ensure no accidental production build fallback to `purvaphalguni092`. Preserve any local emulator convenience only in non-production/test contexts.
- Add artifact-level assertions for public web and Studio builds to prove intended project IDs and reject test/demo project markers.

### B. Production backend code readiness (not hosting setup)
- Audit all mounted API routes and dependencies. Document route, method, auth identity, role/ownership, data touched, feature gate, idempotency/rate limit, and external dependencies.
- Make `npm start` / production startup deterministic for Node 24, correct PORT binding, graceful shutdown, timeouts, bounded request body, security headers, CORS and health endpoints. Keep liveness separate from readiness: health must not expose secrets or falsely claim Firestore/payment readiness.
- Ensure `/healthz` exists and has explicit semantics. Provide a separate protected/readiness diagnostic that reports safe booleans only if needed; never expose IAM details, project secrets, account data or stack traces.
- Verify Pages Function route coverage for `/api/*`, including `/healthz` if the runbook requires it; avoid accidental SPA fallback on API paths. Ensure Pages function source is included in the deployment artifact and its environment variable is production-only.
- Keep `PRODUCTION_API_ORIGIN` fixed-origin validation, authorization forwarding, no cookie forwarding, no caller-supplied X-Forwarded-For forwarding, no caching, bounded body/response, redirect rejection and JSON/binary allowlists. Fix only evidence-backed defects.
- Ensure production CORS exact-origin allowlist matches intended website and Studio origins; no wildcard or arbitrary reflection.
- Document the exact future Render build/start/health/Node version and required env names. Do not create Render resources or configure secrets.

### C. Booking lifecycle — end-to-end code correctness
Audit the actual booking wizard and all server modules (including `bookingRequests.ts`, `bookingDrafts.ts`, `bookingQuote.ts`, `bookingRequestPolicy.ts`, `bookingValidation.ts`, `bookingDocument.ts`, `bookingSlots`/slot publication and confirmation modules, Studio routes, client payment/refund routes, Firestore rules/indexes and UI services).
Implement a single explicit state machine with safe transitions, for example:
- draft → submitted/requested → awaiting payment verification (if applicable) → payment verified → slot/consultation confirmed → completed;
- rejected/cancelled/expired states with explicit audit reasons.
Do not invent or force a new state if current schema/business policy differs; map and document the canonical existing states first.
Requirements:
- server derives client identity from verified Firebase ID token, checks token revocation/disabled state, email verification, active profile, consent and role; never trusts client-supplied user IDs/roles/prices/status.
- server derives price and service availability from the authoritative published catalog; zero is a valid price; no hardcoded price fallback.
- preserve admin-set appointment duration; client must not choose duration.
- validate slot, timezone, service and booking window on server; use transaction/locking to prevent double booking and race conditions.
- idempotency key + stable request digest; retries return the same result; conflicting reuse returns 409.
- persist booking, payment, slot, public reference and immutable audit events consistently. Do not report confirmation until all authoritative conditions hold.
- draft lifecycle: save/resume, expiry and cleanup semantics must be consistent; if Firestore TTL unavailable on Spark, enforce expiry at read/write paths and provide safe scheduled cleanup design without claiming cloud TTL is active.
- ensure every form field has correct required/optional semantics, accessible validation, recoverable errors and no stale state; draft errors must identify missing configuration safely without exposing secrets.
- no client-side-only success toast for a write that did not persist.
- test direct API bypass, forged user IDs, invalid catalog/service, stale price, zero price, expired draft, consent withdrawal, email unverified, inactive user, duplicate request, same-key changed payload, concurrent slot collision, unauthorized booking read, client ownership and admin actions.

### D. Payments and refunds — safe, sandbox only
- Trace Cashfree Worker, provider adapter, order creation, webhook raw-body signature verification, event replay/idempotency, amount/currency, booking mapping, refunds and receipt paths.
- Preserve payment gateway label generically in UI/repo docs where provider branding is not needed.
- Sandbox must have complete tests for order creation, payment pending/success/failure, webhook authenticity, duplicate/reordered events, mismatched amount/currency/order/client, timeout/retry, refund request/approval/rejection/processing/completion/failure/cancellation and audit trail.
- A client UTR/transaction reference or screenshot is an untrusted claim, never payment proof. If manual UPI workflow is in scope, persist pending claim and require an authorized admin to independently reconcile against bank evidence, prevent duplicate UTR use, use transactional idempotency, and write immutable audit records. If owner-approved bank evidence integration or business policy is unavailable, keep this path safely disabled and provide exact owner steps; do not fake verification.
- Keep Cashfree production credentials, Razorpay, live UPI accounts, payment capture and live webhook activation disabled. Do not send real payment or change provider production dashboards.
- Receipt issuance remains fail-closed until managed signing key, key protection, identity validation, approved origin and all other required controls are provided. Preserve old verification compatibility and historical token/collection/AAD formats. Never enable issuance by default.

### E. Retention, erasure and sensitive-data lifecycle (critical)
- Resolve the code design gap from issue #63 without inventing law or arbitrary time periods.
- Inventory data classes and locations: Auth profiles, Firestore profiles/bookings/consultations/clinical data/messages/notes/summaries/payment/refund/audit/events/rate limits, uploads, application logs, hosting logs, notifications, external providers and B2 backups.
- Define a versioned retention-policy schema with data class, purpose, legal basis/owner-approved duration, anchor event, exceptions/holds, eligible action, processor coverage and policy version. Use unconfigured/unknown policy as **hold/no destructive deletion**, not permissive deletion.
- Build metadata-only dry-run inventory and preview reports; avoid exporting actual personal/medical values.
- Build owner-authorized request workflow for access/correction/consent withdrawal/account closure/erasure. Distinguish disabling account access, consent withdrawal, anonymization, erasure and legally required retention.
- Implement idempotent, restart-safe, bounded batch processing with lease/claim, retries, dead-letter/error state, audit trail, cancellation/hold checks, per-collection relationship handling and processor/backup instructions. Protect records under lawful holds or minimum retention.
- Tests use synthetic emulator data only and cover early deletion blocked, eligible deletion/anonymization, exceptions/holds, linked records, retry, partial failure, duplicate runs, concurrent workers, restored backup reapplying restrictions, and unrelated record preservation.
- Do not schedule or run destructive jobs against production. Keep worker disabled by default until owner/legal approval and infrastructure setup.
- Reconcile Privacy Policy/consent text with actual controls. Mark legal review as owner/legal gate. Never claim DPDP compliance or set a 365-day universal rule without qualified review.

### F. Firestore rules/indexes and data model
- Audit all collections and rules with least privilege. Preserve deny-by-default. Confirm no overlapping permissive match grants bypass.
- Keep sensitive writes server-only unless an explicit narrowly validated client mutation is necessary. Check user, affiliate, practitioner and admin data boundaries, messages, summaries, public read models, slots, bookings, payment/refund/receipt, backups, audit and retention collections.
- Review `isValidBooking` unused helper; remove only if obsolete and tests prove no required client write contract is lost. Do not weaken rules to use it.
- Compare every query/orderBy/filter against composite index requirements. Keep TTL policy definitions but clearly state that managed TTL is a cloud setting not activated by source JSON alone. Application expiry checks must remain authoritative.
- Update emulator rules tests for positive and negative access, role/status changes, consent withdrawal, cross-account access, query constraints and server-only write paths.

## 4. P1 — functional and UX remediation

### A. Public catalog and pricing
- Trace admin save → trusted persistence → public projection/catalog → Sixfold Journey, services page, booking wizard and payment quote.
- Verify issue #29: zero-price values are preserved using nullish handling, original-price strikethrough is persisted and rendered consistently, service enabled/locked/archived state persists and is enforced server-side.
- Keep current owner-approved prices and discounts exactly; do not guess from old issue reports. Never unlock any archived service automatically.
- Tests cover zero, missing/invalid catalog, stale cache, strike toggle on/off, each service state, unauthorized mutation and direct API bypass.

### B. Verified birthplace and chart inputs
- Verify issue #24 against current code. If still missing, implement accessible searchable place selection using a reputable public API with documented usage, attribution, rate limits and privacy behavior.
- User can type to search but cannot submit arbitrary unselected text. Selecting stores provider ID (if available), display label, latitude, longitude, country and verified timezone. Any text edit invalidates selection. Handle empty/error/loading/ambiguous results and keyboard/touch/screen reader.
- Never use visitor current location as a substitute for birthplace. Do not embed a secret API key. If no safe provider is approved, implement a provider interface and fail-closed selection UI with exact owner config handoff rather than inventing credentials.
- Ensure JHora receives selected coordinates/timezone; add tests for timezone/DST/ambiguous place and changed-input invalidation.

### C. Persisted actions vs prototype behavior
- Inventory every button/action in client, affiliate, practitioner and admin portals.
- For every action that claims to save/update/confirm/cancel/refund/message/publish/manage access, ensure trusted persistence, server-side authorization and reload persistence.
- If a feature is intentionally deferred or no safe backend contract exists, make its unavailable state explicit and truthful; do not display fake success or mutate only memory as if saved.
- Do not remove visible features without a documented product reason and owner approval. No new notification/email/AI feature activation.

### D. Accessibility, mobile and performance
- Re-run public browser and axe audits, Studio PWA browser tests, Admin two-client acceptance and booking browser tests on the current pre-production branch.
- Check keyboard, screen reader semantics, visible focus, labels, form error association, modal focus, touch targets, 320/375/768/1440 widths, 200% zoom, reduced motion, loading/empty/error states.
- Fix Vite native config-loader warnings and large chunks only with safe measured changes (ESM-safe imports and code splitting/lazy routes). Preserve six-service carousel/autoplay and existing animations.
- Do not suppress axe rules or delete tests to pass. Document manual-only checks that require a physical device or assistive technology.

## 5. P1/P2 — backups, CI and supply chain

### A. Backup and restore
- Audit `scripts/firestore-backup/*`, GitHub backup workflow, encryption, authentication, manifest/integrity, object naming/versioning, restore guards and error handling.
- Add robust synthetic emulator tests for backup, decrypt/verify, restore to disposable demo project, corruption/wrong key, partial failure, duplicate backup, object version and interrupted upload.
- Keep restore command hard-guarded to demo/emulator targets; never permit accidental production overwrite.
- Workflow remains gated by explicit repository variable. Do not create or set GitHub secrets/vars. Document owner-required names, expected scopes, schedule/timezone, alerting, recovery key custody and restore drill.
- Ensure workflow reports failure and notifies/records operational evidence without printing secrets or personal data.

### B. CI/release workflow
- Add `pre-production` push/PR verification trigger and `production` branch verification trigger as appropriate. CI may build/test only; no automatic deploy.
- Run full static checks, tests, security scans, website/Studio build, release verification, fixture staging build/verify, browser acceptance and isolated emulator checks.
- Keep production candidate job as artifact-only/manual gated. Deployment must remain a separate explicit action outside this prompt.
- Prevent legacy static-only publishing workflow from bypassing coordinated release; update its triggers/permissions or disable unsafe path with tests/documentation. Do not silently break unrelated workflows.
- Upload sanitized test evidence/artifacts. Ensure no secrets or client data in logs/artifacts.
- Require branch protection/status checks only if configuration can be safely committed as repository policy; otherwise document owner Console action.

### C. Dependencies and cryptography
- Run root and `tools/browser` dependency audits. Investigate current LOW `fast-xml-parser` advisory and update compatible patched dependency/lockfile if possible. Run full suite after lockfile changes.
- Run Gitleaks (working tree and history), Semgrep, Trivy, supply-chain validation. Triage synthetic fixture and public Firebase web config correctly; do not add broad suppressions.
- PQC issue #79 is inventory and planning only. Record application crypto uses and transport hops; do not switch ML-KEM/ML-DSA, alter Cashfree signing, rotate live keys or change TLS policy in this task.

## 6. Documentation deliverables

Update or create:
- `docs/PRE_PRODUCTION_EXECUTION_LOG.md`: live checklist, commit sequence, test ledger, unresolved items.
- `docs/PRE_PRODUCTION_AUDIT_2026-12-13.md`: update findings as verified/resolved, preserve original audit snapshot or append dated addendum.
- `docs/PRODUCTION_RENDER_SETUP.md`: exact owner setup guide after code contracts are final; include Node 24, build/start/health, env var names, secret vs non-secret classification, Firebase project matching, origins, API proxy, feature gates, rollback and no auto-deploy.
- `docs/PRODUCTION_ENVIRONMENT_REFERENCE.md`: variable matrix for public build, Render runtime, Pages Production variables, Worker secrets, backup GitHub vars/secrets, optional receipt/notification gates. Never include values.
- `docs/PRODUCTION_RELEASE_RUNBOOK.md`: build artifact verification, owner-managed setup, smoke tests, rollback, release approval and post-deploy checks.
- `docs/DATA_RETENTION_AND_ERASURE_DESIGN.md`: data inventory, configurable policy model, safe workflow, legal/owner gates, tests and processor/backup considerations.
- `docs/API_ROUTE_INVENTORY.md`: all API routes and controls.
- Update `PROJECT_STATUS.md` to reflect current production branch and actual code status; remove stale imported workspace/branch claims only after confirming current reality.
- Keep open GitHub issues truthful. Close only when current branch evidence satisfies acceptance criteria; otherwise update with exact remaining gates. Never close infrastructure/legal/device issues merely because code is written.

## 7. Testing and stop criteria

Do not finish until all applicable code checks pass on `pre-production`:
1. Clean install and TypeScript/lint.
2. Complete application/unit/integration test suite.
3. Firestore rules emulator suite.
4. Security suite, supply-chain tests and scanners.
5. Booking, draft, payment-gateway sandbox, refund, receipt fail-closed, production runtime/proxy tests.
6. Backup and retention/erasure emulator tests.
7. Website and Studio production-mode builds; verify correct production Firebase config injection without secrets.
8. Staging fixture build plus staging verification; clearly label fixture artifacts build-only.
9. Browser tests: public functional/accessibility, booking wizard, Studio PWA, Admin two-client synchronization, responsive/mobile browser.
10. CI workflows all green on the latest `pre-production` commit.
11. Review final diff for accidental secrets, test bypasses, permissive rules, disabled checks, unwanted product changes and generated files.
12. `git status` clean; push all commits to `origin/pre-production`; verify remote head equals local head.

For every failure: diagnose and fix root cause; do not raise timeouts or skip tests as a shortcut. Use serial emulator runs if resource constraints require it. Record environment prerequisites and exact reason for any truly impossible external check.

## 8. Owner-only gates — do not attempt these

The owner explicitly reserves these for after your code work:
- Create/configure the Render production service and its environment variables/secret files.
- Provide private Firebase Admin service identity credentials through Render's protected secret mechanism.
- Configure Pages Production `PRODUCTION_API_ORIGIN` and other account-side Cloudflare variables/secrets.
- Configure/verify Firebase production IAM, Auth domains, API restrictions, rules/index deployment and billing decisions.
- Configure GitHub backup secrets/variables and B2 key material.
- Perform production backup/restore drill with approved accounts.
- Approve legally reviewed retention periods and destructive retention activation.
- Approve live DNS/domain cutover, Pages/Render deployment, live payment gateway activation, notifications, email and receipt issuance.
- Provide physical Android/Studio device acceptance and human screen-reader/assistive technology review.

Prepare exact instructions, commands and safe verification steps for these actions. Do not ask the owner to paste secrets into chat or GitHub files.

## 9. Forbidden actions

- Never write to or push to `production`, `J.A.R.V.I.S`, `VISION`, or `main`.
- Never merge `pre-production` to `production`.
- Never force-push, delete branches, rewrite shared history or change branch hierarchy.
- Never deploy, change DNS, provision cloud resources, enable billing or activate live payment/notifications/email/receipt issuance.
- Never use real customer data for tests, scan outputs, issue comments or reports.
- Never run destructive retention/erasure, restore or migration against production.
- Never invent credentials, legal periods, prices, availability, clinical claims or API capabilities.
- Never remove tests or weaken security controls to make a pipeline green.

## 10. Definition of done and final response

Stop only when code-level work is complete and verified, not when a plan is written. At completion:
- all code changes and docs are committed and pushed to `pre-production`;
- CI is green for the final head;
- no unexplained test failures remain;
- every remaining item is explicitly owner/legal/infrastructure/device gated and listed with exact next action;
- no production deployment or live payment occurred.

Final report must include:
1. pre-production final commit SHA and GitHub link;
2. summary of changed areas and meaningful behavior changes;
3. table of every test/check with exact pass/fail/skipped status;
4. security findings and dependency advisory disposition;
5. booking/payment/retention readiness, separating code behavior from external activation;
6. exact Render/backend environment handoff checklist and required variable names;
7. remaining owner/legal/device approvals;
8. confirmation production branch unchanged, no deployment, no DNS, no billing changes and no live payments;
9. honest verdict: **code-complete release candidate** versus **live production ready**. Never call it live-production-ready until the owner-managed gates are verified.

Proceed autonomously through the authorized code work on `pre-production`. Do not stop for routine approvals or ask the owner to repeat already documented requirements. Stop only for a genuinely missing legal/business decision, unavailable external credential/account permission, or a destructive/irreversible action that this brief explicitly forbids; document the blocker and continue all other independent work.
