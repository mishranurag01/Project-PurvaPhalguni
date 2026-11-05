# Phase 6 — Testing, Security & Quality Assurance

## Current owner-review checkpoint — 2026-11-01

**Engineering implementation completed; local automated QA passed.** Manual accessibility verification, Android real-device verification, production activation and owner sign-off remain pending. No Phase 7 deployment, protected-branch merge, push, branch deletion, live notification, production-data mutation or paid provisioning was performed.

Validated code: `14b2b434e238bae370093b3e0812dd64ed494754`, on `feature/phase6-testing-security-qa`. The clean starting branch was fast-forwarded from `964ff14` to remote `074fffbe4d1542b8562ad621265f9fedb096465a`. Latest fetched design authority was `VISION` / `ebcab44bcc3613709dda19e78b7b629ca4bf07ca`; its additional merge history was inspected without merging. Open Graph metadata and cover bytes match VISION. No deleted historical branch was recreated.

### Final executed validation

| Check | Actual result |
| --- | --- |
| `npm run lint` | TypeScript passed |
| `npm run test:all` | **319 passed: 220 application/notification + 16 security + 83 rules; 0 failed, 0 skipped** |
| Two-client Admin/Studio acceptance | **18/18 grouped checks passed twice**, with independent fresh emulator processes |
| Built public acceptance and axe 4.14.0 | **11 functional checks passed; 0 functional failures; 0 accessibility/layout findings** across 11 route/viewport cases and two open consent-dialog states |
| Built Studio PWA acceptance | **7/7 passed**, including the production-mode candidate; actual Android remains unverified |
| Website and Studio production-mode builds | Passed; `verifyRelease.ts` matched source revision, release ID, production environment, Firebase project and admin contract |
| `NODE_ENV=test npm start` | Passed without starting a listener/provider |
| Dependency advisory snapshot | **0 known vulnerabilities** |
| Notification preflight / default device-test dry run | Executed offline; **0 sends and 0 production writes** |
| Diff/credential-marker review | Whitespace check passed; no private credential markers found or credentials added |

The production artifacts both identify code commit `14b2b434e238bae370093b3e0812dd64ed494754`, project `purvaphalguni092`, contract `1`, environment `production`. They were compiled locally, not published. Remote Actions were not run. Earlier failed/interrupted attempts are not counted as passes.

### Security remediation

- [firestore.rules](../firestore.rules) denies **all browser message mutations**, including administrator writes and read-receipt edits. Participant reads require a current client–practitioner assignment, consent and the existing trusted-profile status policy. Active administrator audit reads remain supported. Non-administrator conversation queries must bind both participants; sender-only and unbounded participant queries are denied.
- [messageIngestion.ts](../src/server/messageIngestion.ts) supplies a **dormant server-only ingestion boundary**. It verifies Firebase ID-token revocation, enabled Auth identities, explicit active profiles, canonical roles and the existing assignment/consent relationship in a transaction. It accepts only message ID, recipient ID and nonblank text, bounds text to 3,000 UTF-16 units / 12,000 UTF-8 bytes, uses server timestamps and immutable `create`, and enforces one successful message per sender per second through a browser-denied shared budget.
- [messageIngestion.test.ts](../src/tests/messageIngestion.test.ts) and [firestoreRules.test.ts](../src/tests/firestoreRules.test.ts) cover legitimate conversations in both directions, unauthenticated/disabled/revoked users, forged identities/roles, arbitrary and nonexistent recipients, cross-client/practitioner access, malformed/oversized payloads, replay/overwrite attempts and direct SDK bypasses.
- The visible prototype still uses session memory. No ingestion route, persisted UI activation, notification fan-out or migration was enabled. Before persistence is connected, trusted profiles must have explicit `activeStatus: active`, current server-managed assignment and consent; do not infer these from browser claims or automatically backfill unknown accounts. No new booking/clinical policy was invented.
- Native Firestore reads cannot introspect Firebase Auth disablement/revocation. They honor trusted profile restrictions (including legacy-compatible missing status). Account restrictions must also update those profiles, or future persisted-message reads should use a revocation-checked API. The new ingestion boundary already checks revocation and requires explicit active status.

