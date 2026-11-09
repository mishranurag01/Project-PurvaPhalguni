# Eta — browser headers and repository-only cloud assessment

Phase η verdict: PASS for repository/local scope. L-02 is addressed in source. This is a local verification and repository control
inventory, **not verification of production configuration or readiness**. No
production endpoint, Firebase/Cloudflare console, IAM diagnostic, credential file
or secret value was accessed. No infrastructure or credentials were changed.

## Headers and compatibility

public/_headers and studio/public/_headers now contain an enforced CSP,
frame-ancestors 'none', X-Frame-Options DENY, nosniff, HTML Referrer-Policy
strict-origin-when-cross-origin, a restricted Permissions-Policy, and host-only
HSTS max-age=86400. There is no includeSubDomains/preload commitment. Camera and
microphone are denied; public geolocation remains self-only for the existing
location feature, while Studio denies it. COOP same-origin-allow-popups retains
Firebase popup compatibility; COEP is intentionally not enabled for external
fonts/media/auth. API JSON/errors use default-src/base-uri/form-action/frame-
ancestors 'none', no-referrer and no-store, including malformed-body errors.

CSP blocks inline scripts, unsafe-eval, plugins, arbitrary frames/connections,
and foreign framing. Explicit requirements:

| Resource | Allowed source / reason |
| --- | --- |
| Application JS, service workers, manifests, narration | self; actual English/Hindi Opus files are local |
| Google auth helper scripts | apis.google.com and www.gstatic.com; Firebase SDK is otherwise bundled |
| Firebase auth iframe | Exact selected public authDomain, never *.firebaseapp.com |
| Firebase network APIs | Exact identitytoolkit, securetoken, firestore, firebaseinstallations, fcmregistrations and fcm.googleapis.com hosts |
| Fonts | fonts.googleapis.com CSS and fonts.gstatic.com font files |
| Firebase diagnostic image | Exact www.google.com/images/cleardot.gif path, discovered by browser validation |
| Tarot illustrations | commons.wikimedia.org and upload.wikimedia.org |
| Decorative video | framerusercontent.com |
| Existing public chart/location APIs | Exact JHora Run host and ipinfo.io |
| Optional separately hosted client API | Explicit VITE_API_BASE_URL HTTPS origin, validated without userinfo/query/fragment; no wildcard |
| Styles | self, fonts.googleapis.com and unsafe-inline **styles only**: existing React/Framer style attributes, custom CSS/style blocks and the static error page need this exception |
| Images | self plus data:/blob: for local/embedded image content; no script permission is granted by these image-only sources |

Local Studio builds alone add exact loopback Auth/Firestore emulator endpoints
and their auth helper frame. Checked-in/release policies do not allow loopback.
The Vite build plugin generates headers from the selected public Firebase config,
so preview domains remain exact. Offline staging packaging now preserves those
built policies instead of replacing the public policy with cache-only rules.
Optional Express HTML hosting reads the same built global policy. Worker/API
responses set their own restrictive headers; static _headers is not assumed to
cover generated responses. Release/API/private/error responses retain no-store. The generic public offline
page uses no-cache so the explicit SW public-shell cache can retain it. The
complete generated base header policy participates in the shell cache revision,
preventing stale CSP after a policy update. A synthetic no-cached-fallback SW
error uses restrictive CSP/nosniff/frame/referrer headers. SW update rules are
preserved. No private records enter the public-shell cache.

