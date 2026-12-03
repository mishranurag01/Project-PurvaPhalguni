# Security remediation integration clearance

**PASS — Clearance 05C comprehensive gate passed; locally verified for independent review, not deployed.**
Date: 2026-11-14. Branch: `security/vision-remediation-integration`.
Integrated security source HEAD before the test-only repair commit:
`85da4cffea0e6494272274ed2e906c8c4e034de8`. The 05C repair/report commit follows this HEAD.
Freshly fetched base: `origin/VISION` at
`5cd6b9df195f5ed50e962005d102a75977e3b69d`.
No push, PR, merge, deployment or repository-setting change was performed.

## Traceable integration

Each original commit exists locally and has the base above as its sole parent.
All three original clearance reports were reviewed and retained unchanged.
Cherry-picks used `-x`, in the requested order:

| Finding | Original commit | Integrated commit |
| --- | --- | --- |
| V-001 | `141c067f3d2ea25af5b4ce94b2d06c436e7e7721` | `e59a4acd6aa1555079af813fd18958b5f08d0707` |
| V-002 | `f35dc037462296e2d8bdd1019f75a607dd272c45` | `0c09f5a3b26d0d0f1d7b02d29875431e374678c9` |
| V-003 | `31e90c9edc806f70bf69681fcafa690748b7d662` | `85da4cffea0e6494272274ed2e906c8c4e034de8` |

Two textual conflicts were resolved without changing security policy:

- `src/tests/legacyRouteSecurity.test.ts`: retain both original V-001 status and
  V-002 pagination regression blocks, in that order, with their assertions intact.
- `package.json`: retain both `apiRequestBudgets.test.ts` and
  `functionalConsent.test.ts` exactly once in `test:security`, plus the consent
  browser script. No test or assertion was disabled.

At Clearance 05, the committed diff had the union of the intended **61 files**. **59 blobs**
match the corresponding source commits exactly; the two files above contain the
explicit unions. There are no integration-only implementation changes. Original
branches/worktrees remain intact. G-001's uncommitted report remains in its original
worktree, with unchanged SHA-256
`eb896a454be3a1bd642d8195e4f2191a8d4f652f9922a94373558d8d06c74537`.

## Before/after and combined review

| Boundary | Before | Integrated behavior and evidence |
| --- | --- | --- |
| Practitioner SDK access | Assigned practitioners retained booking/note/summary access to restricted targets. | Shared assignment helper additionally requires active target status; pending/suspended/deactivated and malformed statuses deny access. Legacy absent status remains active. Assignment, clinical consent and authorship checks remain. |
| SDK/API consistency | Backend status denial could be bypassed through SDK operations. | Rules matrix and merged API regressions verify status/assignment/consent boundaries. Active admin access and the exact restricted-client SDK consent-withdrawal exception remain intentional; no new private-data exception is introduced. |
| API budgets | Intake, auth/me and migrated APIs lacked request budgets. | Socket-IP budget precedes parsing/Firebase work after cheap CORS handling. Verified-UID read/write budgets precede profile/route database work. Private per-response state prevents double charging without caching authorization. Revocation/status checks remain. |
| Legitimate workflows | Unbounded repeated requests amplified work. | Budget tests cover distinct UIDs, token rotation/forged UID hints, read/write separation, aliases, HEAD, replay rejection and forwarded-header spoofing. Authentication, booking and Studio cases execute in the comprehensive pass. Staging/public limits remain. |
| Pagination | Client/admin booking histories were unbounded. | At most 100 returned/101 fetched, document-ID continuation, unchanged owner filtering and detail authorization. Emulator tests retrieve all 105 records without duplicates; invalid cursors deny. No cursor is exposed from consent-filtered practitioner histories. |
| Optional network activity | Fonts loaded from Google and IPinfo ignored functional preferences. | Current valid functional consent is required at the IPinfo boundary. Rejection/withdrawal blocks subsequent calls; pending results are aborted/rechecked. Browser/manual location and synthetic horoscope calculation still work. Clinical and browser-functional consent remain separate policies. |
| Fonts/CSP | Third-party font requests were unconditional. | Same five public families/styles are self-hosted; Google Fonts CSP allowances are removed. Browser and built-CSP tests load six faces, including italic/Devanagari, with no foreign requests. Other necessary-provider directives remain. |

