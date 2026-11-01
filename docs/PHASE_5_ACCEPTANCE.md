# Phase 5 — Studio mobile UX and PWA acceptance

Date: 2026-10-31. Branch: `feature/studio-phase5-mobile`.
Verified remote base: `origin/audit/unified-admin-security`, including security audit commit `a96f5e3cb1537f72a6f0bd2f42182a8eced784b2` (also the fetched tip). `.aws` was the only untracked item before changes; preserved, never read, removed or staged. No deployment, protected-branch merge, production Firebase access, DNS/Cloudflare/payment changes or paid provisioning.

## Implemented changes

- Exactly five evenly sized mobile destinations: Home `#/home`, Bookings `#/bookings`, Messages `#/messages`, Inbox `#/notifications`, Admin `#/admin`. Icons and labels retained, with `aria-current="page"` only for the actual destination. Settings has no unrelated active bottom tab.
- Desktop sidebar retains all six destinations, including Settings.
- Authorized account control opens a disclosure containing account information, Settings and the existing secure sign-out action. Uses native buttons/links and Tab order, an expanded/controls relationship and named region. Opening focuses Settings; Escape returns focus to the trigger. Outside pointer interaction, leaving focus, and activation dismiss the disclosure. It is rendered only inside the existing verified administrator boundary. No new authentication/role authority.
- Settings uses the existing hash navigation guard, with an explicit pending-save check before closing/navigating. Secure sign-out still invalidates through the shared session controller immediately; it deliberately does not leave private access open while waiting for a mutation.
- Shared narrow administration layout places the complete section navigation above the editor instead of consuming most of a 320-pixel screen with a sidebar. Grouped navigation remains available; desktop layout stays intact. Affiliate subtabs wrap. Controls have practical minimum heights/widths, prose wraps, wide tables remain in their scrolling containers, and dialog content uses dynamic viewport bounds. Studio preserves safe-area insets, bottom content clearance, focus scroll margins and reduced-motion rules.
- Public build identifier: development/build prefix plus local/release and a sanitized explicit `STUDIO_BUILD_ID` (maximum 48 safe characters) or short Git revision. Invalid input becomes `unversioned`; no arbitrary environment object or credentials are injected. Set a unique public `STUDIO_BUILD_ID` for a release artifact, especially for builds made from dirty worktrees; the Git fallback describes HEAD and does not prove a clean source tree. Default Studio builds remain local emulator builds; release configuration still requires explicit shared-project public Firebase configuration. Building or deploying one frontend does not deploy the other.

## Files changed

- `studio/src/App.tsx`, `Navigation.tsx`, `AccountMenu.tsx`, `studio.css`, `version.ts`: mobile shell, accessible account disclosure, responsive styles, build display.
- `studio/vite.config.ts`: public build identifier injection.
- `studio/index.html`: requests Android visual viewport resizing for the virtual keyboard, preserving viewport-fit safe areas.
- `src/index.css`, `src/components/admin/AffiliatesManagementPanel.tsx`: scoped shared administration responsiveness; no public website redesign.
- `src/tests/studioPhase5.test.tsx`: four targeted navigation/disclosure/build-ID regressions.
- `scripts/phase5BrowserChecks.ts`, `scripts/testUnifiedAdminBrowser.ts`: actual two-origin mobile/admin acceptance, synthetic long-name/large-amount fixtures and screenshots.
- `scripts/testStudioPwaBrowser.ts`, `package.json`: standalone built-PWA acceptance command and inclusion of Phase 5 regressions in the complete suite.
- This acceptance report.

No Firestore rules, trusted APIs, service catalog/pricing data, payment configuration, account provisioning or public six-service animation were changed. Both shells still render the same `UnifiedAdminWorkspace` and 14-entry `ADMIN_FEATURES` registry. Existing backend authorization, transaction checks, stale-edit rejection and online-only writes remain in place.

## Executed verification

- `npm run test:all -- --config /tmp/unified-admin-firebase.json`, with `npm_config_offline=true`: **266 tests passed, 0 failed, 0 skipped**: 174 application tests (including four new Phase 5 tests), 16 security regressions and 76 Firestore rules cases. The config selects disposable loopback ports 9198/8188 and the demo project; existing emulator processes were not stopped.
- `npm run lint`: passed (TypeScript, exit 0).
- `npm run build`: passed, exit 0.
- `npm run build:studio`: passed, exit 0, default local-emulator artifact.
- `npm run test:admin:browser` under isolated Auth/Firestore emulators: **17 grouped scenarios passed**, exit 0; no unexpected page JavaScript errors. Includes 168 section/viewport combinations, equal touch-sized tabs, bottom-save clearance, disclosure keyboard/focus/outside behavior, Settings active state, short-modal scrolling, pending-save navigation protection, same-UID authorization, stale price/template conflicts, bidirectional price/lock/template synchronization, booking/payment safeguards, notification receipts, offline reauthorization, simulated expiry, profile sign-out/direct-route denial and membership deactivation.
- `npm run test:studio:pwa:browser`: **5 grouped built-PWA scenarios passed**, exit 0, against the final rebuilt Studio artifact.
- `git diff --check`: passed. Builds retain the large-chunk advisory (>500 kB); development Vite also warns about the pre-existing JSON config import without attributes. Neither is a build/test failure. Device install/keyboard acceptance is not included in these passes.