### Browser reliability and session fixes

The original failures were reproduced at startup, navigation and Firestore listener initialization. [testUnifiedAdminBrowser.ts](../scripts/testUnifiedAdminBrowser.ts) now blocks external providers without routing loopback WebChannel traffic through test handlers; compiles actual frontends in child processes before starting Firebase/API services; resets disposable fixtures; and checks a real JSON API response before navigation. [studio/vite.config.ts](../studio/vite.config.ts) now respects the resolved output directory when creating the PWA asset manifest, keeping isolated test builds separate.

After the transport issue was removed, the harness exposed a real **sign-out/re-login race**: the sign-in form could appear while old notification/SDK cleanup was still able to clear a new identity. [adminSession.ts](../src/services/adminSession.ts) and [AdminAccessGate.tsx](../src/components/admin/AdminAccessGate.tsx) now retain a locked pending sign-out state until cleanup completes. New [session regressions](../src/tests/studioPwa.test.ts) also cover revocation cleanup and focus/recheck events during cleanup.

Both final runs verified all 14 shared sections at six widths, shared pricing/templates/booking/read receipts, stale-version conflicts, offline locking, reauthorization, sign-out/re-login and actual administrator deactivation in both clients. The existing simulated expired-token *failure* check remains explicit; successful sign-in and synchronization use real emulator services. Authentication/rules were not bypassed, assertions were not removed and application/test timeouts were not increased.

Cold startup and reuse of a long-lived debug emulator produced separate infrastructure failures. Final runs used fresh processes, Java 21 and a bounded JVM. The standard `test:all` command and a separate fresh CLI-managed browser run both passed; a reused-emulator timeout is not represented as an application pass.

### Accessibility disposition

| Finding / WCAG criterion | Severity | Remediation and result |
| --- | --- | --- |
| A11Y-01 / 1.4.3 | Serious | Targeted text colors in audited public components, selected cells and dark footer; backgrounds, artwork and decorative fills retained |
| A11Y-02 / 2.5.8 | Serious | All 225 mapped cells retained; minimum 24px targets and optional 44px enlargement in a scrollable region; verified touch/keyboard selection at 320, 375 and 1440px |
| A11Y-03 / 2.1.1, 2.4.3, 2.4.7; expanded 2.5.3 checks | Moderate focus review; serious name mismatches | Native home control and service-card names include visible content; consent focus containment/restoration, Escape and unanswered-choice recovery; reduced-motion scrolling and clearer cell focus outline |

Representative original computed colors and replacement-token contrasts, calculated with WCAG sRGB luminance:

| Context / background | Before | After |
| --- | --- | --- |
| Gold text / `#FFFFFF` | `#A87F32`, 3.65:1 | `#7A5B20`, 6.28:1 |
| Lilac text / `#FFFFFF` | `#8E7CC3`, 3.61:1 | `#6D58A0`, 5.91:1 |
| Celestial atlas caption / `#FAF8F5` | `#D9A87B`, 2.01:1 | `#8B5E38`, 5.27:1 |
| Footer fine print / `#0F172A` | `#64748B`, 3.75:1 | `#94A3B8`, 6.96:1 |

