# Phase 7.4 — hybrid staging checkpoint

## Current checkpoint — Render health verified; edge prepared locally

**Staging deployed: PARTIAL. Phase 7.5: NO-GO.** Owner confirms Render deployment and development-only Firebase `purvaphalguni092`. This continuation made no push, deployment, DNS/configuration change, Firebase publication/backfill or cloud-data write. Earlier discovery tables below are historical; current API/Node host is **https://purvaphalguni-api-staging-v2.onrender.com**. Studio origin remains missing. Existing website is **https://test.purvaphalguni.com**.

Read-only live verification: Render `/healthz` returned JSON **200**, `process-ready`, `preview`, admin contract 1; release was `unpackaged`, so exact deployed SHA is not independently established. Initial health took 36.1 seconds; subsequent probes approximately 92–239 ms. Anonymous session, Origin-only session, invalid synthetic proxy-token session, legacy settings/login and hostile-origin preflight all returned **403**, no-store, nosniff, without permissive CORS. Website `/api/staging/health` and `/api/studio/session` returned **404 HTML**, confirming ingress is not yet active. These are boundary checks, not authenticated Firebase or business-operation verification.

Prepared a pinned standalone health-only Worker with no asset replacement, Firebase bindings or privileged routes. It forwards only health GET/HEAD and disabled-session GET/HEAD, rejects unrelated bindings/origins, strips cookies/spoofed secrets, bounds payloads, disables previews/routes/gate by default and performs no retries. Only liveness receives a 60-second cold-start allowance. A real native workerd failure from exporting constants in the entry module was found despite successful dry-run and fixed by separating configuration. Existing Node runtime remains the fallback. Next approved Render revision can derive health release ID from `RENDER_GIT_COMMIT`.

Firebase credential shape/identity checks remain enforced. Actual Render Auth/Firestore/IAM access is **UNVERIFIED**: neither its secret nor authenticated Render management access is available locally. New `staging:permissions` is an operator-only, read-only probe using the validated Render service identity: synthetic missing Auth user, one reserved Firestore document GET and IAM permission metadata. Write permissions are inspected, never exercised. No secrets/private records are output. See [exact configuration, approval gates and rollback](CLOUDFLARE_STAGING_INGRESS.md).

Current verification: TypeScript (`npm run lint`), 16 focused ingress/staging/migration tests, browser-only dependency graphs, standalone edge build, official Wrangler dry-run, production-mode fixture website/Studio/Node/Worker staging build and staging-package verification passed. Render startup smoke passed. **13 native workerd/loopback Node checks passed**; all outbound Worker traffic was intercepted locally, not sent to live Cloudflare or Firebase. The full sequential emulator regression **did not pass**: the existing Studio API suite failed setup with `auth/uid-already-exists`, and the existing unified-login test stalled for over six minutes and was terminated. The disposable harness was stopped cleanly; no full-suite pass is claimed. A fresh isolated emulator run passed **100 security/rate-limit/Firestore-rule tests**, zero failures (84 rules plus 16 security). A second fresh isolated run of Studio API and unified-login suites passed **33 tests**, including booking/payment concurrency, administration, membership revocation and login. The earlier full-run failure/stall remains recorded; a complete aggregate regression pass is not claimed. No application workaround or security relaxation was introduced. Isolated emulator success is not evidence that live Firebase credentials work. No new live browser/PWA or deployed Cloudflare CPU test is claimed. Temporary toolchain restoration and the initial Worker export failure were corrected before final checks; application dependencies/lockfile unchanged.

Remaining gates: owner approval to push/deploy; verify intended Cloudflare account/zone/proxied route and rollback snapshot; privately configure matching existing token; run Render identity permission probe; deploy/verify health-only ingress; separately prepare Studio/Firebase publication and full authenticated staging E2E. Bookings, payments, notifications and receiving accounts remain disabled. No zero-cost guarantee: Render cold starts and Cloudflare/Firebase quotas still require actual monitoring. Phase 7.5 remains blocked.

---

**Historical preparation checkpoint — superseded by the current status below.** Baseline `0adf883` was verified clean; work is on `feature/phase7-4-hybrid-staging`. Staging deployment is approved by the owner **only after isolation and cost verification**. No deployment, cloud configuration, DNS change, Firebase rules/index publication, backfill, billing activation, branch push or merge occurred.

## Read-only resource discovery

