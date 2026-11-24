# Project PurvaPhalguni — security audit (regenerated)

Audit date: 2026-11-23. Workspace: local archive checkout, branch `master`, HEAD `510478adb09cc27b9dc37e83104b23da07fa4bf1` (no remote configured). Reviewed scope: the working tree at that HEAD, including the uncommitted handover-session changes (nine files currently differ from remote VISION head `72c22ea6c3a3976eff4bc2172d7834236cbfc704`, this report included).

This report supersedes the 2026-11-07 report, which is preserved unmodified as historical evidence at `security-reports/AUDIT-REPORT-2026-11-07.md`.

## Verdict

**PASS (local verification) with open operational items.**

- All seven findings from the 2026-11-07 report are resolved in the current code, each with fix evidence and regression coverage (see below). No confirmed exploitable defect from that set remains.
- Fresh scanner runs produced no new live-credential class and no high or critical dependency advisory. Residual candidates are triaged benign below. One LOW dependency advisory is open and intentionally unfixed (lockfile changes were not authorized).
- Coverage is local and offline only. Production probing, OWASP ZAP, and live Firebase/Render/Cloudflare control verification remain open and were explicitly out of scope for this run.

## Scope and method

- Test suites: `npm run test:all` (application, security, Firestore-rules; boots its own emulators), `npm run test:staging:ingress`, `npm run test:pepperpotts` subset, supply-chain and scanner-policy suites.
- Runtime probes: cookie-crash reproduction against a live local Express instance.
- Scanners: Gitleaks 8.30.1 (history + working tree), Semgrep 1.186.0 with the repository's pinned local rules (`tools/security/rules/`), Trivy 0.76.2 (filesystem, vulnerability DB updated 2026-11-23), `npm audit` (root and `tools/browser`). Orchestrated by `scripts/securityScan.py --output /tmp/purva-fresh-scan`; raw outputs are private and temporary, the sanitized summary contains no secret values.
- Browser audit: zero-footprint Playwright/axe-core install under `/tmp` (no repository dependency changes), driving the production `dist/` build with mocked external providers.
- Staging validations: migration-readiness graph check, health-only ingress artifact build and tests, Wrangler function compile. The staging-permissions probe requires a live Render environment and is documented, not executed.

## Findings from 2026-11-07 — resolution status

| ID | Finding | Status | Fix location | Regression coverage |
|---|---|---|---|---|
| H-01 | Malformed cookie crashes Express worker | RESOLVED | `src/server/authMiddleware.ts:44-50` | `src/tests/apiResilience.test.ts:11`; live probe |
| M-01 | Suspended/deactivated accounts retain Firestore access | RESOLVED | `firestore.rules:51`, `firestore.rules:57` | `src/tests/firestoreRules.test.ts:710,735,758,769,809,822,871,891,920,1002,1066,1073` |
| M-02 | Messaging/summary permissions enforced client-side only | RESOLVED | `firestore.rules:227,234,240`; `src/server/conversations.ts:20`; `src/server/messages.ts:31`; `src/server/api.ts:979,1021,1031,1096` | Rules suite + server permission tests |
| M-03 | Dev/preview servers accept arbitrary origins | RESOLVED | `src/server/app.ts:46-82` | `src/tests/apiRequestBudgets.test.ts:213-228`; `src/tests/developmentAccess.test.ts` |
| L-01 | Mutable CI action tags, non-blocking audit step | RESOLVED | `.github/workflows/verify-coordinated-admin.yml:17` (SHA-pinned) | Workflow assertion check (exit 0); no `continue-on-error` remains |
| L-02 | Missing security headers | RESOLVED | `public/_headers` | Header assertions in browser audit (11/11 passed) |
| L-03 | Lockfile integrity unverified | RESOLVED | `scripts/checkSupplyChain.mjs:21-22` | `node scripts/checkSupplyChain.mjs` → 474 packages, 0 failures |

### H-01 detail (highest severity, re-verified live)

Cookie parsing previously called `decodeURIComponent` outside any guard, so a single malformed cookie value crashed the worker (`extractToken` ran before the `authenticateToken` try/catch). The current code wraps the decode in try/catch at `src/server/authMiddleware.ts:44-50`: malformed `session_token`/`auth_token` cookies yield a tagged 400 `INVALID_COOKIE`; malformed cookies of other names are skipped and the request proceeds to 401. Probe re-run this session: `npx tsx security-reports/probes/cookie-crash.mjs` → `{"responseStatus":401}`, exit 0 (the 2026-11-07 probe ended with the child exiting 1).

### M-03 note

Semgrep still reports `cors-misconfiguration` at `src/server/app.ts:67`. Triaged false positive: origin reflection is gated on the strict `allowedOrigins` set; disallowed origins receive no `Access-Control-Allow-Origin` header and preflight requests receive 403. Dev origins enter the set only when `NODE_ENV !== 'production'`.

## Fresh scanner results (2026-11-23)

