# Phase 7 — staging and deployment preparation

Scope: local preparation only. Based on verified Phase 6 `e7d089e`, on
`feature/phase7-staging-deployment-preparation`. No push, merge, deployment,
provisioning, DNS write, billing activation, production Firebase access or external
notification is authorized or performed. Phase 8 is excluded.

## Requirements and evidence

The existing staging plan, coordinated release contract and hosting assessment
define the Phase 7 prerequisites. No separate complete numbered Phase 7 roadmap
was found in the checkout or the repository's current issues. This checklist
implements the owner's explicit Phase 7 assignment without inventing later phases.
[Issue #31](https://github.com/mishranurag01/Project-PurvaPhalguni/issues/31) retains
older activation/QA reminders; newer local evidence supersedes its historical QA
failures. [Issue #30](https://github.com/mishranurag01/Project-PurvaPhalguni/issues/30)
explicitly defers client notifications to Phase 8. No issue was modified.

Phase 6 evidence: `6e2d80f` / `PHASE6_AUDIT_RECORD.md` records clean two-client
acceptance, public QA and security/rules tests. `e7d089e` adds USB loopback mobile
testing, with 222 application, 16 security, 83 rules and seven PWA checks passing,
plus real-stack desktop/mobile login and offline/reconnect browser acceptance.
The owner now confirms real Android Studio operation and PWA installation. This
does **not** certify FCM device display, cloud IAM, deployed rules or manual WCAG
acceptance. Historical reports remain unchanged as evidence.

| Authorized preparation requirement | Implementation |
| --- | --- |
| Separate branch from verified Phase 6 | Phase 7 branch above, direct descendant of `e7d089e` |
| Isolated staging architecture | Paired Pages origins, fixed HTTPS proxy, one guarded Node API, one separate Firebase project |
| Reproducible candidate/config validation | `staging:prepare`; clean-tree requirement for real inputs; build-only fixture mode |
| Backend/API security | Dedicated compiled entry; exact method/path allowlist; proxy secret AND Firebase identity/membership; no prototype APIs |
| Admin synchronization | Existing shared routers/transactions, same project/default database and API for both staging shells |
| PWA/offline/updates | Existing public-only worker and waiting updates; own origin, allowed staging origin and cache headers |
| Hosting/domain/runtime configuration | Uninstalled native Node/systemd/TLS templates; owner action matrix below |
| Local acceptance | Automated results recorded below; all safe local work is required before completion |

Preparation completion is measured against these eight rows. Cloud provisioning,
deployed acceptance and promotion are separate owner gates, not completed work.

## Architecture

```text
NEW website staging Pages origin ─┐
                                ├─ /api/* Pages advanced-mode worker
NEW Studio staging Pages origin ─┘     (fixed HTTPS upstream, server-only secret)
                                            │
                                 existing approved TLS/Node host
                                 nginx → 127.0.0.1:8080 dedicated API
                                            │ runtime ADC identity
                                 ISOLATED staging Auth + Firestore
```

Keep `https://purvaphalguni-test.pages.dev` and existing production Firebase
`purvaphalguni092` untouched. Known production domains/projects, demo projects,
IP/local origins, wildcard/path origins and unexpected public config keys are
rejected. Two distinct frontend origins are mandatory because Studio's worker
owns scope `/`. Use separate **staging** Pages projects or existing isolated
staging projects; never upload these files to the current public-site project.
Default desktop/Android emulator commands and ordinary builds are unchanged.

No existing Node runtime is verified. The templates target native Node 24 on an
already approved host with runtime ADC identity. They do not install services or
create a VM. A new VM, Cloud Run source build, billing attachment, or external
workload identity configuration needs separate architecture/cost approval; the
current launcher intentionally binds only loopback behind host TLS. Do not upload
Express to Workers or run this launcher directly as a public Cloud Run listener.
Static Pages alone cannot execute Firebase Admin. If a compliant existing host
does not exist, deployment stays blocked; continue with local emulators.

The worker forwards only known routes, bearer token, JSON and the verified
frontend origin. Incoming cookies, forwarding headers and user-supplied ingress
secrets are discarded. Backend ingress requires a separate server-only random
token, constant-time comparison and exact frontend origin. Firebase ID tokens,
revocation checks, active admin membership and transactional authorization remain
mandatory; the ingress secret and CORS are not administrator authorization.
Public settings/services use the existing sanitized projections. Only explicit
unpaid booking intake is exposed; legacy login/client/admin/chart/payment/worker
surfaces are absent. Notification device preferences remain existing features,
but no dispatcher, email provider, scheduler or payment gateway is packaged/run.

Uploads are bounded at 1 MiB including chunked requests; upstream responses at
4 MiB. Proxy deadline is 15 seconds, redirects/HTML are rejected, response status
and safe Retry-After survive, and all API outcomes are no-store. Pages `_headers`
does not govern Functions, so the worker sets its own security/cache headers.
`_routes.json` catches **all** `/api` paths, including rejected ones, preventing
API errors from becoming successful SPA HTML. Static routes stay on Pages assets.
Worker source contains no secret values; deployment secrets are runtime bindings.

Rate limits remain bounded in-process and per UID. Forwarded client IP is not
trusted; the ingress-IP budget can conservatively group proxy traffic. The owner
must configure edge limits and a single bounded pilot instance before external
testing, and review shared limits before scaling. No paid rate-limit store is added.

## Local commands (no cloud access)

```bash
npm run lint
npm run test:all
# Synthetic project/domains compile only; never deploy this output:
npm run staging:prepare -- deploy/staging/config.example.json --fixture
npm run staging:verify
STUDIO_PWA_OUTPUT=build/staging/studio npm run test:studio:pwa:browser
PUBLIC_WEBSITE_OUTPUT=build/staging/website npm run test:public:browser
# With Playwright/Chromium installed; close any conflicting emulator stack first:
npx --yes firebase-tools@14.23.0 emulators:exec --only auth,firestore --project demo-purvaphalguni "npm run test:admin:browser"
```

For Playwright installed elsewhere set `PLAYWRIGHT_MODULE_PATH` to its absolute
module directory. On small machines use `JAVA_TOOL_OPTIONS='-Xmx384m -XX:ActiveProcessorCount=2'`.
The synthetic candidate never authenticates to Firebase or contacts the example
domains. `candidate.json` labels it `BUILD_ONLY_NOT_FOR_DEPLOYMENT` and records
dirty-tree status. Normal `dist/` and `dist-studio/` outputs are not overwritten.

After owner targets are known, copy the public JSON example to an ignored file
such as `deploy/staging/config.local.json`, enter the actual isolated staging Web
app config and three approved HTTPS origins, commit reviewed code, then run:

```bash
npm run staging:prepare -- deploy/staging/config.local.json
```

This still only compiles locally. Outputs under ignored `build/staging/`:
`website/`, `studio/`, `api/server.mjs`, locked runtime package files, matching
release manifests, a hashed rules snapshot under `firebase/`, proxy and `candidate.json`. Both frontend manifests must match
source/release/project/environment/contract. A frontend canary scan rejects known
demo passwords, emulator endpoints and private-key/service-account markers.
The native runtime retains the verified repository dependency lock (including
unused application dependencies); do not run its original development scripts.
Its generated `npm start` runs only `node server.mjs`.

The API refuses production/demo/mismatched project IDs, emulator variables,
service-account JSON/key-file overrides, missing proxy secret and enabled
notification delivery/recovery or receiving accounts. It loads no dotenv file.
On an approved host use `npm ci --omit=dev`, Node 24 and the generated entry with
the separately configured restricted environment. `/healthz` is liveness/contract/
release identification only; it is **not** proof of working ADC, database or auth.

## Owner actions — no secrets in Git or chat

| Required input/action | Placement / approval gate |
| --- | --- |
| Confirm staging Firebase project, native/default database, region and public Web app config | Separate from production; no project creation or plan upgrade by this work |
| Confirm two isolated staging Pages project/account IDs and exact HTTPS origins | pages.dev is sufficient; no purchased/custom domain required |
| Select compliant existing Node host and runtime identity | Approve region, operating cost/allowances, firewall/TLS, OS maintenance and shutdown owner; otherwise blocked |
| Staging-only ADC IAM | Auth token verification/revocation/user-read permissions and scoped Firestore access; review actual least privilege; Admin SDK bypasses rules; no production IAM |
| Configure one >=32-character random base64url proxy token | Owner secret store → both Pages Functions `STAGING_PROXY_TOKEN` and Node environment; never browser/VITE/build arguments; rotate together |
| Pages runtime bindings | `STAGING_API_ORIGIN`, `STAGING_FRONTEND_ORIGINS` (same two exact origins), secret above; configure fail-closed quota behavior; no emulator bindings |
| API environment | Restricted file outside checkout using `deploy/staging/runtime.env.example`; keep backend false, notification flags false and receiving accounts empty initially |
| DNS / HTTPS | Verify public DNS and valid certificates for three exact hosts; for custom Pages domains attach each staging project first, then owner-approved CNAME and TLS verification; preserve production records |
| Auth | Enable approved email/password provider, add both exact staging hostnames to Firebase authorized domains, create independent test identities and trusted `admins/{uid}` membership; never copy production sessions/users or public demo accounts |
| Rules and indexes | Compare checked-in `firestore.rules` to the approved staging deployment; inventory actual queries/composite index requirements against that project's console. Emulator success does not prove deployed indexes. Do not deploy to implicit CLI defaults |
| Bootstrap data | Explicit trusted staging-only process for minimal fictional catalog/staff/client/consent data; never point `studio:seed` or bank import tooling at real Firebase; production pricing/service locks remain untouched |
| Release controls | Required reviewers, explicit branch/target protection, serialized paired release, previous paired artifacts/backend/rules snapshot retained; no automatic Pages Git build or legacy static workflow for this candidate |
| Access/telemetry | Limit pilot operators/fixtures; optional existing Cloudflare Access as an additional gate; no tokens, request bodies, private drafts, bank/birth details in logs; noindex is not access control |
| Explicit deployment approval | Review exact SHA, candidate manifest, project IDs, origins, runtime/IAM/budget, secret placement, rules/index plan and rollback together **before any upload or activation** |

After approval, deploy compatible backend with gate false, verify TLS/liveness and
direct ingress denial, then explicitly authorize enabling `STUDIO_BACKEND_ENABLED`
for staging test records. Publish **both** same-SHA frontend candidates to the
approved isolated targets; retain the compatible backend across old/new PWAs.
The public website is not a release target for this phase.

Deployed acceptance: verify session contract and admin/client/affiliate/revoked
denials; API never returns HTML/cache hits; edit a synthetic shared record from
each shell and observe the other, test stale revisions, search/navigation and
sign-out; inspect cache contents; install on Android at staging HTTPS, test
offline/reconnect and waiting updates; verify disabled notifications/payments and
unchanged service locks. Local Android installation is confirmed by the owner;
the new HTTPS staging origin still requires its own device acceptance.

Rollback: disable staging backend writes, restore the retained paired frontend
artifact and compatible API version, then verify contract/project and fresh
authorization. Restore rules only after checking compatibility. Never roll back
by deleting audit/booking/bank records or weakening access rules. Close all Studio
windows to activate a waiting worker; never force reload a draft. Revoke/rotate
staging secrets and stop the pilot after testing as approved.

## Verification record

Local preparation: **8/8 requirements complete (100%)**. External staging
deployment/acceptance is blocked on the owner actions above and is not claimed.

| Check | Result |
| --- | --- |
| TypeScript | Passed, including final proxy and optional artifact-directory browser runners |
| Paired preview builds | Website + Studio passed with synthetic isolated config; no live Firebase connection; ordinary output directories preserved |
| Package smoke | Three matching manifests; rules SHA-256 snapshot; both compiled Workers fail closed with missing bindings; native package refuses unconfigured launch |
| Frontend credential/config scan | No known demo credential/private-key/service-account canaries, emulator endpoints or production project identifier found |
| Full Node/security/rules suite | 228 application (including six staging tests), 16 security, 83 rules = **327 passed**, zero failed/skipped |
| Focused final staging checks | Six passed after cancellation/content-type hardening |
| Two-client browser | **18/18 groups passed**, including same-UID login, both sync directions, stale writes, responsive sections, offline/reconnect, sign-out and admin deactivation |
| Staging PWA browser | **7/7 passed**: manifest/icons, public-only cache, offline recovery, waiting update, activation/cache cleanup and push-receipt suppression |
| Staging website browser | **11 functional checks passed**, zero functional failures, zero automated accessibility/layout findings; external providers mocked unavailable |
| CI | Verification-only candidate packaging/PWA/public-audit steps added; no dispatch, upload or remote CI execution performed locally |

The first standard emulator invocation encountered occupied default ports; no
existing process was stopped. The suite/browser run on isolated loopback ports
passed every assertion and its child exited zero, but the CLI's post-shutdown GA4
usage-telemetry request timed out. The full test wrapper was rerun successfully
with a fresh `XDG_CONFIG_HOME=/tmp/phase7-cli-config` (no owner login/usage opt-in),
the same isolated ports and unchanged assertions. No security gate was bypassed.
An initial PWA activation wait timed out during a concurrent build; the unchanged
runner passed in isolation with its original timeout. Existing bundle-size and
Vite JSON-import advisories remain; no unrelated optimization/redesign was made.

The local fixture artifacts identify base HEAD `e7d089e` and explicitly record a
dirty working tree, so they are build verification evidence only. Generate real
candidates from the final clean reviewed commit using the actual approved public
config; never publish these synthetic artifacts. Browser evidence is under
`/tmp/studio-phase5-artifacts/` and `/tmp/phase6-artifacts/`; no private cloud data
or live device token was used. The owner-confirmed Android install belongs to
Phase 6; this phase's HTTPS staging-origin acceptance remains unexecuted.

Cloudflare execution,
DNS/certificates, live ADC/IAM, deployed rules/indexes, staging cross-client/device
acceptance and rollback execution remain owner gates, not locally certified.

References: [existing staging plan](PRACTITIONER_STUDIO_STAGING_PLAN.md),
[coordinated release](COORDINATED_ADMIN_RELEASE.md),
[runtime assessment](HOSTING_RUNTIME_ASSESSMENT.md),
[Pages advanced-mode packaging](https://developers.cloudflare.com/pages/functions/advanced-mode/),
[Functions routing](https://developers.cloudflare.com/pages/functions/routing/),
[Pages header limits](https://developers.cloudflare.com/pages/configuration/headers/),
[Firebase Admin/ADC](https://firebase.google.com/docs/admin/setup).

## Phase 7.2 additive preparation

See [traffic and Firestore optimization evidence](PHASE7_2_OPTIMIZATION_REPORT.md) for the new public read models, private change signals, index definitions, measured request reductions and remaining quota limits. Candidate preparation now includes `api/publish-read-models.mjs` and a hashed `firestore.indexes.json`. After separate owner authorization, review/apply additive rules and indexes and backfill the three sanitized public documents with the isolated staging runtime environment and `STUDIO_BACKEND_ENABLED=false` before releasing the paired shells. This is a preparation artifact, not a deployment instruction or approval. Existing desktop/Android commands remain unchanged; local seeding initializes the public models.

## Phase 7.3 ingress preparation

New candidates use the guarded hybrid edge entry and include a review-only `wrangler.json` in each shell. API ingress additionally requires `MIGRATION_MODE=node-fallback` and explicit `MIGRATION_ENABLED=true`; generated configs default to **false**. Keep the existing three staging proxy bindings, with `STAGING_PROXY_TOKEN` supplied only as a secret. Other bindings are rejected. Review placeholder project names and configuration against the separately approved targets before any upload; never run deployment commands against the current public projects. Node `STUDIO_BACKEND_ENABLED` remains a separate gate. See [migration readiness and rollback](PHASE7_3_MIGRATION_READINESS.md); full Firebase/financial backend replacement is not approved or implemented.