No newly granted cross-user or privilege-escalation path was found in the combined
review. This is bounded local evidence, not proof for every document/query or a
substitute for independent human review. Some malicious rules requests reach the
existing expression-budget denial; representative legitimate access tests pass.

## Clearance 05 verification (historical)

Only synthetic fixtures, loopback services and demo Firebase emulators were used.
Credential variables were removed; a disposable HOME/config isolated provider
credentials. Demo ports: Firestore **18085**, Auth **19095**, hub **14405**, logging
**14505**, websocket **19155**. Focused, comprehensive and diagnostic runs used fresh
emulator processes; all shut down successfully. Browser contexts block/intercept
nonlocal requests and were closed. No hosted load tests or production data access.

| Check | Result |
| --- | --- |
| Focused integration: rules, budgets, consent, authorization, backend/browser security | **206 pass, 0 fail/skipped**, exit 0 |
| Intercepted consent/font/manual-horoscope browser checks | **6 pass, 0 fail**, exit 0 |
| TypeScript: `npm run lint` | **pass**, exit 0 |
| One comprehensive pass across **45 registered test files** | **536 tests: 533 pass, 3 fail, 0 skipped**, exit 1 |
| Isolated failing profile case on fresh emulators | **1 pass, 0 fail**, exit 0 |
| Pure roster-validator diagnostic | Valid roster accepted; appended role-less fixture rejected |
| Website/Studio builds: `CF_PAGES=1 npm run build:admin` | **both pass**, exit 0 |
| Built website `_headers` applied in local Chromium | **6/6 font faces load**, zero foreign requests, exit 0 |
| Scope, changed-line sensitive-pattern, checksums and whitespace review | **pass**; no audit scanners rerun |

The focused set included `firestoreRules`, `apiRequestBudgets`, `apiRateLimit`,
`apiResilience`, `functionalConsent`, `legacyRouteSecurity`, `summaryAuthorization`,
`practitionerPermissions`, `browserSecurity`, `productionHeaders` and
`unifiedAdminSecurity`.

The comprehensive adapter extracted every file from `test`, `test:security` and
`test:rules` and executed each once with Node/tsx, concurrency 1 and the repository's
120-second test timeout. This covers the `test:all` file set while avoiding its
`&&` short-circuit after main-test failures. It did not suppress failures or omit
later security/rules files. **Clearance 05 ran one comprehensive pass. Clearance 05B below records its separately authorized single pass.** Build warnings
about chunk sizes/timing remain unchanged. A temporary font-check harness initially
needed an ES-module extension; its corrected run passed without source changes.

## Clearance 05 failure diagnosis (original defects repaired in 05B)

1. `renderWake.test.tsx`: **timer clamps at thirty seconds independently of backend
   status; initial UI is accessible** expects the old `aria-expanded=false` markup.
2. `renderWake.test.tsx`: **public activation wiring is fire-and-forget and preserves
   disabled-service gate** expects the old affirmation toggle source expression.
   At Clearance 05, both assertions and DailyAffirmation source were unchanged from
   origin/VISION; both failures were documented in the audit. Clearance 05B confirmed
   the already-intended one-way reveal and repaired the stale assertions only.
3. `studioApi.test.ts`: **unified profile edits use actual users and preserve native
   consent evidence and administrator membership** received **400 Invalid
   administration record**, rather than 200. It passes unchanged when isolated on
   fresh emulators. The rules suite retains unchanged malformed-user
   fixtures, including a role-less deactivated record; the unchanged whole-roster
   validator rejects that shape. A pure in-memory control independently reproduces
   rejection. This matches the audit's fixture-contamination diagnosis. The 400 is
   a schema guard, not a 429 from the new budgets. Clearance 05B isolates and cleans these fixtures without changing the validator;
   production roster validity is not inferred from local test results.