Cloudflare applies _headers to static responses, not Pages Functions-generated
responses; the configured Worker routes cover API paths and leave static assets
on the static path. Redirect/platform-generated responses still need deployment
verification. GitHub Pages does not implement Cloudflare's _headers: no equivalent
HTTP-header coverage is claimed for that alternate host. See the
[Cloudflare header scope](https://developers.cloudflare.com/pages/configuration/headers/).

## Control inventory

VERIFIED below means source/local-test verification only. CONFIGURED BUT
UNVERIFIED means declared intent/configuration whose deployed state was not
inspected. MISSING means missing repository evidence/control, not proof that an
operator has not configured it independently in the cloud.

| Control | Classification | Evidence / outstanding requirement |
| --- | --- | --- |
| Public/Studio/404/offline security policies | VERIFIED locally | Shared policy, generated _headers, browser and artifact tests; deployment remains unverified |
| API/Worker success/error header construction | VERIFIED locally | Header middleware precedes JSON parsing; denied/disabled Worker paths set explicit headers |
| Firebase SDK Auth and server verification | VERIFIED locally | Public config, revoked-token verification and current role/status checks; prior Alpha–Epsilon emulator evidence retained |
| Enabled providers, authorized domains, password policy, recovery/MFA | CONFIGURED BUT UNVERIFIED / MISSING MFA enforcement evidence | No console state read; owner must check the actual intended domains and provider/recovery policy |
| Real Google popup/redirect browser behavior | CONFIGURED BUT UNVERIFIED | Local mocked helper script/frame/API channels pass; no real OAuth account used. Verify browser storage behavior before deployment; see Firebase redirect guidance if a redirect fallback is enabled |
| Firestore rules/index declarations and authorization | VERIFIED locally | firebase.json, firestore.rules/indexes, prior 91-rule emulator result; no rules changed in Eta |
| Deployed rules, indexes, project/database edition | CONFIGURED BUT UNVERIFIED | Source is not proof of cloud publication or matching live revisions |
| App Check initialization and custom API enforcement | MISSING | No App Check client initialization or backend token enforcement in repository. Do not enable cloud enforcement until compatible client/proxy/server changes are approved and tested |
| Firebase Storage feature usage | NOT APPLICABLE currently | Public storageBucket identifier exists, but no getStorage/upload/download integration found |
| Storage bucket access policy | MISSING evidence | No storage.rules/deploy target. Owner must verify whether a bucket exists/is used and its actual access policy before introducing uploads |
| Server identity loading and browser separation | VERIFIED in source | firebaseAdmin uses ADC or a server-only service-account JSON environment input; public config validation and separate edge/Node artifacts are retained. No credential file/value was opened |
| Runtime IAM roles, key restrictions and principal isolation | CONFIGURED BUT UNVERIFIED | Required capabilities documented, but no reviewed IAM bindings/IaC or successful live attestation. Existing diagnostics were inspected, not executed |
| Cloudflare API allowlist, fixed HTTPS upstream and secret/origin gate | VERIFIED in source/local tests | deploy/staging/proxy.ts, migration/health gates, bounded body/deadline, redirect refusal, stripped cookies/forwarded headers |
| Actual Worker routes, DNS, custom-domain certificates and gate state | CONFIGURED BUT UNVERIFIED | Build-only Wrangler/config templates exist and gates default off; no account/zone/route was queried |
| HTTPS and HSTS deployment | CONFIGURED BUT UNVERIFIED | Host-only HSTS policy plus TLS1.2/1.3 nginx template. Production Node listener itself is HTTP; approved TLS ingress and network isolation must be verified |
| Direct backend firewall/security-group isolation | MISSING repository evidence | Do not infer origin isolation from frontend CORS or source proxy checks |
| API/private-data cache restrictions and SW allowlist | VERIFIED locally/source | no-store on API/metadata/errors; Studio SW caches public shell only. No clinical or auth records deliberately cached |
| Cloud/zone cache rules, WAF/rate limits and injected analytics | CONFIGURED BUT UNVERIFIED | No cloud settings queried. Review platform script injection against exact CSP sources; do not add wildcard/eval exceptions to silence it |
| Isolated backups, retention/PITR and restricted backup principals | MISSING repository evidence | Application rollback documents do not establish data backups or restore ability |
| Recovery/rotation readiness procedure | CONFIGURED BUT UNVERIFIED | Plan below; no data restore, rotation, credential inventory or recovery drill was performed |
| GitHub Pages HTTP header application | NOT APPLICABLE to _headers | Use a header-capable host/proxy if this alternate deployment is selected; frame-ancestors cannot be supplied by a meta tag |

[Firebase redirect storage guidance](https://firebase.google.com/docs/auth/web/redirect-best-practices)
is an operational reference, not evidence that a real provider flow passed here.

## Operational requirements and recovery readiness — plan only

1. Owner must record the intended website/Studio/API origins, deployed revisions,
   TLS certificates, exact Firebase project/database, actual authorized auth
   domains, rule/index revisions, App Check/MFA policy and least-privilege runtime
   grants. Do not use the repository's project/domain defaults as live evidence.
2. Review actual response headers on approved staging before publication, including
   real provider login, errors/redirects and cache behavior. Avoid duplicate CSP
   policies from zone transforms. HSTS starts host-only at one day; increasing it,
   adding subdomains or preload needs a separate readiness decision. There is no
   CSP-report collector configured; do not send reports to an unapproved third party.
3. Define RPO/RTO, backup schedule, retention and deletion policy. Isolate backup
   storage/administration from the app principal; application compromise must not
   permit deleting backups. Include users/admin membership, consent/withdrawal
   evidence, bookings, payment/bank evidence, idempotency aliases/budgets, events
   and notification delivery state. Storage objects need a separate policy if used.
4. Restore only into a separately approved isolated test environment. Disable
   payment/provider sends and notification workers. Reconcile current account
   restrictions, revocations and withdrawal history before reopening access;
   restoring an old snapshot must not revive revoked rights or replay deliveries.
   Verify ownership, counts, consent, payment references and idempotency before
   declaring recovery. Record drill evidence without private data in Git.
5. Credential rotation requires an authorized operator inventory (key IDs and
   owners, never values in reports), a staged replacement with least privilege,
   health/authorization checks, runtime cutover, then retirement of the old key.
   Prefer short-lived workload identity where supported. Keep backup access
   independent. Public Firebase browser identifiers and public VAPID keys are not
   Admin private keys; do not rotate them merely for appearing in a client bundle.
6. Keep paired website/Studio/backend release and cache revisions consistent during
   recovery. Do not roll authorization/rules back to vulnerable versions. Actual
   credential retirement, Firebase Auth revocation, backup provisioning and
   production restoration are outside this phase and were not performed.

## Local verification

The focused header/routing suites plus affected PWA cases pass 42 distinct tests
(24 header/routing and 18 PWA); the final affected header/PWA run passed 22/22.
Chromium performs 12 checks with zero
unexpected page errors and zero external requests: actual app routes, decoded
mock fonts, actual English/Hindi narration, mocked Firebase/helper/API channels,
Studio SW registration and actual cached offline response headers, error pages,
inline/eval/foreign-fetch blocking and
frame-ancestors rejection. Negative scripts run as ordinary same-origin fixture
scripts, not privileged DevTools eval. This is not a real OAuth-provider test.

Both production frontend builds and offline staging candidate compilation /
verification pass. Generated fixture policies retain the exact preview Firebase
auth domain and no emulator exceptions. Header lines remain below Cloudflare's
limit. Lint/typecheck and diff checks pass. Alpha–Zeta business/rules suites are
reused unless directly affected; no production calls or deployment were made.

Final API case-variant/malformed-body regression passed (1/1); final lint/typecheck, diff checks and offline staging artifact verification passed. No remaining local test failure is claimed. Production operational readiness remains unverified.