| Tool | Version | Result | Disposition |
|---|---|---|---|
| Gitleaks (working tree) | 8.30.1 | 15 candidates | 14 × `generic-api-key` in demo/test fixtures (`src/services/demoData.ts` ×8, `src/tests/epsilonSecurity.test.ts` ×4, `src/tests/studioApi.test.ts` ×2); 1 × `gcp-api-key` at `firebase-applet-config.json:2` — the public Firebase client configuration, public by design. No live private credential. |
| Gitleaks (history) | 8.30.1 | 542 candidates across 32 commits / 7 files | Same benign classes amplified: 512 × `generic-api-key` (demo/test fixtures and `docs/security/*EVIDENCE.json`), 10 × `gcp-api-key` (public client config), 10 × `slack-webhook-url` and 10 × `private-key` — both inside `tools/security/rules/default.json`, i.e. the scanner's own detection regexes self-matching. See history caveat below. |
| Semgrep | 1.186.0 | 26 findings, 0 errors, 19.8 s | 0 high-confidence true positives in shipped code. Triaged below. |
| Trivy | 0.76.2 | 1 LOW (CVE-2026-126066, `package-lock.json`) | Consistent with the single npm-audit LOW. All three lockfiles covered; no missing lockfiles; DB fresh. |
| npm audit (root) | npm 11.19.1 | 1 LOW | `fast-xml-parser` ≤5.11.2 (GHSA-474x-hrwr-fgx4, quadratic CPU on unterminated stop-node tags) via `firebase-admin@13.10.0` → `@google-cloud/storage@7.22.0`. Fix available via `npm audit fix` — **not run** (lockfile modification not authorized). |
| npm audit (tools/browser) | npm 11.19.1 | CLEAN (exit 0) | — |
| OWASP ZAP | — | Not executed | Unchanged limitation from 2026-11-07. |

### History-scan caveat

This workspace's Git history consists of 36 harness checkpoint commits (automated working-tree snapshots), not the project's development history, and this archive carries no `.gitleaksignore`. The 542 history candidates are therefore dominated by re-snapshots of the same seven files. Full-history assurance remains the 2026-11-07 report's contribution (503-commit scan, 10 triaged candidates, no live leak).

### Semgrep triage (shipped code)

- `src/server/app.ts:67` `cors-misconfiguration` — false positive; allowlist-gated reflection (see M-03 note).
- `src/server/bookingRequests.ts:75` `direct-response-write` — informational; sends a server-generated PDF receipt buffer, filename from the server-controlled receipt number, not user HTML.
- `src/server/feedback.ts:54` `raw-html-format` — informational; escaped HTML builder for feedback mail.
- `src/errors/errorHandler.ts:63`, `src/services/store.ts:1022` `unsafe-formatstring` — dev-console logging formatting; no user-controlled format string reaches production output paths.
- `firestore.rules:104` — false positive; flags `allow get: if true` on `/publicSettings/contact`, a deliberately public, write-denied collection storing only explicitly public contact fields.
- `packages/pepperpotts/pepperpotts-token-protection.mjs:30` `gcm-no-tag-length` — hardening note; Node's AES-GCM default tag length (128-bit) applies; consider making it explicit.
- `index.html:8` `missing-integrity` — false positive; the only script tag is the same-origin Vite module entry; no third-party script is loaded.
- `vite.config.ts:27-34` `path-join-resolve-traversal` ×5 — build-time configuration paths; dev-time only.
- Remainder (14) sit in `scripts/test*` browser harnesses and test fixtures (interpolated local `goto` URLs, fixture HMAC keys, tainted test subprocess) — accepted test-harness patterns.

## Carried-forward suspected issues (status unchanged unless noted)

1. **Booking cost / notification abuse surface** (`src/server/bookingRequests.ts`) — still unverified at runtime; local budget and rate-limit tests pass.
2. **Legacy memory-backed auth paths** (`src/server/authMiddleware.ts:355`, `src/server/api.ts:819+`) — still present; unverified at runtime.
3. **Identity lifecycle and cloud controls** — Firebase Auth provider/MFA/revocation settings, API-key restrictions, App Check enrollment: require live console access; not authorized this run.
4. **Feedback budget capacity** (`src/server/feedback.ts:18`) — unchanged; local budget tests pass.
5. **Historical demo password reuse** (`src/services/demoData.ts` fixtures) — still present in demo/test fixtures (re-flagged by Gitleaks); no production credential equivalence established.

## Controls snapshot

- Headers: CSP, HSTS (`max-age=86400`), `X-Content-Type-Options`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP — `public/_headers`.
- CORS: strict origin allowlist, dev origins gated on `NODE_ENV` (`src/server/app.ts:46-82`).
- Cookies: HttpOnly, SameSite, Secure in production (auth middleware).
- Rate limiting: request-budget middleware with tests (`src/tests/apiRequestBudgets.test.ts`).
- Firestore: deny-by-default rules (452 lines) with 121-test emulator coverage including suspension, reactivation, messaging and summary-permission negatives.
- CI: SHA-pinned actions, blocking audit step, no `continue-on-error`.

## Verification ledger (all commands run this session)