## Clearance 05B — test-only gate repair (historical)

The prior report and all original remediation work were preserved. Investigation
confirmed the UI change was intentional: commit
`a6e99a27d2cb23f3c4f5cce69e9e485b833bcf3b` explicitly established one-way reveal.
Current behavior was checked in a local browser rather than changing the UI to
match old tests.

Only two test files were repaired:

- `src/tests/renderWake.test.tsx`: replace the obsolete expansion-state assertion
  with initial reveal-button semantics, its accessible name, visible title and no
  premature result status. Replace the obsolete toggle-expression pattern with the
  current click-handler/nonblocking `void wakeRender()` contract. Existing wake,
  timeout, daily-calendar, disabled-service and edge/security assertions remain.
- `src/tests/firestoreRules.test.ts`: use dedicated
  `demo-purvaphalguni-rules` instead of the backend suite's `demo-purvaphalguni`
  namespace. Clear the owned fixture project on exit, with client cleanup in
  `finally`. Intentionally malformed authorization fixtures and every assertion
  remain unchanged. No sanitization of API input or validation bypass was added.

Isolation controls seeded a valid sentinel in the backend project, ran the full
rules suite, then confirmed the sentinel was unchanged and the rules-project roster
was empty. The unchanged profile test then passed against that same emulator run.
Thus cleanup does not erase backend fixtures to make validation pass.

| Clearance 05B check | Exact result |
| --- | --- |
| Affected full rules + renderWake test files | **134 pass, 0 fail/skipped**, exit 0 |
| Backend sentinel preservation / rules-roster cleanup | **both controls pass** |
| Profile test immediately following affected files | **1 pass, 0 fail**, exit 0 |
| Unchanged affirmation in a local browser | **4 checks pass**: initial accessibility, polite one-way result, reveal before pending wake completes, 04:00 IST rollover; zero foreign requests |
| Existing consent/font/manual-horoscope browser coverage | **6 pass, 0 fail**, exit 0 |
| TypeScript: `npm run lint` | **pass**, exit 0 |
| One comprehensive pass, same **45 registered files** | **536 tests: 533 pass, 3 fail, 0 skipped**, exit 1 |
| Unchanged Kappa file, targeted diagnostic on fresh emulators | **15 pass, 0 fail/skipped**, exit 0 |

All three original failing cases passed in the 05B comprehensive run, including
the whole-roster profile save. The new failures were two requests hitting the
unchanged `AbortSignal.timeout(10000)` deadline in `legacyRouteSecurity.test.ts`:

1. `affiliate engine access requires an explicit current boolean permission` —
   `TimeoutError: The operation was aborted due to timeout`.
2. `consent audit version is published authority; withdrawal preserves history` —
   the same TimeoutError.
3. Their parent `Kappa: route variants retain authoritative identity, assignment,
   consent and response contracts` is also counted as failed. These are **two HTTP
   deadline failures plus the failed parent**, not three independent assertion
   mismatches.

The same Kappa file passed unchanged in isolation, including both cases, with the
10-second deadlines intact. No wrong permission/consent response was demonstrated,
but the combined-run latency cause is not established. The red comprehensive result
is retained; targeted success is not substituted for a green full gate. No timeout
was enlarged, no retry added, no assertion disabled, and **no second comprehensive
pass was run in Clearance 05B**. A temporary clock-controlled browser harness needed
native activation/frame advancement; the corrected check passed without UI changes.

The 206 focused security assertions remain in the comprehensive file set. A line
comparison confirms all rules assertion lines are preserved; other focused-security
files and all existing consent/browser coverage are unchanged. Their presence does
not erase the two Kappa runtime failures. No application authorization, rate limits,
consent behavior, production configuration or UI implementation changed. Previous
website/Studio build evidence remains applicable to identical application source;
builds were not needlessly repeated for these test-only edits.