| Requested identifier | Status | Evidence |
| --- | --- | --- |
| Cloudflare staging project | **VERIFIED — owner-confirmed** | Project `purvaphalguni`. Owner confirms the custom domain is Active with SSL enabled. CLI still has no authenticated Cloudflare access; not independently listed in this session. |
| Website staging origin | **VERIFIED — owner-confirmed** | `https://test.purvaphalguni.com`. Existing website, not deployed or changed by this Phase 7.4 run. |
| Firebase backend project / purpose | **VERIFIED — owner-confirmed development/testing only** | Owner confirmed `purvaphalguni092` is not used by any production app/data. Latest Render backend supports it only with an explicit development-only acknowledgement. No remote data/publication occurred. Full frontend candidate packaging remains separately gated. |
| Studio staging origin | **MISSING — not configured** | `studio.purvaphalguni.com` is only a planned future address; do not use it as a verified target. |
| API HTTPS staging origin | **MISSING — not configured** | No real configured upstream; examples are not deployed endpoints. |
| Node host/access alias | **MISSING — not configured** | Explicitly confirmed by owner. Oracle existence/availability is not assumed. |
| Rollback snapshot of current staging | **MISSING** | Current configuration/deployment versions have not been retrieved. Prepared local rollback instructions are available. |

This table incorporates the owner's later infrastructure update and supersedes the initial discovery checkpoint. Platinum Sanctuary (`platinum-sanctuary-n9v0l`) is explicitly OLD/unrelated and remains excluded. No newer Firebase ID or isolation boundary has been inferred. Further infrastructure discovery is not repeated while the owner verifies Firebase. **Latest scope: safe local preparation only; no Firebase, Cloudflare domain, DNS or production modification until the remaining infrastructure is verified.**

Verified repository remote: `https://github.com/mishranurag01/Project-PurvaPhalguni.git`. Read-only CLI discovery found Cloudflare `loggedIn:false`, Firebase projects production plus excluded Platinum, only `github-pages` as a GitHub repository environment, and no repository variables/local staging target file. These observations do not override the owner's verified Cloudflare project/website update.

**Existing owner-verified website URL: `https://test.purvaphalguni.com`. No Phase 7.4 hybrid API or Studio URL is deployed or verified.** `https://purvaphalguni-test.pages.dev` is the older protected public website and is not a staging substitute. Existing local manifests are `BUILD_ONLY_NOT_FOR_DEPLOYMENT`; their example domains are not live targets. The `.firebaserc` default points to production: future authorized Firebase publication must specify a separately verified staging `--project`, never an implicit CLI default.

Local compatibility gate: the existing broad protected-domain policy rejects all `purvaphalguni.com` subdomains, including the owner-confirmed test hostname. A narrowly reviewed exact staging exception will be needed before generating real targets, **after** Firebase isolation and the full origin/host mapping are verified. No domain guard was relaxed here; the planned Studio hostname is not approved by inference.

## Safe local work completed

Added `scripts/testHybridRuntime.ts` and `npm run test:hybrid:runtime`. The actual browser-only hybrid entry executes inside native Cloudflare **workerd**, using official Wrangler **4.156.2**, Miniflare **5.20261102.0-beta** and workerd **1.20261102.1**, installed under `/tmp/purva-phase74-runtime`. No application dependency or lockfile changed; installation-script policy was not bypassed. The harness uses Miniflare's public v4-options converter for the pinned v5 API.

All Worker outbound traffic is intercepted by a local handler. Only the synthetic API origin can reach a newly created **127.0.0.1-only, ephemeral-port Node staging app**; external network requests from the Worker cannot pass through that handler. Provider metadata/telemetry is disabled. No emulator, production Firebase client, real Firebase token, notification target or payment account is used. The Node gate stays disabled except for one missing-token rejection, which returns before Firebase lookup. The original process gate is restored and both local services are disposed.

### Tests actually executed this phase

| Check | Result |
| --- | --- |
| `npm run lint` | PASS (`tsc --noEmit`) |
| `npm run test:migration` | **5 passed**, zero failed |
| `npm run test:staging` | **6 passed**, zero failed |
| `npm run check:migration` | PASS: browser-only edge/domain dependency graphs |
| `npm run test:hybrid:runtime` | **10 native workerd/loopback Node checks passed**, zero final failures |
| `git diff --check` | PASS |