| Check | Command | Exit | Result |
|---|---|---|---|
| Full suite | `npm run test:all` | 0 | 424 application + 53 security + 121 Firestore-rules tests; 0 fail / 0 cancelled / 0 skipped |
| Browser audit | `PLAYWRIGHT_MODULE_PATH=… AXE_CORE_PATH=… npm run test:public:browser` (zero-footprint `/tmp` install) | 0 | 11 passed, 0 functional failures, 0 accessibility/layout findings |
| H-01 probe | `npx tsx security-reports/probes/cookie-crash.mjs` | 0 | `{"responseStatus":401}` |
| Supply chain | `node scripts/checkSupplyChain.mjs` | 0 | 474 packages, 0 failures |
| Supply-chain tests | `node --test scripts/checkSupplyChain.test.mjs` | 0 | all passed |
| Scanner policy | `python3 scripts/securityScan.test.py` | 0 | 16/16 OK |
| Suppression suite | `PATH=/tmp/bin:/tmp/semgrep-venv/bin:$PATH python3 scripts/gitleaksSuppression.test.py` | 0 | 11/11 OK |
| Migration readiness | `npm run check:migration` | 0 | browser-only edge/domain graphs PASS; workerd/CPU/deployed bindings remain unverified |
| Staging ingress build | `npm run build:staging:ingress` | 0 | health-only artifact; gate off, no routes, no secret |
| Staging ingress tests | `npm run test:staging:ingress` | 0 | 18/18 passed |
| Ingress worker syntax | `node --check build/staging-ingress/worker.mjs` | 0 | — |
| Wrangler compile | `wrangler pages functions build functions --outdir /tmp/wrangler-pages-dryrun` | 0 | Compiled Worker successfully |
| Staging permissions | `npm run staging:permissions` | 1 | Environmental: requires an explicit isolated staging Firebase project and Render secret-file mode; structurally a live-Render check, not runnable offline |
| Dependency audit | `npm audit --omit=dev` | 1 | 1 LOW (fast-xml-parser) |
| Full scan | `python3 scripts/securityScan.py --output /tmp/purva-fresh-scan` | 1 | FINDINGS status = triaged benign classes + 1 LOW advisory (see tables above) |

## Git reconciliation investigation (read-only, not executed)

Method: recursive GitHub Trees API listing of `VISION` at head `72c22ea6c3a3976eff4bc2172d7834236cbfc704` (fetched 2026-11-23 ~20:40 UTC; head re-confirmed via API after the scan), compared against the local working tree by git blob SHA (content hash). Local-only walk excludes `node_modules`, `.git`, build outputs and logs.

| Measure | Count |
|---|---|
| Remote blobs | 716 |
| Byte-identical | 707 |
| Differing | 9 |
| Remote-only (absent locally) | 0 |

Differing files: `.github/workflows/verify-coordinated-admin.yml`, `PROJECT_STATUS.md`, `README.md`, `docs/P5-PEPPERPOTTS-INTEGRATION-MAP.md`, `docs/pepperpotts/pepperpotts-readme.md`, `docs/pepperpotts/pepperpotts-verification.md`, `scripts/testPublicWebsiteBrowser.ts`, `src/index.css`, `security-reports/AUDIT-REPORT.md`. Local-only files: 12 `.mlai/learned/*` harness run records (not project work) and `security-reports/AUDIT-REPORT-2026-11-07.md` (preserved historical evidence).

Safe reconciliation strategy (requires authorization before any execution):

1. Preservation: full-workspace snapshot at `/tmp/purva-workspace-snapshot-20261123.tar.gz` — 18.2 MB, 814 entries, SHA-256 `763cd5109480d06f24375c2d343f56aa4def809972f560e9c90aa86cb26d6ae2` — excluding `node_modules`, `.wrangler`, `.git` (archive-style single-commit history) and build outputs; restore with `tar -xzf`.
2. Add `origin` and `git fetch origin` only when authorized; never push the local `master` archive history.
3. `git worktree add /tmp/vision-worktree origin/VISION` — checks VISION out into a separate directory, leaving the untracked working tree untouched (a plain checkout would abort on collisions; a forced one would destroy untracked work).
4. In the worktree, copy in only the nine differing files, commit in logical groups, push to a new branch (for example `reconcile/vision-handover`) and open a PR; VISION itself is updated only by merging that PR.
5. Exclude the 12 `.mlai/learned/*` harness artifacts from any commit.

## Limitations

- No production traffic probing; OWASP ZAP not executed.
- Live Firebase, Render and Cloudflare configuration unverified (explicitly not authorized this run).
- `wrangler deploy --dry-run` is blocked by workspace policy; substituted with function compile, worker syntax check and the 18-test ingress suite.
- Git-history scanning covered this archive's harness checkpoint history only (see caveat).
- The LOW dependency advisory remains open pending an authorized `npm audit fix` (lockfile change).

## Artifact index

- This run (sanitized, no secret values): `/tmp/purva-fresh-scan/summary.json`.
- Browser evidence: `/tmp/phase6-artifacts/public-audit.json`.
- Historical 2026-11-07 evidence set (preserved): `security-reports/AUDIT-REPORT-2026-11-07.md` and the existing `security-reports/*.json` artifacts.