The previous 12 grouped findings are superseded. Expanded WCAG 2.1 A coverage also found rich-button name mismatches, which were fixed rather than excluded. Current scans include `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and report **zero findings**. The Ram Shalaka arrays/mapping were compared unchanged, the mobile screenshot was inspected, and the six-service animation logic/pricing were retained. This is **not WCAG certification**: screen-reader/voice-control behavior, actual fonts, 200% zoom, intro transition focus and normal/reduced-motion interaction still require manual review.

### Notification readiness, performance and remaining gates

Offline evidence is in [notification-readiness.json](phase6/notification-readiness.json). Device ownership, renewal, revocation, sign-out suppression, generic payloads, retry/lease fencing, deduplication and selected-job isolation remain regression-covered. The pending sign-out state also protects completion of device cleanup. No actual production device was registered, worker started or FCM message sent. Follow [PHASE5_ACTIVATION.md](PHASE5_ACTIVATION.md) only after the owner supplies the approved runtime/origin/device and separately authorizes live verification; provider acceptance still would not prove Android display.

Existing large-chunk advisories, retained-history polling costs, multi-replica edge limits and legacy publication governance remain documented owner/staging considerations. No speculative feature removal, animation removal, infrastructure purchase or business-policy change was made. Source/OG comparisons and pricing/security regressions protect the existing feature inventory. Production hosting/IAM, deployed rules, actual Android display and remote CI are not certified by local tests.

### Exact owner verification commands

Use Node 24, Java 21 and disposable demo emulators. Install browser/audit prerequisites once; allow the pinned Firebase CLI/emulator to populate its local cache before using offline npm mode. Local verification used `JAVA_TOOL_OPTIONS` below and cached CLI 14.23.0; `test:all` passed with `npm_config_offline=true`.

```bash
npm ci
npm install --no-save --package-lock=false playwright@1.62.1 axe-core@4.14.0
npx playwright install --with-deps chromium --only-shell
export JAVA_TOOL_OPTIONS="-Xms128m -Xmx512m -XX:ActiveProcessorCount=2"
npm run lint
npm run test:all
CF_PAGES=1 npm run build:admin
npm run test:public:browser
npm run test:studio:pwa:browser
npx --yes firebase-tools@14.23.0 emulators:exec --only auth,firestore --project demo-purvaphalguni "npm run test:admin:browser"
npm run notifications:preflight
npm run notifications:device-test
```

For paired production compilation, first supply the existing approved **public-only** `STUDIO_FIREBASE_CONFIG_JSON` through the build environment, then run:

```bash
CF_PAGES=1 ADMIN_RELEASE_ENV=production npm run build
ADMIN_RELEASE_ENV=production npm run build:studio -- --mode release
ADMIN_RELEASE_ENV=production npx tsx scripts/verifyRelease.ts
```

For manual public accessibility review after a root-path build:

```bash
npm run preview -- --host 127.0.0.1 --port 4173
```

Open `http://127.0.0.1:4173/` in a fresh browser profile. Verify early intro/Tab behavior, visible focus and menu order; consent Tab/Shift+Tab, settings Escape/return and dismissal; screen-reader/voice-control names; Ram Shalaka horizontal scrolling/enlargement and unique selection at 320/375px; actual-font layouts at 200% zoom; and normal/reduced-motion carousel controls. Record the manual findings for owner sign-off. Real Android steps and the separately approved live-test command remain in the activation document. **No Phase 7 deployment is authorized by this report.**

Current machine-readable evidence is in `docs/phase6/`. Raw local logs are `/tmp/phase6-canonical-regression.log`, `/tmp/phase6-complete-validation.log`, `/tmp/phase6-browser-repeat.log`, `/tmp/phase6-public-remediation.log`, `/tmp/phase6-pwa-remediation.log` and `/tmp/phase6-production-build.log`.

---

## Historical audit checkpoint — 2026-10-31

The following original findings, approval gates and counts are retained as history, not the current sign-off result.


Branch: `feature/phase6-testing-security-qa`, based on Phase 5 activation-preparation commit `5980091e8259973d503455ab226ee6d88f9346fa`. This continues the permanent roadmap. Phase 6 branches from the verified Phase 5 activation preparation; it does not assert that production notification activation passed. Product identity and business policies remain owner-controlled. No Phase 7 deployment, provisioning, purchase, merge or push is performed.

## Phase 5 activation and actual Android status