Browser checks use installed Playwright Core/Chromium outside the repository and synthetic `example.test` identities. The administration runner uses two independent origins, the same emulator UID and a shared backend. External browser requests are blocked. The built-PWA runner serves `dist-studio` on loopback 4193, blocks all other origins, registers the public worker explicitly using the application's registration options, and uses no Firebase credentials. Application worker registration remains behind authorization; this public-shell test does not claim an authenticated installed-PWA flow.

## Viewports and artifacts

Target widths: **320, 375, 430, 768, 1024, 1440 CSS pixels**, height 900. The expanded browser runner opens all 14 sections in both website `/admin` and Studio `#/admin` at every width (168 section/viewport combinations), verifies selected section and whole-document width, checks five equal minimum-44-pixel mobile tabs below 1024 and desktop Settings at 1024/1440. Synthetic fixtures include a long client name, 99,999,999 INR amount and a long administrator draft. Additional 375×360 checks exercise disclosure and scrollable booking details; this approximates a short visual viewport, not a physical Android keyboard.

Artifacts are local, uncommitted: `/tmp/studio-phase5-artifacts/viewports.json`, `website-{width}.png`, `studio-{width}.png`, `pwa-results.json`; `/tmp/phase5-browser-result.json`. Runner failures may create `/tmp/unified-admin-audit-failure-{0,1}.png`. Screenshots contain synthetic data only. All six requested widths passed in **both** interfaces, with no whole-page horizontal overflow in the tested fixtures. Studio save controls could be scrolled above the fixed mobile navigation at 320/375/430/768. Desktop Settings remained visible at 1024/1440. Reviewed generated website-320, Studio-375 and Studio-1440 screenshots; the automated matrix checks every width. These measurements are browser CSS pixels, not physical-device certification.

| Width | Website sections / overflow | Studio sections / overflow |
|---|---|---|
| 320 | 14 accessible / none | 14 accessible / none |
| 375 | 14 accessible / none | 14 accessible / none |
| 430 | 14 accessible / none | 14 accessible / none |
| 768 | 14 accessible / none | 14 accessible / none |
| 1024 | 14 accessible / none | 14 accessible / none |
| 1440 | 14 accessible / none | 14 accessible / none |

Execution logs: `/tmp/phase5-full-suite.log`, `/tmp/phase5-lint-final.log`, `/tmp/phase5-website-build.log`, `/tmp/phase5-studio-build.log`, `/tmp/phase5-browser.log`, `/tmp/phase5-pwa-browser.log`.

## PWA security review and acceptance

- Manifest retains `PurvaPhalguni Studio`, `/` start URL/scope, standalone display, 192/512 PNG icons and dedicated 512 maskable icon. Build runner checks the actual PNG dimensions. Maskable visual safe-zone/launcher appearance still needs a device review.
- Worker registration is module type, scope `/`, `updateViaCache: none`, with explicit update checks. No `skipWaiting`; updates wait for open app windows to close. New activation removes old shell caches.
- Cache name hashes public build assets. Install-only exact allowlist contains public JS/CSS/icons/manifest and the deliberately public `offline.html` fallback. **Application navigation HTML** (`/`, `index.html`, arbitrary navigation responses), API responses, authenticated requests, queries and third-party URLs are not cached. The public offline fallback is the only intentionally cached HTML file.
- The worker update test serves a second worker revision against the same public artifact manifest to exercise waiting/activation; it does not simulate every real release-bundle migration. Actual browser checks fetch synthetic private API/bank/token canaries, inspect CacheStorage bodies/URLs, test offline document navigation and online return to sign-in, and exercise waiting-worker activation/cache cleanup. The separate authenticated emulator browser runner checks offline private-view removal, online reauthorization, session failure/deactivation, sign-out protections and central data synchronization. No offline administrator mutation queue was added.
- The existing in-memory/VM cache-policy, authorization and payment tests also remain in the complete suite. No real bank evidence, token or production data was used.

## Known issues and remaining risks

