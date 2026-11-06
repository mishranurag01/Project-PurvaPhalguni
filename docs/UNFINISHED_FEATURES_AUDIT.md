# Unfinished features and runtime audit

Working branch: `audit/unfinished-features-runtime-errors`, based on `origin/VISION` at `c2b94ae`.
Phase 1 commit `2628a75` was confirmed in history before Phase 2; the working tree was clean.

## Preserved Phase 1 fixes (#1–#3)

- About and Feedback participate in shared route resolution and exact Cloudflare rewrites.
- Unsupported account deletion stays disabled. No deletion request, automated purge, or 24-hour promise is presented. No actual account data is deleted.
- `/api/client-profile` verifies Firebase identity and active client authorization, validates an allowlist, and commits profile changes before reporting success. Its loading/error/success UI is preserved.

## Phase 2 resolutions

### #4 — Persistent client/practitioner messages

The existing trusted ingestion boundary is now used by `/api/messages` (authorized contacts) and `/api/messages/:peerId` (GET thread, POST message). Both portal message tabs use `PersistentMessages`; prototype message reads/writes and the fallback recipient are removed.

- Firebase ID tokens are verified with revocation checking; disabled Auth accounts are rejected. Identity is derived exclusively from the token.
- Every thread read and message write transaction rechecks both profiles, active status, the client's current practitioner assignment, and current consent. Clients cannot select another client's conversation; practitioners cannot access unassigned clients. No admin bypass was added.
- Messages persist in the existing `messages` collection with sender, recipient, deterministic conversation ID, content, server-generated ISO timestamp, and a Firestore commit timestamp (`createdAt`). Existing sender-wide rate budgeting is retained.
- Repeated requests using the same message ID and identical content return the confirmed record without another write. Reusing that ID for another sender, recipient, or content fails. The UI locks pending sends and retains the same retry key/draft after uncertain failures; no optimistic success is displayed.
- Contacts and threads reload from the backend on mount/refresh. Loading, empty, unavailable/unassigned, sending, confirmed-success, and failure states are shown. The Refresh button retrieves subsequent replies; no background polling or notifications were introduced.
- The contact list and thread are bounded to 100 records each. Read receipts/unread totals and older-message pagination are not implemented; prototype unread totals are no longer presented as live counts.

### #5 — Base-aware navigation and static hosting

`src/shared/appNavigation.ts` centralizes base-aware URL construction and base stripping. History navigation, redirects, footer/policy/error links, About/Feedback links, and public image/audio assets respect Vite's configured base. External URLs, fragment links, and root API paths remain unchanged. Already-prefixed URLs are not prefixed twice.