- Reported baseline `feature/phase5-android-notifications` / `dd5524bdc66446b16f4361479f742c65a3bdd65f` was verified with a clean worktree and its completion reports.
- Safe activation preparation added an offline readiness command and a default-dry-run, explicitly owner-gated single-device test. Two emulator tests proved secret-free readiness output and selected-device isolation while preserving ordinary fan-out.
- Preparation commit: `5980091e8259973d503455ab226ee6d88f9346fa` on the Phase 5 branch; the final exact base is recorded in the completion record/final response.
- Live registration, production event processing, real FCM acceptance and **actual Android display are all unverified/paused**. No authorized device/actual Studio host has been supplied. CLI project metadata inspection returned expired-authentication errors. No authentication bypass or Console action was attempted.
- Owner confirmed static website hosting at `https://purvaphalguni-test.pages.dev/`, no connected custom domain, no knowingly deployed Express/Admin API or worker, and no confirmed active Oracle deployment. Read-only public requests returned 403 here, so deployed revision/API behavior was not inferred.
- See `PHASE5_ACTIVATION.md` and `HOSTING_RUNTIME_ASSESSMENT.md` for exact owner actions and hosting choices. A custom domain purchase is not required. Client notifications remain deferred to Issue #30 and email remains disabled.

## Audit coverage and current evidence

| Area | Completed local checks | Limits / open gates |
| --- | --- | --- |
| Public website | Source/feature inventory; built-browser routes at 375/1440px; original six service controls and hero; private-route guards; no uncaught page errors | External chart, geolocation, fonts and Firebase providers mocked/unavailable; not an editorial/clinical accuracy review |
| Studio/shared Admin | Existing shared feature registry, session/inbox/event source review; browser acceptance attempted; current rerun failed on local Firestore connectivity/session locking | Physical device and deployed backend absent; browser startup retries are explicitly recorded |
| Authentication/session | Full login/RBAC/revocation/disabled-account/forged-token, role and session regressions | Live provider/domain/Console settings and production account bootstrap not inspected successfully |
| Firestore | All 77 rules tests; update/create, authority, ownership, size/type and default-deny source review | See machine-readable assessment for dormant message-recipient policy gap; live deployed rules/IAM unknown |
| Bookings/manual payments | Idempotent unpaid requests, consent, slot conflicts, manual bank-evidence reconciliation, active-actor transaction tests | No live financial request; unsupported operations not fabricated |
| Razorpay/webhooks | Raw-body HMAC and checkout-proof tests, disabled-state/source audit | No enabled authenticated webhook/capture backend; not production-operational |
| Notifications | Retry/lease fencing, duplicate suppression, invalid/renewed tokens, sign-out/revocation, selected-device probe and diagnostics tests | FCM provider acceptance does not prove display; live activation paused |
| Synchronization | Persisted resource/version/read-receipt tests plus two-client browser suite | Local emulator evidence only |
| Offline/updates | Seven built-PWA checks including cache exclusion, reconnect, waiting activation and IndexedDB duplicate history | Actual Android/OS battery and permission behavior pending |
| Accessibility/layout | axe-core 4.14.0 WCAG A/AA/2.1/2.2 automated scan across 10 public route/viewport cases; existing keyboard/profile/mobile shared-workspace checks | Open serious contrast/target findings; not a WCAG certification or full screen-reader review |
| Performance/regressions | Bundle/gzip snapshot; local route timing/resource samples; six-card presence and protected-source diff review | Local timings are not field Core Web Vitals; remote fonts/providers disabled; no claim of production LCP/INP pass |
| CI/release | Lockfile/runtime dependency audit, Node/Java setup, synthetic browser coverage, release config/public fields and paired metadata verification | No remote Actions run, because unpublished branches were not pushed; production candidate still requires owner environment values |

## Verified technical defects fixed

