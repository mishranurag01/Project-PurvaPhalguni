# Phase 7.4 — hybrid staging checkpoint

**Staging deployed: NO. Phase 7.5: NO-GO.** Baseline `0adf883` was verified clean; work is on `feature/phase7-4-hybrid-staging`. Staging deployment is approved by the owner **only after isolation and cost verification**. No deployment, cloud configuration, DNS change, Firebase rules/index publication, backfill, billing activation, branch push or merge occurred.

## Read-only resource discovery

| Requested identifier | Status | Evidence |
| --- | --- | --- |
| Cloudflare staging project | **MISSING from verified access** | Official Wrangler `whoami --json` returned `loggedIn:false`; no existing Cloudflare credentials/config or connected browser console was available. No project name inferred. |
| Current staging Firebase project ID | **MISSING from verified access** | Authenticated `firebase projects:list --json --non-interactive` succeeded, showing only `purvaphalguni092` and `platinum-sanctuary-n9v0l`. The first is protected production; the owner explicitly excluded Platinum Sanctuary as old/unrelated. Neither was selected or accessed for data. |
| Website staging origin | **MISSING** | Only example domains and the protected current public site appear in deployment records. |
| Studio staging origin | **MISSING** | No approved target mapping exists locally. |
| API HTTPS staging origin | **MISSING** | No real configured upstream; examples are not deployed endpoints. |
| Node host/access alias | **MISSING** | No staging host/runtime file or SSH alias found. Oracle existence/availability is not assumed. |
| Rollback snapshot of current staging | **MISSING** | Cannot identify/read the current target configuration or deployment versions without verified targets/access. Prepared local rollback instructions are available. |

These labels describe missing **identification/access**, not proof that the newer resources do not exist. They may belong to another account. There is no ambiguous candidate to silently select. The current staging Firebase ID has been requested from the owner; further cloud discovery/deployment is gated on that answer and correct account access.

Verified repository remote: `https://github.com/mishranurag01/Project-PurvaPhalguni.git`. Local target files/environment bindings were absent. Read-only GitHub discovery found only the `github-pages` repository environment and no repository variables containing a newer mapping. Existing staging manifests remain `BUILD_ONLY_NOT_FOR_DEPLOYMENT`; their example domains are not actual staging URLs.

**Actual verified staging URLs: none.** `https://purvaphalguni-test.pages.dev` is the existing protected public website, not an authorized staging substitute. The `.firebaserc` default points to production: future Firebase publication must use an explicit, separately verified staging `--project` and the reviewed candidate rules/index snapshot. Do not use CLI defaults.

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
| Website/navigation/pricing, Observatory/JHora | No staging endpoint available; **NOT RUN against staging**. No external JHora/customer data request sent. |
| Firebase login/logout/revocation/disabled users | Missing verified staging project/identity; **NOT RUN against staging**. Local native check proves identity is required, not live Firebase verification. |
| Studio/admin sync and public projections/change signals | **NOT RUN against staging**. No read-model publication or `profileFeedReady` change performed remotely. |
| Firestore permissions/rules/indexes | **NOT PUBLISHED**, deployed state/index readiness **UNVERIFIED**. No production database access. |
| Booking/double-booking/manual UPI review | **NOT RUN against staging**. Local operation-body forwarding deliberately returns the disabled backend status and makes no financial/database mutation. |
| Notifications | No verified safe target; **NOT SENT**, delivery/recovery remain unactivated. |
| Offline/PWA/mobile/accessibility | No staging origin/device acceptance possible; **NOT RUN against staging**. Existing Phase 7.2 review-date contrast limitation remains recorded. |
| Worker CPU, actual API/Firestore quota consumption | **UNMEASURED in cloud**. Local size-limit checks do not certify 10ms CPU or cloud quotas. |

No infrastructure was provisioned and no paid service/billing was enabled. The temporary local Node bridge is not a hosted backend and does not establish a free cloud host. The Phase 7.2 high-side Firestore/capacity risks still apply; ₹0/month is not guaranteed.

## Minimum unblock steps and controlled continuation

1. Owner identifies the **new current staging Firebase project ID** and authenticates the existing CLI to an identity authorized to see that project. Do not grant production data access or paste credentials. Platinum Sanctuary stays excluded.
2. Authenticate locally to the intended existing Cloudflare staging account with least-privilege inventory access. Then list actual Pages/Workers targets and review their origin/config/plan metadata; select only the verified isolated staging projects. No production target or purchased/custom domain is necessary.
3. Identify the existing Node host/access alias and HTTPS API origin, verify zero-cost eligibility/operational status and staging-only runtime ADC/IAM, and confirm both frontend HTTPS origins. Do not assume an Oracle VM exists. If there is no eligible existing host, stop for a specific architecture/setup decision; do not provision paid alternatives.
4. Read and retain current staging deployment versions, non-secret bindings, rules/index manifests and compatible Node artifact as a rollback baseline. Preserve secret values in their owner store, never Git/logs.
5. Only after those gates pass, resume the already-approved staging procedure in the Phase 7.3 report: generate a clean-commit real candidate, verify package/project/origins, install compatible Node with gate off, publish explicitly targeted staging rules/indexes, wait for readiness, run guarded staging backfill, release paired shells with edge off, verify health/direct-ingress/auth denials, then enable the two gates for synthetic acceptance. Delivery and real payments remain off. Use the existing Node backend for all privileged Firebase operations.

## Rollback and recovery

No remote rollback is needed now: **nothing was deployed or published**. The native local test verified `MIGRATION_ENABLED=false` stops new API forwarding while static assets continue serving.

For the future approved pilot: disable the edge gate, then stop Node API writes with its gate; inspect uncertain in-flight operations using their original idempotency keys/audit versions. Restore the retained compatible paired shells and Node release/bindings; preserve additive public read models/signals/indexes and audit/payment/booking records. Never delete records or weaken rules to recover. API gates do not freeze native Firebase profile/consent operations. Activate waiting PWA updates only after drafts are safe. Re-enable gates only after fresh project/contract/auth/sync checks; rotate both ingress-secret ends together if required.

**Phase 7.5 remains NO-GO until the real isolated staging environment is identified, deployed and its required E2E/security/cost checks are recorded.**