At Clearance 05B the commit condition was not met, so the repairs/report remained
uncommitted. Clearance 05C preserved that work and performed the verification below.

## Clearance 05C — exact classification and controlled verification

The three failed test entries in the 05B run are fully accounted for:

| Failed name | Classification |
| --- | --- |
| `affiliate engine access requires an explicit current boolean permission` | HTTP fetch exceeded its existing 10,000 ms deadline; `TimeoutError` |
| `consent audit version is published authority; withdrawal preserves history` | Same HTTP deadline expiry; `TimeoutError` |
| `Kappa: route variants retain authoritative identity, assignment, consent and response contracts` | Parent marked failed because those two subtests failed; **not a third independent assertion failure** |

Existing logs were examined first. Clearance 05B recorded 536 tests, 533 pass and
three failed nodes as above; its isolated Kappa file passed 15/15. The earlier
Clearance 05 run had different failures: the two stale affirmation assertions and
roster contamination. All three original cases passed after the 05B repairs.

The task context reports that the Kappa deadline failures also reproduce on the
unmodified VISION parent. Independent source comparison against `5cd6b9d` confirms
that the HTTP helper/deadline and both affected test blocks are byte-identical.
No VISION worktree or protected branch was changed, and no baseline full suite was
repeated. These failures are not newly introduced timeout/assertion changes.

Diagnosis and controls:

- **Startup:** prior logs show successful emulator readiness, fixture creation and
  early Kappa cases before the late deadline failures. The controlled runs used
  fresh emulator processes and explicitly confirmed both loopback ports before
  tests; no startup failure was observed.
- **Resources:** initial host inspection showed 3,795 MiB RAM, about 2,352 MiB swap
  in use, and I/O pressure. This makes contention plausible but does **not** prove
  the historical cause. Only test-owned work was serialized; other host activity
  was observed rather than killed or claimed absent.
- **Concurrency:** one Node test file at a time, the existing 120-second runner
  timeout and existing 10-second HTTP deadline were retained. Nested-test awaits
  and intentional concurrent security tests were unchanged. No builds, browser
  jobs or typechecks were launched alongside the comprehensive pass.
- **Shared state/cleanup:** the dedicated rules namespace and `finally` cleanup
  from 05B remain. Backend sentinel preservation, an empty rules roster and the
  following profile-save success were already verified. Kappa setup/cleanup code
  was unchanged. Each diagnostic/full emulator pair shut down successfully.
- **Observation only:** passive Undici diagnostic channels recorded route-family
  timing, without headers, tokens, bodies or URL identities. JVM GC/resource samples
  were captured. No fetch implementation, assertion, retry policy, heap limit,
  application setting or test deadline was changed.

| Clearance 05C check | Exact result |
| --- | --- |
| Instrumented Kappa diagnostic, fresh emulators | **15 pass, 0 fail/skipped**, exit 0 |
| Diagnostic HTTP timing | **244/244 complete**, no errors; maximum **452 ms** |
| One controlled comprehensive pass, all **45 registered files** | **536 pass, 0 fail, 0 skipped/cancelled**, exit 0 |
| Kappa HTTP timing within comprehensive pass | **244/244 complete**, no errors; maximum **482 ms** |
| Full-run JVM/resource observation | 151 samples; Java RSS peak **402 MiB**, available-memory minimum **620 MiB**; maximum GC pause **19.114 ms** |
| Background host pressure observed during full pass | I/O full avg10 peak **44.04%**, memory full avg10 peak **28.05%**; not evidence of an idle host |

The controlled full pass used the same complete test-file set, single-file
concurrency and deadlines as before, on fresh `demo-purvaphalguni` emulators.
Only **one comprehensive pass** was run in 05C; no retries-to-green or test filtering
were used. Diagnostic scripts, timing samples and logs remain outside the repository.

