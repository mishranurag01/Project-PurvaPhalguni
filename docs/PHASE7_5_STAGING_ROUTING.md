# Phase 7.5 routing checkpoint

## VISION local completion review — 2026-11-05

**NOT READY.** Started on clean `VISION` at `185514a69c935b0ec69c62f09fdd32058a61be30`; fetched origin and independently matched its VISION ref. Reviewed Phase 6 QA/audit, Phase 7 preparation/optimization/migration/hybrid reports and the stacked integration evidence before editing. No Phase 8 work, push, deployment, infrastructure change, rules publication, payment/notification activation or production-data access.

Targeted fix: `studio/public/_headers` now marks `/release.json` and `/RELEASE_COMMIT` no-store, matching the website. Cached Studio metadata could otherwise misidentify a deployed paired release. `src/tests/appRoutes.test.ts` checks both metadata paths in both frontends. UI, authentication, rules, booking/payment logic and PWA caching code are unchanged.

Verified this review:

- `npm run lint`: PASS.
- Focused routing, Render, staging ingress, staging and migration suites: **24 passed, zero failed/skipped**. Initial sandbox IPC failure was rerun outside the sandbox; it is not counted as an application failure or pass.
- Cloudflare-root website production build and Studio `--mode release` build: PASS, using the existing public Firebase Web config only. `ADMIN_RELEASE_ENV=production` paired release verification: PASS; artifacts identify the starting revision above, project `purvaphalguni092`, production build mode and contract 1. Production build mode does not establish that the project or deployed services are production-approved. Initial sandbox Git subprocess failure was resolved by rerunning outside the sandbox. Existing bundle-size and future Vite config-loader warnings remain.
- Built artifacts: PASS for matching release markers, no-store metadata in both outputs, all 24 exact SPA rewrite entries, no wildcard rewrite and byte-identical standalone 404. These assertions do not certify Cloudflare HTTP behavior.
- Tracked-file credential-marker/path scan: no private credential detected; the sole private-key marker match is an intentional rejection-test string in `studioPwa.test.ts`. Public Firebase Web configuration is not a server credential. This bounded scan is not a history/provider secret audit.
- Fresh read-only staging probes: website `/release.json` **404 HTML**; Render `/healthz` **200 JSON**, `process-ready`, `preview`, contract 1, reported release `26bdfbcbe0bf8591d29075d2931c1542a3bcb0c7`. Health does not prove Firebase permissions, authenticated API readiness or independently establish deployed source identity. Sandbox DNS failure was rerun with network access.
- `git diff --check`: PASS. Broad emulator/browser suites were not repeated for this static-header change; the integrated 355-test pass remains historical evidence in `STACKED_INTEGRATION_20261104.md`.

Mandatory remaining gates:

1. Obtain owner approval and authenticated Cloudflare/Render deployment access; inspect account/zone/routes and rollback versions, then deploy reviewed paired artifacts and separately approved ingress. Verify live release identity, direct/reload SPA routes, unknown-path HTTP 404, missing assets, API separation and Firebase auth-handler behavior. Live website metadata is currently absent.
2. Supply/approve the actual Studio HTTPS origin and its routing, Firebase authorized domains/public configuration, and matching server-side origin/token configuration. Current health-only ingress is deliberately disabled/unrouted by default; it cannot provide full Studio APIs. Default Studio builds use demo emulators; publish only an explicitly configured release candidate.
3. Verify Render Firebase service identity/IAM with the existing read-only permission probe; inspect approved deployed rules/index readiness and coordinate any publication/read-model preparation under separate approval. Do not infer deployed security from source rules or local tests. The acknowledged development-only Firebase project is not evidence of production isolation or approval.
4. Complete authenticated staging E2E for login/revocation, Admin/Studio synchronization, booking concurrency and manual payment review with approved synthetic fixtures; complete deployed PWA/offline/reconnect, actual Android and manual accessibility acceptance. Authorize any live notification/device test separately; payments and notifications remain unactivated.
5. Review measured cloud CPU/quotas, Render cold starts, Firestore read budget and remote CI before sign-off. Existing high-side free-quota limits and populated-review accessibility limitation remain in the Phase 7.2 report; local compilation cannot close them.

Local outputs are verification-only and predate the final documentation/header commit. Rebuild and reverify at the approved deployment revision. No production readiness or cloud acceptance is claimed.

## Earlier routing implementation checkpoint

Local fixes only; no push, deployment, DNS, Firebase or production changes.

- Replaced obsolete GitHub Pages redirect with a standalone, responsive cosmic 404 requiring no JavaScript or network requests. Client navigation uses the matching cosmic view and explicit unknown-route state.
- Cloudflare-mode website builds emit an exact `_redirects` allowlist, including trailing-slash variants, for login, policy/privacy/terms, client/admin/affiliate aliases, Ayurveda doshas and Ram Shalaka. No catch-all, API, asset or authentication-handler rewrite. Portal authorization remains unchanged. Unknown portal descendants/prefix lookalikes no longer resolve to authenticated portal shells.
- Homepage tabs, Observatory/JHora and the existing 1.5-second Sixfold deferral remain unchanged. Intro is limited to the homepage so it cannot obscure the unknown-route view.
- Existing Vite release plugin already generates public `release.json` and `RELEASE_COMMIT`; no replacement/fixture is necessary. Added no-store headers. Read-only staging `/release.json` returned **404 HTML**. The actual Cloudflare-mode build emitted both metadata and route artifacts successfully. Missing live metadata means the deployed artifact/configuration cannot be verified from that endpoint; identifying the current Pages deployment/upload directory requires later authorized deployment inspection. Do not upload older build-only staging fixtures.

Verification: 4 focused routing/static-404/release tests passed; `npm run lint` passed; `CF_PAGES=1 npm run build` passed; built-artifact assertions and `git diff --check` passed. Initial sandbox test child failed without diagnostics; the same focused suite passed outside the sandbox. Build emitted bundle-size/timing warnings, without errors. No full Firebase/emulator suite or browser/Cloudflare deployment run was required or claimed for this bounded routing change.

Remaining gates: owner review/approval to push and deploy the actual website artifact; verify direct-route reloads, unknown-path HTTP 404, API ingress and authentication in real Cloudflare staging. Worker `/api*` routing must remain separate. Local output `dist` is verification-only; nothing was deployed. Live release metadata remains absent until a reviewed deployment supplies the current artifact. Full Phase 7.5 staging acceptance remains blocked by prior infrastructure/IAM/E2E gates.
