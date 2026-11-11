# Zeta — secrets and supply-chain remediation

Verdict: PASS for the requested repository-only scope. L-01 and L-03 are
resolved. Alpha–Epsilon working-tree changes and the original audit branch/report
are preserved. Nothing was committed, pushed, merged, deployed or rotated.

## L-01: immutable action references

All 17 `uses:` references across both workflows are pinned. The official GitHub
API resolved each existing v4 tag directly to the following commit on review
(2026-11-07); each commit's API verification was `verified: true`, reason `valid`.
The pinned action.yml manifests retain node20 action runtimes and compatible
inputs. This is an identity/signature check, not a proof of every bundled
transitive action dependency's safety.

| Official action | Pinned commit / verification source | References |
| --- | --- | ---: |
| checkout | [11d5960a326750d5838078e36cf38b85af677262](https://github.com/actions/checkout/commit/11d5960a326750d5838078e36cf38b85af677262) | 4 |
| setup-node | [49933ea5288caeca8642d1e84afbd3f7d6820020](https://github.com/actions/setup-node/commit/49933ea5288caeca8642d1e84afbd3f7d6820020) | 4 |
| setup-java | [cf277c60eb25467037889841efdb72551f06f6c3](https://github.com/actions/setup-java/commit/cf277c60eb25467037889841efdb72551f06f6c3) | 3 |
| upload-artifact | [ea165f8d65b6e75b540449e92b4886f43607fa02](https://github.com/actions/upload-artifact/commit/ea165f8d65b6e75b540449e92b4886f43607fa02) | 4 |
| download-artifact | [d3f86a106a0bac45b974a628896c90dbdf5c8093](https://github.com/actions/download-artifact/commit/d3f86a106a0bac45b974a628896c90dbdf5c8093) | 2 |

Existing triggers, job dependencies, concurrency, release environment, tool
major versions, artifact names/paths and retention behavior are retained.
Top-level token permissions remain `contents: read`; unspecified permissions
are not granted. Every checkout disables persisted Git credentials. There is
no pull_request_target execution and no new token/secret input. Release builds
remain workflow-dispatch/environment gated and do not deploy. Repository-side
environment protection settings were not queried or changed.

The small offline supply-chain guard runs before dependency installation in both
verification workflows. It checks complete registry/SHA512 provenance, SHA pins,
read-only permissions and credential persistence on every checkout. Four focused
regression tests cover valid policy, missing/untrusted provenance, mutable refs,
elevated permissions and a second unsafe checkout. YAML was parsed locally and
all existing action input names were checked against pinned upstream manifests;
no hosted Actions run was triggered.

## L-03: registry provenance without version changes

The original npm v3 lock contains 472 non-root package entries, with 192 missing
both integrity and resolved tarball metadata. None is a linked workspace,
local-file or Git dependency: there are **no justified registry exceptions**.
Optional/platform-specific packages still require provenance.

An isolated `npm install --package-lock-only --ignore-scripts --offline` preserved
the missing fields, demonstrating that simply refreshing the lock was not a
repair. Exact-version `npm view <name>@<locked-version> dist --json` requests to
https://registry.npmjs.org supplied official tarball URLs and SHA512 digests for
all 192 entries. Only those two fields were added. Package paths, versions,
dependency edges, flags, other metadata and lockfile format were preserved;
application dependency upgrades: **0**. No source other than the official npm
registry was accepted. Final application lock: 472 entries, zero missing
integrity/resolved fields.

Browser CI previously installed exact playwright/axe versions with
`--package-lock=false` in the application directory, bypassing the app lock.
Those same versions (playwright 1.62.1 and axe-core 4.14.0) now live in the small
`tools/browser` manifest/lock. Its four entries also have registry URLs/SHA512.
CI uses `npm ci --prefix tools/browser --ignore-scripts`; existing module-path
overrides point browser scripts to that isolated tree, and the explicitly
installed Playwright CLI handles Chromium exactly as before. App resolution is
not altered by browser tooling. The guard checks all 476 combined lock entries.

## Install scripts and verification

No root install/prepare hook was added. Reviewed existing package hooks:
@firebase/util conditionally generates local config from FIREBASE_WEBAPP_CONFIG;
@google/genai's registry preinstall is a no-op; esbuild installs/verifies its
platform binary; protobufjs emits dependency-version guidance; fsevents is an
optional macOS native dependency. CI does not receive application production
credentials during installation. No blanket script-approval policy was added.

Using Node 24.21.0/npm 12.2.1 in an isolated directory:

- Registry-backed `npm ci`: exit 0, 379 platform-applicable packages installed.
- Cache-only `npm ci --offline`: exit 0, same 379 packages, unchanged lockfile.
- npm 12's default policy blocked four dependency lifecycle hooks; it was not
  weakened. Type checking and both actual frontend builds against that clean
  dependency tree passed, including native tooling resolution.
- Browser-tool `npm ci --ignore-scripts`: exit 0, three platform-applicable
  packages. Playwright launcher and axe script module-path smoke checks passed.
- npm audit for both locks: **0 advisories** at every severity; no fixes applied.
- Offline guard: 476 package entries, 17 pinned action references, 0 failures.
- Policy tests: **4 passed, 0 failed**. Both workflow YAML files parsed correctly.
- Lint/typecheck and public plus Studio production builds: passed. Existing
  Vite native-loader/chunk-size and package deprecation notices are nonfatal.
- git diff --check: passed. Alpha–Epsilon runtime suites were not repeated.

## Repository-only secret triage

Gitleaks 8.30.1 ran with 100% redaction and no cloud upload. Reports/logs stayed
in /tmp and secret values were never printed or committed.

Full locally available Git refs/reflogs scan: 454 scanned commits/patches,
10 candidates, matching the original audit: two historical public Firebase
browser identifiers and eight fixture password-hash observations. The checkout
is not shallow. These identifiers are embedded by the browser configuration,
not Firebase Admin private keys. Their cloud restrictions were not tested.

A separate comparison examined 1262 reachable blobs up to 2 MB for the original
fixture verifiers: five distinct historical hash values (some repeated among
fixtures), matching only src/services/demoData.ts. This establishes repository
fixture reuse, not use by a real account or absence of reuse outside Git. Current
code explicitly prevents production prototype authentication and uses Firebase
for real sign-in. No password was tested against an account and no rotation or
history rewriting was performed.

Current tracked/nonignored text-source snapshot scan: 13 candidates, all triaged:
one public Firebase identifier, eight demo hash fields, and four synthetic
booking idempotency-key literals in epsilonSecurity.test.ts. The latter are
request identifiers, not credentials. Scanner finding exits were expected;
these are not advertised as zero-finding scans. No confirmed private credential
exposure remains. Ignored local credential files and binary/large-object
coverage are not claimed by this source-snapshot comparison.

## Remaining scope limits

Pinned actions still require reviewed updates. setup-java v4 is deprecated
upstream; changing action majors was intentionally avoided to preserve behavior.
Runner images, Node/JDK patch selection, browser downloads and the existing
exact-version npx Firebase CLI remain upstream trust boundaries; that CLI's
transitive graph is not part of the application lock. CI itself was validated
locally, not executed on GitHub. External password reuse and cloud API-key/IAM
restrictions cannot be established from repository evidence. No application
production endpoint, account, secret or database was contacted.
