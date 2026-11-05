# Hosting/runtime assessment — decision only, no deployment

Updated from the owner's clarification: the public website is on `https://purvaphalguni-test.pages.dev/`; `purvaphalguni.com` is not connected. Firebase Authentication/Firestore are integrated. The owner has not knowingly deployed Express/Firebase Admin, an always-on worker or a scheduler, and has not confirmed an active Oracle backend. No separate Studio deployment URL has been supplied.

Unauthenticated read-only GETs to `/`, `/release.json`, `/api/studio/session` and `/api/administration-public` returned HTTP 403 with plain-text responses from this execution environment. Consequently the deployed source revision, routing and JSON API behavior could not be independently verified. A 403 does not establish that Express exists or that these paths return the SPA elsewhere. No challenge/authentication bypass was attempted.

## Operational versus local-only

| Capability | Repository implementation | Live evidence / conclusion |
| --- | --- | --- |
| Static public website | Vite/React build | `pages.dev` hosting confirmed by owner; live content inspection blocked here |
| Firebase client sign-in and direct Firestore | Browser Firebase SDK using existing project config | Integrated per owner; independent live sign-in/data access not attempted |
| Firestore rules and administrator memberships | Source rules, admin/user records, emulator tests | Local tests do not prove deployed rules or effective live IAM; owner must compare |
| Studio installed PWA | Separate `studio` root build and root-scoped worker | No actual Studio host/device supplied; a build is not a deployment |
| Trusted booking intake, slot/confirmation, bank reconciliation and shared admin mutations | Express `/api/bookings`, `/api/studio/**` with Admin SDK | Implemented/tested locally; no confirmed production Node runtime or proxy |
| Administrator notification worker | Node CLI, FCM Admin SDK, durable Firestore outbox | Not activated in production; missing runtime/configuration/device gates |
| Shared read receipts / notification device APIs | Protected Express routes plus Firestore listeners | Trusted writes need the backend even though Firebase client listeners can operate independently |
| Client/affiliate portal data | Mixed Firebase identity and `PracticeStore` session-memory workflows | Not all visible screens are persisted production services; do not advertise local prototype writes as live backend functionality |
| Razorpay checkout/webhook | Disabled checkout plus signature-verification helpers | No enabled webhook ingestion/capture pipeline; not operational |
| Client notifications / email | Issue #30 / disabled optional boundary | Deferred/disabled |

A `pages.dev` domain is sufficient for HTTPS/PWA testing once a proper Studio build, authorized origins and backend routing are approved. A purchased/custom domain is **not** a prerequisite. Root-scoped public website and Studio builds should use distinct approved origins under the existing architecture. Do not assume `/studio` on the public site works without a separately reviewed subpath adaptation.

## Recommended architecture

Keep Cloudflare Pages for the existing public and Studio static builds, Firebase Authentication for identity, and the **same existing Firestore database** for persisted records. Host the shared Express/Firebase Admin API in a compatible Node runtime. Use a supervised worker on a VM, or bounded worker executions on a managed job runtime; persist queue state in Firestore in both cases. Avoid any new notification database or client-side privileged dispatch.

The current frontend fetches `/api/...` relative to each frontend origin. Hosting a Node API elsewhere therefore also needs an approved routing change: for example, a narrowly allowlisted Pages Function proxy to the fixed API upstream. Such a proxy is a small Workers request handler, **not** hosting Express or the continuous CLI. It must forward Firebase Bearer authorization without logging tokens, reject arbitrary upstreams/paths, preserve bodies/signatures for any future webhook, and never cache private responses. Do not create or deploy this proxy until the architecture is approved. An approved configurable API origin is another option, but requires coordinated client/CORS changes rather than pretending relative URLs reach a remote server.

For future booking/payment/admin operations, reuse the same Node application and transactional authorization/idempotency logic. Payment capture and future Razorpay webhooks must verify signatures against the original raw body, match orders/amounts/currency and persist replay-resistant events before changing payment state. Existing signature helpers alone are not a payment backend. No such business operations are introduced in this audit.

## Free / lowest-cost choices (reviewed 2026-10-31)

| Option | Fit and cost boundary | Recommendation |
| --- | --- | --- |
| Local Node + emulators | No cloud spend; not continuously available to Android over the public internet | Verified development option while infrastructure approval is withheld |
| Oracle Always Free VM, **if** the owner verifies an eligible active tenancy/shape/capacity | Can run native Node API and supervised worker together; owner maintains OS, TLS, backups and firewall. Free-tier availability/quotas are not guaranteed. Current official A1 allowance describes 2 OCPUs/12 GB equivalent; do not rely on older 4/24 claims | First investigate if strict zero cloud spend is required; do not assume the previously explored VM exists or provision anything automatically |
| Google Cloud Run API + bounded Cloud Run Job / approved scheduler | Best fit for existing Node/Admin SDK and future webhooks; managed identity and scale-to-zero API. Requires approved billing and quota/cost controls, with possible build, registry, scheduler and networking charges even when compute is within free allowances | Preferred managed architecture if billing approval is granted. Use `--once`/bounded jobs, not the current infinite loop on an idle request-billed service |
| Render Free web service | Supports Node experiments, but sleeps after 15 minutes idle and can take about a minute to wake; free-service restrictions make it unsuitable for reliable background dispatch/production webhooks | Preview only; not a production notification reliability recommendation |
| Cloudflare Workers / Pages Functions | Free plan exists; paid Workers starts at a minimum $5/month before usage overages. Request runtimes and partial Node compatibility do not make this Firebase Admin/Firestore gRPC/continuous process a drop-in deployment | A fixed upstream proxy is reasonable after approval. A direct REST/Workers backend would be a separately reviewed port, not an assumed free replacement |

FCM itself has no provider charge; Firestore reads/writes and hosting are separate. The current polling approach also scans retained notification history, so traffic/history volume, scan frequency, quotas and retention need owner review before activation. This audit removes redundant unchanged cursor writes without changing delivery cadence or retention. No claim of unlimited zero-cost operations is made.

Cloud Run must not run an infinite `setTimeout` worker under request-based CPU allocation and be assumed to work while idle. Choose bounded authenticated job executions/scheduling, or an explicitly approved always-allocated runtime. Scheduling privileges should be service-identity/IAM based; never expose a public privileged send endpoint. Cost estimates require the actual region, workload, quotas and owner budget. No paid/free resource is purchased, provisioned or modified here.

## Decisions required before activation/staging deployment

1. Confirm whether any eligible Oracle VM actually exists, or approve an alternative Node runtime/billing model. No SSH credentials or service-account keys in chat/Git.
2. Supply/approve a Studio `pages.dev` origin, backend URL, routing/proxy approach, Firebase Auth domains and exact origin allowlists. Custom-domain connection can remain deferred.
3. Approve server-only credential/IAM placement, worker scheduling/supervision, project/region/index verification and budget/retention controls.
4. Approve a one-device production test only after runtime/configuration is established. Follow `PHASE5_ACTIVATION.md`; actual Android display remains pending.

Sources: [Cloudflare Pages Functions](https://developers.cloudflare.com/pages/functions/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [Oracle Free Tier conditions](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm), [Cloud Run pricing](https://cloud.google.com/run/pricing), [Cloud Run billing/CPU allocation](https://docs.cloud.google.com/run/docs/configuring/billing-settings), [Render free-service restrictions](https://render.com/docs/free).
