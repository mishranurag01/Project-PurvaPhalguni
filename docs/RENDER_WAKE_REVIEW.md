# Render wake-up review

Local implementation only. No deployment, auto-deploy activation, environment edits, Firebase rules changes or merges are part of this work.

## Flow and security

User activation → `GET /api/wake` on the current Pages origin → private Cloudflare budget service → dedicated bounded health-only fetch with the existing proxy validation policy → exact `https://purvaphalguni-api-staging-v2.onrender.com/healthz`.

The public standard Pages Function and prepared staging `_worker.js` use the existing migration gate. The independently deployed Studio Pages Function uses its existing `STAGING_STUDIO_ORIGIN` configuration and exact two approved Studio origins; it does not enable or change the Studio API proxy. Origin validation, HTTPS checks, private proxy token validation and the existing API route policy remain in place. The new edge-only path is not added to the Node API mutation allowlist. It rejects POST, queries and cross-origin browser requests. Render requests are constructed from scratch, with no visitor credentials or cookies. Only `{status:"process-ready"}` is returned after a successful JSON health response. This means process liveness, not Firebase access, payment readiness or administrator membership. Render health no longer returns its release ID or admin contract. No database reads/writes, keep-alive traffic, server creation or redeployment occur.

Each page runtime joins a pending wake promise, with a five-second minimum between starts. Completed results are not cached as readiness. Different tabs/users can issue separate checks; edge rate limits bound these requests. Navigating within the app does not abort a shared wake request or another API operation. Leaving the document can terminate its fetch; there is no unload retry, beacon or background job.

The private budget Worker uses Cloudflare native rate limits: 3 requests/10 seconds/client IP and 60/10 seconds total per Cloudflare location, shared by both Pages projects through one service. These are Cloudflare's permissive, location-local abuse budgets, not an exact globally serialized quota or shared health cache. No unsafe isolate Map, KV read-modify-write or Firestore tracking is used. Missing/broken bindings fail closed. IP addresses are used only as ephemeral rate keys, not application logs.

Health upstream timeout: 60 seconds. Browser timeout: 65 seconds. Budget service timeout: 3 seconds. There is no automatic retry. Studio's timer starts at 00:00 and caps at 00:30 even if health succeeds earlier; status is separate. At 30 seconds a pending request says “Still waking”; a late validated response can still change it to “Online (last check)”. Failed/timed-out checks offer manual rechecking. An earlier successful check is explicitly a last check, not a permanent readiness guarantee.

## Public triggers

- Hero: local curated affirmation, immediate reveal, close/reopen. Changes at 04:00 Asia/Kolkata even while open; no external API. Date calculation is independent of the visitor's timezone.
- Actual sign-in route and registration/login mode controls start a non-blocking check. Firebase remains independent; credentials never enter this path.
- Shared booking selection covers six-card gallery and services page, preserves selected service/pricing, and refuses inactive services. General booking navigation also starts a check. No booking or consultation mutation is dispatched by the wake feature.
- Studio: compact wrapping control below header, plus the access screen so a sleeping backend does not hide the control behind membership verification. No health response is supplied to the administrator session state machine.

Existing 15-second API deadlines, mutation idempotency keys, consent and payment gates remain intact. Studio network errors now explain a possible cold start; temporary failures retain Firebase sign-in and allow manual membership-verification retry. No mutation is automatically replayed.

## Owner configuration after review

