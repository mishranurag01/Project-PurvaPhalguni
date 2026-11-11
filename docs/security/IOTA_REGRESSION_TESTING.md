# Phase Iota — combined security regression verification

**Verdict: PASS for repository/local scope.** Final required test runs have no
failures, cancellations, or skips. No confirmed unresolved Critical/High issue
was identified in the reviewed Alpha–Theta scope. This is not production release
certification: provider, infrastructure, and physical-device checks remain below.

Branch: `security/remediation`. Audited base:
`9c79f962ca15f1563dff542af7027598d30f4e26`.
Original audit/probes were read from
`audit/unfinished-features-runtime-errors:security-reports/`; original evidence
and report were preserved. No production services or ZAP were contacted.

## Exact final results

| Automated suite | Passed | Failed | Skipped/cancelled |
| --- | ---: | ---: | ---: |
| Complete application suite, including Auth emulator integration | 304 | 0 | 0 |
| API security and rate-limit suite | 16 | 0 | 0 |
| Firestore authorization emulator suite | 91 | 0 | 0 |
| Scanner policy, including new schema/metadata retry cases | 12 | 0 | 0 |
| Supply-chain policy | 4 | 0 | 0 |
| **Total automated tests** | **427** | **0** | **0** |

Every test file referenced by the repository test scripts was included. Node's
reported totals include nested tests. Browser/probe counts are separate:

| Browser acceptance | Passed | Failed |
| --- | ---: | ---: |
| Actual public navigation/layout/unavailable-provider flows | 11 | 0 |
| CSP, fonts, narration, error pages, framing and offline response headers | 12 | 0 |
| Studio PWA offline, updates, IndexedDB and cache privacy | 7 | 0 |
| Actual website + Studio administrator cross-interface workflows | 19 | 0 |
| **Total browser acceptance checks** | **49** | **0** |

Public browser acceptance also reported zero accessibility/layout findings and
zero functional failures; this is not a manual accessibility certification.
All browser providers were mocked/blocked; no real payments, OAuth identity,
notification delivery, or production Firebase access was used.

Original isolated probes: **14 checks passed** — cookie HTTP probe (1), actual
messaging helper (1), original Firestore operations with fixed expected outcomes
(12). Probe fixtures were disposable; probe output was written only under `/tmp`.

## Original vulnerability regression matrix

| Finding / original result | Current result and evidence |
| --- | --- |
| H-01: unauthenticated `Cookie: audit=%` caused URIError/process exit | Same isolated middleware/HTTP payload returns **400**, completes safely. Missing/valid/expired JWT, revocation and rejected async middleware tests pass. |
| M-01: suspended client reads own protected profile | Original SDK operation **DENIED**. Active client onboarding/access and administrator workflows pass. |
| M-01: suspended client reads booking or edits profile name | Both original operations **DENIED**. Suspended/deactivated/missing profiles, stale identity and cross-client cases pass in rules/API suites. |
| M-01: unrestricted consent/account mutation | Only exact previously granted consent withdrawal remains permitted with server request-time timestamps. Re-grant, extra fields, reactivation and privilege changes denied. Original withdrawal probe is intentionally **ALLOWED** under approved privacy policy. |
| M-02: explicit disabled messaging permission still authorized | Original `authorizedPair` payload now rejects with **403**; SDK and backend tests cover explicit/missing/malformed permissions, live revocation, consent and reassignment. |
| M-02: practitioner publishes a shared summary despite required review | Original SDK create and client read both **DENIED**. Trusted admin approval, content-change invalidation and approved workflows pass. |
| M-03: wildcard hosts/CORS and non-loopback defaults | Real development/preview listeners reject hostile Host/Origin, preserve approved local access and bind loopback. CLI override and explicit bounded remote opt-in cases pass. Physical LAN remains unverified. |
| Epsilon: changing submission keys creates duplicate booking/notification spam | Five concurrent equivalent requests yield **one 201 + four 200**, one booking, one creation event and one notification. Concurrent distinct requests obey the atomic three-per-24h limit; failures do not consume quota. |
| Epsilon: legacy memory-backed assignment/ownership bypass | Live authoritative notes/profile/booking access denies cross-client, foreign-author, reassigned and withdrawn-consent requests. Safe cancellation is idempotent; payment-sensitive legacy status transitions remain 409 directing callers to Studio. |
| L-01 / L-03: mutable Actions and missing lock provenance | Guard passes **17 immutable Actions + 476 package entries**; both lockfiles covered by dependency scans with zero missing package pairs. |
| L-02: missing browser protection | CSP and other header policy checks pass in actual built public/Studio/error/offline pages, including negative script/eval/connect/framing controls. |
| Theta: partial parser coverage / scanner reliability | **0 Semgrep parsing warnings/errors**, 380 paths, zero unexplained required-source gaps. Scanner execution failures remain distinct from clean results. |

Payment and booking suites preserve free confirmations, paid/manual-UPI evidence,
version/slot checks, administrator-managed bookings and service distinctions.
Intake receipts remain `pending_verification` / payment `pending`; no pending
payment was treated as a confirmed appointment. Feedback budgets and trusted
proxy restrictions pass in the complete suite.

## Regressions found and fixed in Iota

1. `src/services/api/authService.ts:76`: Beta correctly prevents restricted
   profile reads, so sign-in could no longer inspect status and leaked a raw
   Firestore rules error. `readOwnProfile` now maps a denied read to a controlled,
   conditional restricted-account message without exposing protected data or
   claiming to know an unreadable status. Existing identity cleanup is preserved.
   `src/tests/unifiedLogin.test.ts:197` adds deactivated-account coverage; the
   existing suspended-account assertion now passes too.