The existing Vite settings remain: Cloudflare builds (`CF_PAGES=1/true`) use `/`; default GitHub Pages builds use `/Project-PurvaPhalguni/`. Existing workflows were inspected and do not supply a third base configuration. Root builds retain exact `_redirects`. Repository-subpath builds emit `index.html` shells for known routes, allowing directory-style static hosts to serve direct loads and refreshes with HTTP 200 (with the host's normal trailing-slash redirect). The subpath 404 document boots the app at the original unknown URL while retaining a static base-aware Home link. Unknown URLs still receive HTTP 404.

Shared header navigation no longer pushes an intermediate Home entry before About. Browser history records the public tab, so Back/Forward restore the previous route/tab without escaping the configured base.

### #6 — Torch WebGL recovery

The original shader scene, story text, scroll beats, torch timing, and adaptive WebGL resolution remain. A separate 2D canvas draws a furnished-room fallback; it is never acquired from the WebGL canvas. A CSS background remains available if 2D initialization also fails.

WebGL initialization, shader, linking, and allocation failures select the fallback. Context loss is prevented from permanently terminating the scene: the same animation loop switches to the fallback; restoration rebuilds shaders, buffers, uniforms, and viewport without starting another loop. Reinitialization/unmount release GPU resources, and unmount cancels the frame and removes resize, preference, visibility, and context listeners. Reduced-motion changes are observed; time-driven flicker and particles freeze while scroll-driven storytelling remains available.

## Files changed

- Messaging backend: `src/server/conversations.ts`, `messageIngestion.ts`, `messages.ts`, `app.ts`, `stagingApp.ts`; staging route allowlist and `firestore.indexes.json`.
- Messaging UI: `src/services/studio/messaging.ts`, `src/components/common/PersistentMessages.tsx`, client and affiliate portals.
- Navigation/hosting: `src/shared/appNavigation.ts`, `PracticeContext.tsx`, `App.tsx`, public footer/error/booking/service components, cookie links, admin return redirect, About/Feedback pages, `vite.config.ts`, `scripts/githubPagesFallback.ts`.
- Animation: `src/features/about/scene/TorchStory.tsx` and its CSS module.
- Regression checks: `src/tests/appNavigation.test.ts`, `messagesApi.test.ts`, existing ingestion/profile/route/ingress/rule suites, `scripts/testAuditPhase2Browser.ts`, and package test scripts.

## Verification executed

- `npm run lint`: passed.
- Root production build: `CF_PAGES=1 npm run build -- --outDir /tmp/audit-phase2-root-final`: passed.
- Subpath production build: `npm run build -- --outDir /tmp/audit-phase2-subpath-final`: passed.
- Auth/Firestore demo emulators: 45 tests passed across ingestion, messaging API, route resolution, base navigation, existing client profile/deletion, and staging ingress suites.
- Security-rule suite, run separately because it clears the emulator database: 84 tests passed. Direct browser writes remain denied.
- Final combined browser suite: **30 assertions passed**, with no uncaught page exceptions. Navigation/WebGL checks use production bundles; messaging/profile checks use Firebase emulators. Evidence: `/tmp/phase2-browser-final.log` and `/tmp/audit-phase2-browser/results.json`.
  - Both bases: all nine requested routes survive direct navigation and refresh; valid routes return HTTP 200 and unknown routes HTTP 404. Internal anchors and SPA Back/Forward navigation pass.
  - Torch: unavailable WebGL, thrown initialization, and shader failure select the separate canvas; software WebGL context loss/restoration (including repeated restoration) passes; reduced-motion shader settings, single pending loop, and loop/context-listener cleanup pass.
  - Messaging: pending-write lock and no premature success, confirmed persistence after browser refresh, retained draft/no success on a synthetic 503, unassigned-send prevention, and authorized practitioner reads pass.
  - Previous fix #3: the actual client profile form saves and reloads persisted data against the emulators.

Local logs: `/tmp/phase2-verification.log`, `/tmp/phase2-browser-final.log`, `/tmp/phase2-lint.log`, `/tmp/phase2-build-root-final.log`, `/tmp/phase2-build-subpath-final.log`. The browser script writes screenshots and a JSON result to `/tmp/audit-phase2-browser` on success.

## Required production configuration and limitations

- No push, deployment, merge, production Auth operation, or live user-data write was performed.
- The Node API requires `STUDIO_BACKEND_ENABLED=true`, Firebase Admin credentials, and appropriate routing from the frontend (or configured `VITE_API_BASE_URL`). The existing health-only migration ingress deliberately remains restricted; it is not a messaging ingress. API bearer headers and supported methods must reach the Node backend.
- Deploy the added `messages` composite index (`conversationId` ascending, `timestamp` descending) from `firestore.indexes.json` before enabling production thread reads. Emulator success does not verify production index availability. Firestore Security Rules were not changed; existing server-only message-write restrictions must remain deployed.
- No automatic migration/backfill is performed. Prototype browser-memory messages cannot be trusted as delivered records. Any pre-existing persistent messages without `conversationId` need a separately reviewed backfill to appear in the new thread view.
- The UI loads the latest 100 messages and up to 100 contacts. Earlier-message/contact pagination, read receipts, real-time subscriptions, notification fan-out, and account-deletion processing remain outside this remediation.
- Static hosting tests emulate Cloudflare rewrites and GitHub Pages directory/404 behavior locally; provider deployments, CDN caches, live Firebase, and physical GPU/device behavior are not verified.