Native checks cover: direct Node ingress denial; independent static serving; exact proxy secret/origin reaching the real guarded Node app; Firebase identity required after ingress; origin/route denial before forwarding; selective user query preservation and cookie/untrusted-secret stripping; unchanged synthetic manual-UPI operation body with exactly one dispatch; 1MiB upload bound; redirect/HTML/>4MiB response rejection without retries; and edge rollback gating while static assets continue serving.

Initial harness attempts failed against Miniflare's changed constructor API; the public compatibility converter corrected the harness. No deployed application failure was discovered or concealed. Final checks ran sequentially. Aggregate evidence: `build/migration/native-runtime.json`; log: `/tmp/phase74-final-checks.log`. These are **local runtime checks**, not deployed Cloudflare E2E, TLS validation, or proof of Free CPU-limit compliance.

Reproduce local validation (official registry tools only; no login/deploy):

```bash
npm install --prefix /tmp/purva-phase74-runtime --no-audit --no-fund \
  wrangler@4.156.2 miniflare@5.20261102.0-beta workerd@1.20261102.1
npm run lint
npm run test:migration
npm run test:staging
npm run check:migration
MINIFLARE_MODULE_PATH=/tmp/purva-phase74-runtime/node_modules/miniflare \
  npm run test:hybrid:runtime
```

The Phase 7.3 full application/security/rules, build, browser, public and PWA evidence is [retained separately](PHASE7_3_MIGRATION_READINESS.md), **not claimed as rerun here**. No application/deployment implementation changed in this checkpoint, so redundant full builds and heavyweight emulator/browser suites were avoided. An unrelated untracked `.aws` file appeared during work; its contents were not read and it was not staged, modified or removed.

## Deployed integration and acceptance status

| Requested acceptance | Actual Phase 7.4 status |
| --- | --- |
| Worker-to-Node integration/security | Local native runtime passed above. Remote HTTPS, actual Cloudflare account bindings and production-like timeout/CPU behavior **UNVERIFIED**. |
| Website/navigation/pricing, Observatory/JHora | Existing owner-confirmed website was not probed again; **NOT RUN as hybrid staging acceptance**. No external JHora/customer data request sent. |
| Firebase login/logout/revocation/disabled users | Firebase staging isolation/identity unverified; **NOT RUN against staging**. Local native check proves identity is required, not live Firebase verification. |
| Studio/admin sync and public projections/change signals | **NOT RUN against staging**. No read-model publication or `profileFeedReady` change performed remotely. |
| Firestore permissions/rules/indexes | **NOT PUBLISHED**, deployed state/index readiness **UNVERIFIED**. No production database access. |
| Booking/double-booking/manual UPI review | **NOT RUN against staging**. Local operation-body forwarding deliberately returns the disabled backend status and makes no financial/database mutation. |
| Notifications | No verified safe target; **NOT SENT**, delivery/recovery remain unactivated. |
| Offline/PWA/mobile/accessibility | Studio staging origin is not configured; **NOT RUN against staging**. Existing Phase 7.2 review-date contrast limitation remains recorded. |
| Worker CPU, actual API/Firestore quota consumption | **UNMEASURED in cloud**. Local size-limit checks do not certify 10ms CPU or cloud quotas. |

No infrastructure was provisioned and no paid service/billing was enabled. The temporary local Node bridge is not a hosted backend and does not establish a free cloud host. The Phase 7.2 high-side Firestore/capacity risks still apply; ₹0/month is not guaranteed.

## Minimum unblock steps and controlled continuation

1. Await the owner's Firebase isolation findings. Keep `purvaphalguni092` protected as currently classified; if it remains a shared production project, a separate verified staging project is required under the existing architecture. Do not create one or weaken guards automatically. Platinum Sanctuary stays excluded.
2. When the remaining infrastructure is verified, authenticate locally to the intended Cloudflare account and confirm the owner-supplied `purvaphalguni` / `https://test.purvaphalguni.com` mapping read-only. Retain Active/SSL status as owner-confirmed until independently checked. Do not modify existing domains, DNS or production targets.
3. Verify/configure an isolated Studio HTTPS origin, API HTTPS origin and an existing eligible zero-cost Node host/access identity. The future `studio.purvaphalguni.com` address is not yet configured. Resolve the exact-domain policy exception only for verified staging origins, preserving all production protections. If no eligible Node host exists, stop for the specific architecture/setup decision; do not provision paid alternatives.
4. Read and retain current staging deployment versions, non-secret bindings, rules/index manifests and compatible Node artifact as a rollback baseline. Preserve secret values in their owner store, never Git/logs.
5. Only after those gates pass, resume the already-approved staging procedure in the Phase 7.3 report: generate a clean-commit real candidate, verify package/project/origins, install compatible Node with gate off, publish explicitly targeted staging rules/indexes, wait for readiness, run guarded staging backfill, release paired shells with edge off, verify health/direct-ingress/auth denials, then enable the two gates for synthetic acceptance. Delivery and real payments remain off. Use the existing Node backend for all privileged Firebase operations.