1. Review both feature branch diffs. Build the Render candidate from the public branch and the independently deployed Studio candidate from its feature branch using the existing offline staging workflow. Use `staging:prepare` for the migration worker artifacts; ordinary frontend build output alone does not include the guarded Studio API proxy.
2. Review `deploy/staging/wake-budget.wrangler.json`. Reserve unique account namespace IDs (the sample IDs 10001/10002 must not collide with other rate-limit budgets). Explicitly deploy this private Worker only after approval. Keep `workers_dev:false`, `preview_urls:false`, no routes, no cron and no public custom domain. It has no secrets or upstream access.
3. Bind both Pages projects' `WAKE_RATE_LIMIT` service binding to `purvaphalguni-wake-budget`. `migrationPagesConfig` includes this binding for prepared candidates. Native rate-limit bindings belong on the private Worker, not directly on Pages. Public standard Pages Functions builds need the same service binding and existing staging variables. The independently deployed Studio build retains its current Functions deployment: add `functions/api/wake.ts` and the service binding alongside the existing Studio proxy, preserving `STAGING_STUDIO_ORIGIN=https://studio-purvaphalguni.pages.dev`, `STAGING_API_ORIGIN`, and `STAGING_PROXY_TOKEN`. Its wake Function accepts only the two Studio hosts already approved by that proxy. Do not replace its current Functions deployment with the generic migration worker or change its API allowlist.
4. Keep the current secret `STAGING_PROXY_TOKEN`, exact `STAGING_API_ORIGIN`, and approved `STAGING_FRONTEND_ORIGINS`. Keep migration switches unchanged until the owner explicitly approves activation through the existing deployment process. No new Render variables are needed. Do not add production hosts to the allowlist to make this feature work: it is intentionally staging-only under the current approved security policy.
5. Deploy reviewed backend health sanitization and frontend/edge candidates manually after approval; verify actual sleeping/awake behavior over HTTPS and the service binding with concurrent users. Local synthetic tests cannot prove live Cloudflare rate accounting, mobile installation or Render cold-start duration.

Cloudflare reference: [Pages service bindings](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings), [native rate-limit semantics](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

## Verification notes

The initial focused run identified an existing stale `renderStaging.test.ts` assertion that expected the already-approved Studio custom domain to be protected. Only the test was corrected to match the current owner-approved policy; no origin policy was broadened. Authentication suites require local emulators; running them without emulators correctly refuses live Firebase.

Test evidence and final branch references are reported with the implementation handoff. Build warnings about large chunks, JSON import attributes and the existing CosmicErrorPage dynamic/static import are unrelated to this feature.

The Studio feature branch contains the shared infrastructure and Studio control only. The public affirmation and public activation wiring are delivered on the public feature branch; do not deploy the public application from this Studio branch.

## Changed files and local evidence

- Edge: `deploy/staging/wake.ts`, `wakeBudget.ts`, `wake-budget.wrangler.json`; proxy routing in `deploy/staging/proxy.ts`; migration binding configuration and environment allowlist; `functions/api/wake.ts`.
- Shared client/session: `src/services/renderWake.ts`, `src/services/adminSession.ts`, `src/services/studio/studioApi.ts`, `src/components/admin/AdminAccessGate.tsx`.
- Studio: `studio/src/RenderWakeControl.tsx`, `studio/src/App.tsx`.
- Verification: `src/tests/renderWake.test.tsx`, `scripts/testRenderWakeBrowser.ts`, `package.json`, and this document.
- Public branch additionally: `src/utils/dailyAffirmation.ts`, `src/components/public/DailyAffirmation.tsx`, `HeroSection.tsx`, `src/App.tsx`, `UnifiedLoginPage.tsx`, `PracticeContext.tsx`, backend `stagingApp.ts`, and the health/policy assertions in `staging.test.ts` and `renderStaging.test.ts`.

Validation: TypeScript (`npm run lint`) and frontend builds passed on both branches. Public full `npm run test:all` passed with local Auth/Firestore emulators: 266 application tests, 16 security tests, 84 rules tests. After final edge/profile changes, focused wake/ingress tests passed: 27 public, 25 Studio. Browser acceptance passed non-blocking affirmation/auth/registration/booking and Studio timer/readiness at 320, 390 and 1280 pixels, plus failure/recheck cooldown. Existing Studio PWA browser regression passed 7 checks (cache privacy, offline/online authorization boundary, worker updates and synthetic receipt behavior). No real notification was delivered. `npm run check:migration` passed the browser-only edge dependency graph check. Cloudflare deployed bindings and physical Android/iOS installation remain owner acceptance steps.

Reproduce browser checks after building with `CF_PAGES=1 npm run build:admin` (public branch) or `npm run build:studio` (Studio branch), then `npm run test:wake:browser`. Playwright must be available locally; it is an existing environment testing tool, not a new shipped application dependency. No live external provider is used by the browser fixtures.
