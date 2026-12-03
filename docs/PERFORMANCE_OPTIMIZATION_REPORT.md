# Performance Optimization Report

Branch: `clean-code`

Baseline commit: `551be39cd81d010e72f1f5c74c64ddc33e06f808`

## Measurement method

Both production builds were measured from the same checkout before and after the changes. Build output directory sizes use `du -sb` after ordinary builds. Initial JavaScript includes the entry, generated HTML modulepreloads, and the entry's recursively static ESM dependencies; dynamic imports are excluded until their features activate. This separates first-navigation transfers from files present only in the complete build. Gzip sizes use Node's gzip implementation on the generated files. Initial CSS reports generated app CSS; the public page also links the existing 35,966-byte `public/fonts/public-fonts.css` stylesheet. Browser network waterfalls and field metrics were not available in this pass, so image/font requests beyond generated HTML references and runtime timings are not inferred.

Build duration is wall time for `npm run build:admin` (public and Studio), with three runs per side. The baseline times were 16.91, 3.56, and 3.71 seconds; the first was a cold/noisy run while other audit work was running. The after times were 3.74, 4.24, and 3.60 seconds.

## Before and after

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Public output directory | 23,807,757 bytes | 23,808,508 bytes | +751 bytes |
| Studio output directory | 1,458,014 bytes | 1,458,704 bytes | +690 bytes |
| Public initial JavaScript | 986,680 bytes / 299,522 gzip | 394,025 bytes / 123,495 gzip | −592,655 bytes / −176,027 gzip |
| Public initial JavaScript files | 7 | 7 | unchanged |
| Public generated CSS | 145,263 bytes / 26,971 gzip | 145,263 bytes / 26,971 gzip | unchanged |
| Studio initial JavaScript | 887,710 bytes / 267,825 gzip | 808,364 bytes / 243,703 gzip | −79,346 bytes / −24,122 gzip |
| Studio generated CSS | 229,891 bytes / 112,597 gzip | 229,891 bytes / 112,597 gzip | unchanged |
| Combined build wall time, median | 3.71 s | 3.71 s | unchanged |

Warm build ranges were 3.56–3.71 seconds before and 3.70–3.74 seconds after. The build-time difference is within run variance; the optimization target was the browser's initial transfer, not build speed.

## Public website

The original HTML preloaded the Firebase chunk (574,547 bytes, 170,683 gzip) for every public route. The homepage entry itself was 400,374 bytes (123,858 gzip). The first post-optimization report counted the entry and HTML modulepreload links, but missed Firebase because it remained a static ESM dependency of the entry. The final readiness pass moved the settings-only Studio API import into the settings-save action. The rebuilt homepage entry no longer imports Firebase, and Firebase is first requested when deferred public data starts. Current initial JavaScript is 394,025 bytes (123,495 gzip), across the entry and six small support files. Messaging remains outside the shared Firebase group, so its code is requested only by its notification feature.

The public provider now starts the service catalog and public settings/reviews subscriptions 350 ms after its first render. Home auth restoration starts after 1.5 seconds; login, protected routes, and booking start it immediately. The catalog and public projection still use their existing shared Firebase subscriptions and API fallback behavior. Booking, receipt verification, client/affiliate portals, authentication, and payment code remain available through their existing dynamic feature paths. `PracticeContext` dynamically imports the Studio API client only when the settings-save action runs, keeping it out of the homepage entry graph.

The homepage's generated celestial wheel is memoized by its `reducedMotion` input. Its 60 tick marks and SVG nodes are no longer rebuilt on unrelated parent context updates. Existing offscreen animation pausing and scroll handling remain intact.

The Observatory implementation was not changed. Its independent two-second startup, sequential chart module warmup, hash activation, and immediate relevant-scroll activation remain as before. Kundali and Dasha remain dynamically imported. The hero uses inline SVG artwork; existing below-fold images remain lazy-decoded, the audio player retains `preload="none"`, and font files and visual assets were not changed.

## Studio