Accurate classification: the previous Kappa failures were intermittent HTTP deadline
expirations, plus parent aggregation, rather than demonstrated incorrect permission
or consent assertions. Their precise historical trigger remains unproven. Healthy
isolated and comprehensive results do not certify production performance or rule
out future resource-sensitive timing failures.

All 206 focused security assertions remain intact and are included in the passing
comprehensive file set. The rules assertion lines were compared with the integrated
HEAD and are unchanged. Existing 05B evidence remains: 134/134 affected tests, the
following 1/1 profile test, four interactive affirmation checks, 6/6 consent/font/
manual-horoscope browser checks and TypeScript passed. Those source/coverage files
were not altered in 05C. Prior application-build evidence remains applicable because
application and production-configuration source is unchanged.

The only pending source repairs being committed are the two 05B test files plus
this updated report: current one-way affirmation expectations, and rules-fixture
namespace/cleanup. No additional Kappa source change is supported or needed for
this passing verification. No assertions were weakened or timeouts increased.
The original report was backed up locally before this update. Original remediation
branches/worktrees and G-001's uncommitted documentation remain preserved.

## Retained risks and deployment prerequisites

- **G-001: owner-accepted, not technically resolved.** Risk acceptance does not
  enforce branch protection or prove inaccessible rulesets/bypasses safe. This
  operation did not reconfigure or newly attest GitHub governance.
- **V-002:** budgets remain per-process fixed windows with a 5,000-bucket cap;
  restarts reset them, replicas multiply capacity, and proxied users share the socket
  IP ceiling. Intake quota/duplicate history, practitioner histories, notes and
  summaries retain remaining unbounded queries. UID rejection still needs fresh
  identity verification. Consumers must follow booking `nextCursor` beyond 100 rows.
- **V-003:** withdrawal cannot retract already dispatched, previously consented
  requests. Pending result use/future calls are blocked. If persistent storage
  refuses writes/removal, current-tab denial is enforced but persistence across
  reload cannot be guaranteed. Necessary providers/unrelated media are outside V-003.
- **Production Firebase, Render and Cloudflare behavior: unverified.** No deployed
  rules/IAM, ingress, vendor auto-deploy/check gating, caching, secrets, routing or
  release/artifact pairing is certified by these local tests/builds.
- **ULTRON Phase: deferred verification.** No ULTRON clearance is asserted.
- **Release prerequisites:** independently review this diff and conflict unions;
  retain the now-green local comprehensive gate and monitor the documented timing
  limitation; establish an acceptable governance/promotion gate; verify shared
  ingress limits and API pagination consumers; attest production Firebase and vendor
  settings; review the exact source/artifact/rules/index pair and rollback procedure.
  Standard production-optimized builds passed; provider-bound release configuration
  and deployment remain separate approval/verification steps.

Original V-001/V-002/V-003 clearance reports remain historical per-fix evidence.
Source scope excludes credential locations, `.aws`, `.wrangler`, raw audit evidence,
logs, temporary harnesses and generated build output. No changes were made to
VISION, main, J.A.R.V.I.S, the audit branch or the original remediation branches.

## Clearance 07 — PR #64 browser acceptance repair

Source at investigation: `2f6c258b81b65075856425675cee58a0d43534ba`.
CI run `43587662998`, browser-acceptance job `132426094805`, tested
GitHub's synthetic merge revision `07cbfa3bb0804da1c778e9dd55a5bd94a33d5b45`.
The job log and `admin-browser-evidence` artifact were inspected locally.

- **Accessibility, pre-existing defect:** both serious groups are
  `label-content-name-mismatch` on the Daily Affirmation button at 375 and
  1440 pixels, not two different controls. The accessible name omitted the
  visible subtitle. The unchanged VISION component has the same defect;
  its local public audit reproduces exactly these two groups with 11 functional
  checks passing and no functional failures. The integration's pre-fix audit
  reproduces the same result. The fix removes the overriding aria-label so the native button name comes
  directly from its visible contents, without visual/style or action changes.
  No axe rule, severity, target or gate was disabled.