- Viewport runs found affiliate tab-row overflow and long-name text overflow at 320px; fixed by wrapping the shared subtabs and inheriting word wrapping throughout administration. Resize assertions also wait for layout settling. The pending-save harness initially removed its interceptor before its held request had continued; corrected to await handler completion before cleanup. Its deliberate shared-record update then caused the next independent test to correctly reject a stale snapshot; the runner now reloads verified snapshots between those scenarios. A parallel browser/emulator attempt saw a temporary Firestore connection failure and was stopped; final acceptance uses an isolated browser emulator run. This is not claimed as a successful run or proof of a product fix.
- Initial public-shell harness waited for automatic worker registration before authorization, and attempted offline navigation by changing only a hash. Corrected to explicit public-worker registration and an actual new document path. Failed attempts are not passes.
- Existing large JavaScript chunks produce build advisories. Browser automation does not certify performance on low-memory Android devices, accessibility across assistive technologies, OEM keyboard behavior, launcher safe zones or real background/foreground lifecycle.
- Existing Phase 4 operational risks remain: per-process request budgets are not distributed limits, some history feeds need pagination, and production TLS/proxy/IAM/signed-token configuration requires owner-approved staging review. No infrastructure was changed to address those risks here.
- Generated build and screenshot artifacts remain outside Git. Public-website visual/booking end-to-end acceptance is broader than the scoped administrator checks; regression suites preserve the existing booking/payment/catalog safeguards.

## Release blockers and exact Android acceptance steps

**Android installation and installed-PWA acceptance are pending. Do not mark Phase 5 device acceptance or release approval complete.** No physical Android device is attached/tested by this work.

1. On a workstation use only disposable `demo-purvaphalguni` Auth/Firestore emulators and the synthetic fixture from `npm run studio:seed` (`admin@studio.example.test`, password `StudioDemo2026!`, UID `studio-demo-admin`). Never substitute a real administrator account. Follow `studio/README.md` for emulator seed/backend setup. For built-PWA acceptance use `npm run build:studio`, then `npm run preview:studio`; run the existing local API on port 3001 within the same emulator environment. Use free emulator ports; if overriding them, set `VITE_STUDIO_AUTH_EMULATOR_HOST` and `VITE_STUDIO_FIRESTORE_EMULATOR_HOST` when building and matching backend emulator variables. Do not connect the default local build to production.
2. Connect a physical Android device via USB, enable developer options/USB debugging and approve the workstation. Run `adb devices`; record model, Android version, Chrome version and build identifier. For the default local ports run `adb reverse tcp:3100 tcp:3100`, `adb reverse tcp:9099 tcp:9099`, `adb reverse tcp:8080 tcp:8080` (substitute actual chosen emulator ports). Open **`http://127.0.0.1:3100`** in device Chrome; loopback enables service-worker testing without production DNS/TLS changes. Keep the API behind the local preview proxy; never expose emulator ports publicly.
3. Sign in with the synthetic account. Check the five tabs/order/icons, active states, profile keyboard/TalkBack labels, account information, Settings discovery and secure sign-out. Settings must leave every bottom tab inactive. Reopen via both desktop sidebar and mobile profile control. Confirm all 14 administrator sections are usable.
4. Use Chrome's Install app/Add to Home screen when offered. If Chrome declines installation on local USB loopback, record it as blocked and use a separately owner-approved secure local/staging origin later; do not claim installation passed. Check full/maskable icons, launcher name, standalone launch and expected start URL. Close Chrome tabs and reopen from the launcher; verify the build identifier.
5. In portrait/landscape and with enlarged text, open service forms, long notes, booking details and tables. Open the Android keyboard on the lowest input, scroll to validation/save/close controls, and confirm safe-area/system-navigation padding, practical touch targets and no whole-page horizontal scrolling. Check reduced-motion accessibility setting. Record screenshots with synthetic data.
6. Open website `/admin` on the workstation using the **same emulator UID**. Save prices/strike-through, locks, templates and settings in each direction; inspect bookings/inbox updates. Hold stale drafts and confirm conflict rejection; throttle a save and attempt profile Settings navigation. Do not mark payments verified or use real messaging/payment rails.
7. After the worker installs, enable airplane mode. Existing private views must lock; offline document navigation must show only the reconnect page and allow no writes. Restore connectivity and require successful authorization before data is shown. Test foreground/background, device lock/unlock, expired-session response and membership deactivation using emulator-only changes. Sign out; Back/relaunch must not expose private UI.
8. Inspect the device's CacheStorage through Chrome remote debugging. Only exact public build assets plus `offline.html` may exist; no application navigation HTML, `/api/`, tokens, bookings, bank evidence or user records. Install a second uniquely identified local build, confirm the update waits while an old app window is open, then close **all** app/tab windows and relaunch; verify the new build and obsolete-cache cleanup.
9. Record each result, device evidence and any installation/keyboard/lifecycle failures here. Remaining release blockers are actual Android acceptance and owner sign-off on inherited security/operational/staging risks. Do not deploy or begin Phase 6 as part of these checks.