The initial Studio entry fell from 887,710 bytes (267,825 gzip) to 808,364 bytes (243,703 gzip). `StudioWorkspace` and its dashboard/feed code are now loaded only after `AuthGate` returns its authorized child. That workspace chunk is 79,921 bytes (25,585 gzip). The Administration workspace (248,910 bytes, 56,520 gzip), Management panel (35,950 bytes, 10,820 gzip), and push-notification code (27,990 bytes, 8,620 gzip) remain separate chunks. Initial Studio HTML still references only one JS entry and one CSS file. AuthGate, Firebase Auth and Firestore membership listeners, session verification, and revocation checks stay on the initial access path and keep their current order.

A trial that moved Firestore initialization behind the authenticated callback enlarged the initial dependency set in this build setup, so it was reverted. Deferring the existing workspace shell after successful authorization yielded a measured initial transfer reduction without changing the authorization gate.

## Startup dependency and request notes

- Public baseline HTML referenced the entry script, six module-preload scripts (including Firebase), app CSS, and the public font stylesheet. Final HTML references the entry script, six small support scripts, app CSS, and the same font stylesheet. The static entry dependency graph excludes Firebase; its request is deferred until the public data modules start.
- Public public-data listeners read the catalog and allowlisted public settings/reviews. The existing single API fallback still runs when a public publication is unavailable by its deadline. Auth restoration remains one subscription per mounted provider.
- Studio HTML references one JavaScript entry and one generated CSS file, along with its existing manifest and icon links. The app verifies identity and administrator access before downloading and rendering the private workspace module.
- The public HTML font stylesheet still uses `font-display: swap`; its stylesheet and font assets are unchanged. Build HTML resolves that existing `/fonts/public-fonts.css` reference under the configured base path. Current builds did not report the earlier public-font path warning.
- No browser waterfall was collected. Resource counts above are generated HTML requests, not a claim about browser cache hits, font-face selection, or image requests.

## Validation

- `npm run lint`: passed.
- Focused Studio navigation, PWA, authorization, dashboard, and admin suites: 50 passed.
- Focused RenderWake status and public-activation guards: 2 passed.
- Three `npm run build:admin` runs: all passed; wall times 3.70, 3.71, and 3.74 seconds.
- `git diff --check`: passed.
- The final readiness pass corrected two stale/failing Daily Affirmation assertions and fixed same-day selection when browser storage is unavailable. The complete `src/tests/renderWake.test.tsx` file now passes (13/13).

## Remaining bottlenecks and deferred work

- The largest public output chunk remains Firebase at 581,290 bytes (174,220 gzip). It is still needed by public data, auth, booking, and protected features; this pass defers its first transfer but does not remove it.
- Studio's initial JavaScript remains substantial because Firebase Auth and administrator verification start with the access shell. Further reduction needs a browser acceptance run against existing-auth restoration and revocation behavior.
- Public font CSS and generated app CSS remain unchanged. Public build still reports a Firebase chunk over Vite's 500 kB advisory threshold and extensionless Vite config-loader migration warnings.
- Manual browser acceptance and comprehensive backend integration/security checks are deferred to J.A.R.V.I.S. In particular, verify that the short public homepage auth delay has no visible account-state flicker and that catalog/publication content appears within acceptable time.

## Final readiness recheck — 2026-11-22

The production preview served the public index and all nine referenced JavaScript/CSS assets with HTTP 200. Studio served its index and both referenced assets with HTTP 200. Final output sizes were 23,812,782 bytes for public and 1,458,704 bytes for Studio. Public initial JavaScript was 394,025 bytes (123,495 gzip); its CSS set, including the unchanged public font stylesheet, was 181,229 bytes (28,728 gzip). Studio initial JavaScript was 808,364 bytes (243,701 gzip), and Studio CSS was 229,891 bytes (112,597 gzip). The public entry and its six support files do not include Firebase. No browser network waterfall was available, so these are generated-graph and HTTP-preview measurements rather than browser telemetry.

The final public Vite build reported 62 seconds and the final Studio build reported 17.13 seconds. These single-run timings are noisier than the earlier three-run 3.71-second median; no build-time improvement is claimed. The public build continues to warn about a Firebase chunk above 500 kB, and both builds emit the existing extensionless config-loader warnings.