- **Observatory, outdated assertion exposed by V-003:** the original browser
  fixture rejects functional consent (`Necessary Only`) and then expects a JHora
  request. Under its Permissions-Policy, browser location can be unavailable;
  the previous test depended on the unconsented IPinfo fallback. The unchanged
  VISION browser suite passes 20/20, including this assertion; that result is
  baseline behavior, not evidence that the old consent bypass is acceptable.
  The repaired test retains bounded startup/no-polling checks, asserts zero
  IPinfo requests after rejection, explicitly selects New Delhi, waits for the
  actual JHora request, and again asserts zero IPinfo calls. All external
  providers remain intercepted. No Observatory or consent implementation changes.

The focused Daily Affirmation tests pass 13/13. The final native-name public audit passes 11 functional checks with no
functional failures and no serious/critical groups. It observed one moderate
responsive-overflow warning on `/ayurveda/kapha` at 375px; that separate layout
observation is retained, not suppressed or changed in this repair. An initial
custom-name candidate still failed axe and was replaced by native labeling before
comprehensive verification. Additional final results follow below. Existing production/provider, governance,
rate-budget, withdrawal and ULTRON limitations above remain applicable.

Local evidence is retained outside Git: `/tmp/pr64-browser-ci.log`,
`/tmp/pr64-ci-evidence/`, `/tmp/pr64-public-baseline.json`,
`/tmp/pr64-admin-baseline.log`, `/tmp/pr64-observatory-reproduction.log`,
and `/tmp/pr64-*.log`. The local Observatory failure reused the original
pre-repair compiled integration artifacts and unchanged assertions (only the
redundant build step was skipped in a temporary harness). The baseline ran the
original CI admin-browser command from a detached VISION worktree. The final
public audit uses the CI staging-fixture output and unchanged axe configuration.
Initial local harness setup issues (browser cache under isolated HOME and an
archive lacking Git metadata) were corrected before baseline classification;
they were not the CI blockers. Raw logs/harnesses are not included in the PR.

### Clearance 07 verification outcome

**PASS locally; hosted CI recheck follows the repair push.**

- Focused Daily Affirmation tests: **13/13**.
- Original focused security set: **206/206**, zero failures/skips; all existing
  Firestore, API-budget and consent assertions retained.
- Final staging-fixture public audit: **11 functional checks passed**, zero
  functional failures and **zero serious/critical groups**; the moderate
  overflow observation described above remains outside these blockers.
- Regular and staging Studio PWA acceptance: **7/7 each**.
- Consent/withdrawal/font browser regression: **6/6**, zero hosted requests.
- Actual compiled website/Studio admin-browser acceptance: **20/20**; the repaired
  manual-location Observatory assertion and both zero-IPinfo assertions passed.
  The exact CI chain `npm run test:admin:browser && npm run measure:traffic &&
  npm run model:traffic` exited zero with normal request budgets enabled.
- One comprehensive verification pass over all 45 registered files:
  **536/536**, 27 suites, zero failures/cancellations/skips (134.573 seconds).
- TypeScript passed; website and Studio production-optimized staging-fixture
  builds passed. The admin-browser command also rebuilt both real frontends.
  No deployed provider/release configuration is certified.

Only the Daily Affirmation component, its focused regression test, the existing
admin-browser fixture and this report changed. No dependency, visual styling,
WCAG gate, authorization, request budget, consent or production configuration
changes. All original worktrees/remediation commits and G-001 documentation
remain preserved. No merge or deployment is authorized by this clearance.

The final-source TypeScript recheck passed. A preceding recheck failed with
TS2688 because the temporary dependency symlink was removed before it finished;
restoring that link resolved the setup error without source changes. The traffic
replay measured 93.15% fewer API calls, 98.67% fewer document reads and 98.12%
fewer response bytes against its built-in synthetic baseline. These are local
workload measurements, not production capacity or provider claims.