## Rollback and recovery

No remote rollback is needed now: **nothing was deployed or published**. The native local test verified `MIGRATION_ENABLED=false` stops new API forwarding while static assets continue serving.

For the future approved pilot: disable the edge gate, then stop Node API writes with its gate; inspect uncertain in-flight operations using their original idempotency keys/audit versions. Restore the retained compatible paired shells and Node release/bindings; preserve additive public read models/signals/indexes and audit/payment/booking records. Never delete records or weaken rules to recover. API gates do not freeze native Firebase profile/consent operations. Activate waiting PWA updates only after drafts are safe. Re-enable gates only after fresh project/contract/auth/sync checks; rotate both ingress-secret ends together if required.

**Phase 7.5 remains NO-GO until the real isolated staging environment is identified, deployed and its required E2E/security/cost checks are recorded.**

## Render settings — local preparation, not deployed

Use repository root (Root Directory blank), Node runtime, Build Command `npm ci --include=dev`, Start Command `node --import tsx scripts/startStagingApi.ts`, health path `/healthz`. This starts the dedicated guarded staging API, not the prototype `npm start` entry or a frontend Vite server. `/healthz` is process liveness, not Firebase/ADC readiness.

The staging launcher now binds Render's `PORT` on `0.0.0.0` when its automatic `RENDER=true` variable is present; all other staging hosts retain loopback binding. Local TypeScript and all six staging regression tests passed. The fix is local only: do not push while Render Auto-Deploy could cause an unauthorized deployment.

Non-secret variables: `NODE_VERSION=24.21.0`, `NODE_ENV=production`, matching `STAGING_FIREBASE_PROJECT_ID` / `FIREBASE_PROJECT_ID` for the verified isolated project, `STAGING_FRONTEND_ORIGINS` with two verified and policy-accepted HTTPS origins, `STUDIO_BACKEND_ENABLED=false`, `NOTIFICATION_DELIVERY_ENABLED=false`, `NOTIFICATION_RECOVERY_ENABLED=false`. Let Render provide `PORT` and `RENDER`. Keep `STUDIO_UPI_ACCOUNT_IDS` unset. Supply `STAGING_PROXY_TOKEN` separately as a secret; no value is recorded here.

Still blocked: Firebase isolation, two accepted origins (the exact-domain guard change remains pending), and a verified supported ADC identity. Render selection alone does not establish Google ADC; the current staging guard forbids service-account JSON/key-file overrides. No guard was weakened or credentials created. Do not deploy until these gates and the separate push/deployment controls are resolved.

## Latest Render preparation — supersedes earlier pending gates

Owner confirmed Auto-Deploy OFF, service not deployed, and `purvaphalguni092` development/testing only. Commit `9f64878` was pushed after that confirmation. The newly tested Render-only mode accepts that specific project with explicit `STAGING_FIREBASE_CLASSIFICATION=development-only`; arbitrary/shared-project overrides remain rejected. Only the verified test website hostname is excepted from the broad domain policy. Root/www/other protected hosts and planned Studio remain denied. A single origin works only for a backend-disabled Render health deployment.

A narrowly validated Render Secret File mode supplies ADC without raw credential environment JSON or paid managed OIDC. Default non-Render ADC restrictions remain unchanged. Both startup and backfill entrypoints validate the matching dedicated account/RSA/Google endpoint before SDK initialization. No real key was read and no IAM was provisioned by the agent. Follow [exact secure Render setup and manual-deploy criteria](RENDER_STAGING_SETUP.md). Full hybrid staging is still not deployed or validated; Phase 7.5 remains NO-GO. Earlier gate descriptions above are historical where this update supersedes them.
