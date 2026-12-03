# V-003 — Functional-consent clearance

**PASS — locally verified and ready for independent review; not deployed.**
Date: 2026-11-14. Branch: `security/vision-v003-consent-enforcement`.
Base: freshly fetched `origin/VISION`, `5cd6b9df195f5ed50e962005d102a75977e3b69d`.
Baseline: V-003 in `docs/security/vision-20261113/SECURITY-FINDINGS.md` on audit
commit `fe10f54d745082b5cd615d947a77b7677109a55b`.

## Cause and fix

The HTML head unconditionally contacted Google Fonts. IPinfo fallback ignored the
functional preference, including direct calls to `getIPLocation`. Existing policy
already classified IPinfo as optional functional processing; no new service or
consent category was introduced.

- Validate complete, current-version consent records; missing, malformed, stale or
  inaccessible records do not authorize optional processing. No new consent expiry
  or version change was introduced.
- Guard IPinfo at both orchestration and the direct network boundary. Require an
  explicit functional grant; use neither cookies nor page referrer in the request.
- Abort pending lookups on same-tab preference changes and cross-tab storage events;
  recheck consent after JSON resolution so even an interceptor ignoring abort cannot
  deliver stale results. Remove listeners in `finally`. Failed preference writes or
  removal fail closed in the current tab and notify pending lookups.
- Keep browser geolocation independent of cookie consent and retain preferred/manual
  city selection and the existing necessary horoscope calculation path.
- Replace Google Fonts links/preconnects with a same-origin stylesheet using Vite's
  base placeholder. Self-host the same five families, requested weights/styles,
  Unicode subsets and swap behavior: Cormorant Garamond, Inter, Noto Serif Devanagari,
  JetBrains Mono and Plus Jakarta Sans. No typography/layout CSS was changed.
- Include 30 unchanged upstream WOFF2 assets (721,376 bytes), five original OFL notices,
  source URLs and SHA-256 manifest. Asset downloads used no visitor data. No dependency
  installation or new third-party runtime service was needed.
- Remove font-CDN allowances from shared/public/Studio CSP while preserving other
  service directives. Update functional-category explanations and technology/service
  disclosures to describe opt-in IPinfo and self-hosted fonts accurately.

## Reproduction and exact results

Unit fetches were intercepted in memory. The Chromium harness uses real consent
components, location selector and services on loopback; every nonlocal page request
is synthetically fulfilled, with foreign DNS/background networking disabled. It
never forwards requests to IPinfo, Fonts or the horoscope provider.

| Check | Result |
| --- | --- |
| Before fix: unit reproduction | 15 tests: 2 pass, 13 expected failures; exit 1 |
| Before fix: configured browser reproduction | 1 pass, 5 expected failures; exit 1 |
| Final focused unit tests | 19 pass, 0 fail/skipped; exit 0 |
| Final browser checks | 6 pass, 0 fail; exit 0; no hosted provider requests |
| Initial relevant security/chart run | 35 pass, 2 execution/setup failures; exit 1 |
| Isolated development-launcher retry | 1 pass, 0 fail; exit 0 |
| Correctly configured Epsilon security retry | 8 pass, 0 fail; exit 0 |
| Final `npm run lint` | passed; exit 0 |
| `CF_PAGES=1 npm run build:admin` | website and Studio passed; exit 0 |
| Built font/CSP/diff review | passed |

First visit, rejection and withdrawal previously allowed IP lookups. After the fix,
those states send no IPinfo requests; valid acceptance permits the fallback. Tests
also cover persisted accept/reject choices across reload, storage failures, invalid
records, local/cross-tab in-flight withdrawal, explicit fallback skip, provider
failure, browser geolocation, no cookies/referrer, and all font checksums/licenses.
The browser loads all five local typefaces, including italic and Devanagari; selecting
New Delhi after rejection produces a valid synthetic current-sky chart without IPinfo.

The relevant run covered browser security, production headers, development access,
current-sky timing and JHora normalization. One backend test was initially run without
its required emulator variables; the launcher missed its startup deadline during
concurrent verification. Only those checks were retried; neither test was weakened.
The Epsilon retry used isolated `demo-purvaphalguni` Auth/Firestore emulators on
19097/18082, which shut down cleanly. Initial harness setup and one test-only TypeScript
assignment were corrected. The sandbox build's `spawnSync git EPERM` was resolved by
an outside-sandbox local build. Vite bundle-size/timing warnings remain unchanged.

Re-run focused tests and browser verification with existing browser dependencies:

```sh
node --import tsx --test --test-concurrency=1 --test-timeout=30000 src/tests/functionalConsent.test.ts
PLAYWRIGHT_MODULE_PATH=/absolute/path/to/tools/browser/node_modules/playwright npm run test:consent:browser
npm run lint
CF_PAGES=1 npm run build:admin
```

Unit regressions are included in `test:security`. No full-suite/scanner runs or
unrelated Daily Affirmation changes were made.

## Review and limits

Reviewed consent validity, every current IPinfo call site, cancellation races,
first-party font paths/checksums/licenses, disclosure consistency, CSP sources and
final file scope. Built HTML/JavaScript contain no Google Fonts runtime URLs and
all 30 shipped font checksums match the source manifest. Browsers/test servers were
closed; no production credentials, customer data or hosted testing were used.

Withdrawal cannot retract an already dispatched request that began under valid
consent; cancellation prevents continued use of its result and subsequent calls.
When a browser refuses persistent preference writes/removal, current-tab denial is
enforced; persistence across reload cannot be guaranteed if an old record cannot
be removed. Necessary chart/authentication providers and unrelated media behavior
remain outside this finding. Browser verification is a focused component/service
harness, not a full-site visual or deployed-provider certification.

V-001 `141c067f3d2ea25af5b4ce94b2d06c436e7e7721`, V-002
`f35dc037462296e2d8bdd1019f75a607dd272c45`, their worktrees and the uncommitted
G-001 report are preserved. This independent branch does not incorporate those
separate fixes. Only consent/font implementation, assets, focused tests and this
report are included; raw logs/configuration/build artifacts are excluded. No push,
merge, deployment, default-branch or production-routing change was performed.