2. `scripts/securityScan.py:38` (Trivy report validation): filesystem JSON does
   not contain container-image `Metadata`. Validation now requires schema v2,
   filesystem artifact type and a result list, while malformed reports still
   fail. Added a regression fixture in `scripts/securityScan.test.py`.
3. `scripts/securityScan.py:20`: a Trivy version query returned unavailable even though scanning succeeded.
   The old report omitted attempt details; a deadline under contention is
   suspected, not proven. Version metadata now
   gets at most **two 30-second attempts**, preserving attempt status and still
   failing if exhausted. Retry/exhaustion policy tests pass.
4. `package.json`: test files mutate the same demo project and shared catalog.
   File-parallel execution produced emulator transaction lock contention and an
   intermittent booking replay 503. The complete serial-by-file run passed all
   assertions. Normal test commands now use `--test-concurrency=1` and a 120s
   per-test upper bound. Explicit concurrency **inside** booking, payment,
   notification and idempotency tests is retained; no assertions or authorization
   rules were weakened to obtain passing results.

## Failure and hang investigation

- First emulator attempt: port 8080 did not become active within the CLI's 60s
  startup window; **no tests ran**. A retry stalled in npm resolution. Used the
  already-installed, pinned Firebase CLI **14.23.0**, with bounded JVM memory
  (`-Xms64m -Xmx512m -XX:ActiveProcessorCount=2`), not a tool upgrade.
- First completed application run: **301 passed, 2 failed** (restricted-login raw
  error and booking replay 503). Both are resolved in the final 304/304 run.
- Focused intermediate attempt: one Firestore gRPC setup/deadline failure and
  one cancelled file; the outer 240s deadline stopped it. No bypass was observed.
  Fresh, bounded serial execution completed all suites and shut down cleanly.
- First CSP browser run used a GitHub project-base build as a root-path fixture,
  so its bundle could not mount. The Cloudflare root-path build passed **12/12**;
  the supported GitHub-base build also compiled successfully.
- Initial Iota scan exposed the Trivy filesystem-schema bug. After repair all
  scanner phases completed; a separate unavailable version query alone made the
  wrapper's initial status ERROR (its original attempt detail was not retained). A bounded version-only retry passed in 0.22s.
  Sanitized evidence preserves the original ERROR and documents the resolved
  status rather than relabeling that original invocation as clean.
- Final emulator/browser listeners at 8080, 9099 and 4191–4194 were closed.
  No unrelated user processes were stopped.

## Builds, static checks and scanners

- TypeScript/lint: **PASS** after the sign-in fix.
- Public and Studio production builds: **both PASS** after the sign-in fix,
  with `CF_PAGES=1` for root-path CSP acceptance. Default builds also passed.
  Existing large-chunk and future-native-config-loader advisories remain.
- Supply-chain guard: **476 entries / 17 Actions / 0 failures**.
- `git diff --check`: **PASS**.
- Semgrep **1.184.0**: 380 paths; **0 errors/warnings, 0 unexplained gaps**.
  Final 16 candidates match Theta's justified exceptions. One intermediate
  browser diagnostic-format candidate was reviewed as contextual and was not
  reproduced in the final scan. Focused scan of final scanner Python changes:
  **2 files, 0 findings, 0 errors**.
- Gitleaks **8.30.1**: 454 commits across available local refs/reflogs,
  nonshallow history; 10 historical and 13 current candidates retain Zeta/Theta
  public-config, demo-verifier and synthetic-test-key classifications.
- Trivy **0.71.2**: **0 findings**, root 444 distinct package/version pairs
  (472 entries) plus browser-tool 4 pairs; no missing lockfiles or packages.
  DB v2 updated **2026-11-07 06:54 UTC**, downloaded **13:02 UTC**, next update
  **2026-11-08 06:54 UTC**. Fresh at verification; no dependency upgrades.
- npm **12.2.1**: root and browser audits **0 vulnerabilities**.
- All **39 final scanner candidates** are justified exceptions; none silently
  suppressed. Automatic candidate status remains FINDINGS, not zero findings.

See `IOTA_SCANNER_EVIDENCE.json` for sanitized coverage/triage and metadata
recovery, and `IOTA_REGRESSION_EVIDENCE.json` for test/browser/probe counts.
Raw logs remain private local `/tmp/iota-*` evidence and are not committed.

## Remaining manual / production gaps

`adb devices -l` completed successfully with **zero attached devices**. Physical
Android USB-reverse and LAN connectivity are **UNVERIFIED**, although automated
reverse-port configuration and exact opt-in host/origin tests pass.
Real OAuth popup/storage behavior, payment/provider delivery, deployed security
headers/routing/TLS, IAM/App Check/Storage configuration, credential reuse outside
repository evidence, isolated backups and recovery drills remain unverified or
operational requirements from `ETA_BROWSER_CLOUD_SECURITY.md`. Firebase Auth
account disablement alone is not claimed to revoke issued SDK tokens; persisted
status enforcement is covered locally. Heuristic scanners do not replace rules
emulator tests or manual review. Advisory freshness requires a later release-time
rerun. No production release certification is inferred from this local PASS.

All Alpha–Iota changes remain uncommitted on `security/remediation`. No commit,
push, merge, deployment, production access, history rewrite or next-phase work.