1. **Ayurveda/Ram Shalaka deep links lost on refresh/history (medium).** At both 375 and 1440px, direct `/ayurveda/kapha`, `/ayurveda/pitta`, `/ayurveda/vata`, `/ram-shalaka` loaded the homepage instead (eight reproduced failures). `PracticeContext` initialized/history-normalized only legacy portal/policy routes. A shared allowlisted route resolver now recognizes the already-existing pages on initial load and popstate, retaining portal aliases and subpath normalization. Unit and built-browser reruns passed. No new destination, content, layout or navigation design was introduced.
2. **Production launcher could not resolve TypeScript imports (medium).** `NODE_ENV=test node server.ts` failed with `ERR_MODULE_NOT_FOUND` for `src/server/app`, before a listener/provider was started. `npm start` now uses the existing `tsx` loader through a launcher that defaults an unset `NODE_ENV` to `production` before importing the app, keeping prototype endpoints disabled by default; `tsx` moved from dev-only to runtime dependency. The lockfile changed classification only; no dependency version upgrades. `NODE_ENV=test npm start` then exited successfully. This proves module loading, not an actual deployed server.
3. **Release candidate omitted public VAPID variable (medium).** Protected manual release-candidate compilation now forwards `vars.VITE_STUDIO_VAPID_KEY` into the build environment. The value is public; no private key is added. Owner still must configure the actual variable. Existing strict public Firebase config rejection remains intact.
4. **Idle cursor rewrites consumed needless Firestore writes (low/operational).** Event/device/token-owner scans wrote identical cursor documents every tick, including idle cases. They now persist only changed cursor positions. Delivery cadence, pagination, event lifetime, preferences and retention policy are unchanged. Notification pagination/recovery regressions passed. Cursor `updatedAt` now denotes progress; worker log timestamps remain the tick heartbeat. Reads/history-scan costs still require budget review.
5. **Validation CI Java setup inconsistent (low).** The legacy validation workflow now selects Java 21 like the coordinated workflow. The browser job pins axe alongside Playwright, audits the built public site and uploads both evidence directories. No workflow is dispatched or deployment enabled by this change.

## Outstanding findings and approval requirements

| ID / severity | Evidence and reproduction | Required disposition |
| --- | --- | --- |
| A11Y-01 serious / high usability priority | Run `npm run test:public:browser` with axe configured. Small gold/gray text is reported below contrast thresholds across home/Ayurveda/Ram Shalaka. Example: `#a87f32` on white, 12px, measured 3.65:1 versus 4.5:1; the saved JSON contains selectors and summaries | Owner approval required before palette/text-style changes. Review targeted darker text tokens or equivalent contrast-preserving treatment, keeping the established identity and layout. No colors changed here |
| A11Y-02 serious / high usability priority | At 375px, 225 Ram Shalaka cells are reported ~20.3px wide with insufficient spacing for the 24px target criterion. See selector `button[aria-label="Select cell 1: सु"]` | Owner must approve a mobile interaction/zoom/selection solution that preserves all 225 cells. No grid/card is removed or resized just to pass axe |
| A11Y-03 moderate / manual review | First Tab after initial home audit sometimes left focus on body; recorded as a review signal, not proof of a permanent keyboard trap | Manual keyboard/screen-reader check with actual fonts/intro/consent states; do not claim certified focus order from this one signal |
| SEC-01 minor / latent abuse policy | `messages.create` verifies active sender and shape but not recipient existence/assignment/conversation. An active client could construct a valid direct SDK write to an arbitrary valid recipient ID under source rules. UI service remains session-memory; this does not grant notification delivery or cross-user reads | Owner must approve recipient/routing policy before persisted messaging is activated. Source rules are unchanged to avoid inventing business rules. See JSON assessment; standalone probe startup failure is not counted as runtime confirmation |
| OPS-01 blocking activation | Owner confirms no known production Node API/worker; no actual Studio origin/test device or valid owner Console credentials supplied | Approve runtime/routing/credential/IAM configuration, then separately authorize one-device acceptance. No hosting purchase/provisioning here |
| PERF-01 moderate / scalability | Largest local bundles remain large; polling still reads retained source history and shared edge rate limits are required across replicas | Owner workload/retention/budget decision and measured isolated staging performance. No autonomous animation deletion, eager-feature removal, pricing or UX change |
| QA-01 medium / blocking sign-off | Run the existing two-client browser acceptance under isolated loopback Auth/Firestore emulators. Two startup attempts timed out before assertions; isolated and warmed-cache attempts then failed waiting for `#admin-navigation` / Dashboard after Firestore reported backend connectivity timeouts. No assertion was removed; earlier Phase 5 baseline results are not substituted | Investigate local transport/runner behavior and obtain a clean two-client browser run before Phase 6 sign-off or staging deployment. A production defect or specific cause is not established |
| REL-01 moderate / governance | Legacy `static.yml` remains manual and can publish the website alone; it is not the paired Cloudflare release path. Source revision of the live pages.dev build could not be read (403) | Do not use that workflow as coordinated production deployment. Owner should decide legacy-publication policy and approve any change; no release/deployment executed |

`docs/phase6/public-browser-audit.json` has **zero functional failures** and **12 grouped accessibility/layout findings (11 serious and one moderate review signal)** (several groups contain many elements). This is not 12 unique security vulnerabilities or an accessibility pass. Before-fix route failures were reproduced, fixed and rerun; findings were not suppressed to turn a failed accessibility audit green. The script fails functional regressions **and serious/critical accessibility findings**. CI collects the remaining browser evidence before explicitly failing the public QA gate; known findings do not silently produce a green release-candidate gate.

## Test results and evidence

- TypeScript lint / whitespace: passed.
- Full emulator suite: **196 application/notification + 16 security + 77 rules = 289 passed**, zero failures/skips.
- Dependency advisory snapshot: **0 known vulnerabilities**; no versions upgraded.
- Public built-browser audit: **6 acceptance assertions, zero functional failures**, ten public route/viewport samples and private portal guards; 12 open audit findings; the accessibility quality gate fails until reviewed/remediated. External providers mocked, no actual payment/push/email.
- Built Studio PWA acceptance: **7 passed**.
- Shared Admin/Studio browser: **not passed on this Phase 6 run**; initial simultaneous emulator startup attempts timed out before application assertions. The first isolated run then failed waiting for administrator navigation after Firestore reported a 10-second offline timeout. No assertion was removed or timeout weakened. The warmed-cache isolated rerun also failed at the Dashboard navigation check after Firestore offline timeouts locked/signed out the session. This remains an unresolved QA blocker; failed attempts are not counted as passes.
- Website/Studio builds: passed, with existing large-chunk advisories. Production-mode paired artifact/project/contract verification passed locally; the exact committed revision is recorded after the code commit.
- Local launcher smoke: passed with `NODE_ENV=test` to avoid listeners/providers. A sandbox-only tsx IPC restriction required an approved retry outside the sandbox; this is separate from the fixed original module-resolution defect.
- Public live-host inspection: all four requests returned 403; no release/API/live-auth pass claimed.

Evidence in `docs/phase6/`: public route/axe/timing audit, public-host response summary, dependency snapshot, bundle sizes and security-rules assessment. Full raw local logs remain under `/tmp/phase6-*`; no secrets, private client records, real payment or device token are placed in Git. Remote CI and actual hardware acceptance remain unperformed.

## Product-owner protection and next gate

`PRODUCT_FEATURE_INVENTORY.md` explains the major public, professional and administration sections and their local/live boundaries. Public components, celestial hero, Observatory, Ayurveda text, six-service animation, pricing presentation, Ram Shalaka grid and navigation choices are unchanged. Only the existing deep-link resolver and technical runtime/CI/worker housekeeping were corrected. No feature was removed to make a test pass.

Phase 6 local QA has been performed, but is **not a production-quality/WCAG/real-device certification**. Open owner decisions are deliberate gates. Phase 7 **planning and isolated staging design** can be reviewed next; staging provisioning/deployment is not safe to begin until runtime/origins/credentials/budget, the two-client browser blocker and the unresolved accessibility/policy findings have an approved disposition. No Phase 7 work is automatically executed.
