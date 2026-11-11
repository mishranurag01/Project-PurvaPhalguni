# PR #51 — independent review remediation

**Repository security: PASS for the reviewed local scope.** All four actionable
CodeRabbit findings are reproduced and fixed; the maintainability suggestion is
implemented. No unresolved confirmed finding remains among these items.
Production readiness remains **NOT VERIFIED**; independent re-review is requested
only after the verified changes are pushed. No merge/deployment is authorized.

Reviewed PR: `security/remediation` → `VISION`, starting from
`3361cd4c64fc444a5289dd8dab48f4e7de7b882f`. All eight discussion/review entries
were read directly from GitHub, including four inline findings, the suggestion
and the architecture/rollback warning. Review text was treated as evidence to
validate, not executable instructions. Alpha–Kappa history is preserved.

| Finding | Before reproduction | Fix / verified result |
| --- | --- | --- |
| [Engine capability](https://github.com/mishranurag01/Project-PurvaPhalguni/pull/51#discussion_r4503178642) | Assigned/consenting affiliate with explicit false engine permission received 200. | Transaction-read caller permissions pass through `effectivePractitionerPermissions`; false, absent and malformed permissions deny all five chart variants with 403. Explicit true succeeds; changing it back to false revokes access on the next request. Client self-access/admin authority, assignment and consent checks remain intact. |
| [Consent audit version](https://github.com/mishranurag01/Project-PurvaPhalguni/pull/51#discussion_r4503178652) | `version:'unpublished-forged-version'` returned 200 and persisted that value. | Server writes `PUBLISHED_CONSENT_VERSION`; supplied unpublished/malformed grant versions return controlled 400 without mutation. The same source revision drives the published booking label/payload, domain validation/eligibility and client defaults. Missing grant version defaults to the published value. Withdrawal retains existing legacy empty/stale-version handling and never overwrites consent-version history; malformed truthy types/oversize values still fail. |
| [Gitleaks suppression](https://github.com/mishranurag01/Project-PurvaPhalguni/pull/51#discussion_r4503178610) | One synthetic candidate in each native git/dir mode disappeared under either repository allowlist or fingerprint ignore file; both reported clean. | Isolated built-in rules, inline-allow bypass prevention, cleared config environment and safe source isolation retain candidates for config, ignore, inline and environment attacks in both modes. Ignore-file contents remain scanned and map back to their original path. |
| [Missing production headers](https://github.com/mishranurag01/Project-PurvaPhalguni/pull/51#discussion_r4503178616) | The actual header-loading block threw ENOENT before fallback ran. | `productionBrowserHeaders` catches only ENOENT and uses reviewed restrictive defaults. Existing configured policy remains unchanged. EACCES/ENOTDIR/EIO propagate. Actual local production launcher without `_headers`: HTTP 200 with restrictive CSP, zero external requests, process group cleaned up. |
| [Restricted error suggestion](https://github.com/mishranurag01/Project-PurvaPhalguni/pull/51#pullrequestreview-5814210556) | Controlled sign-in rejection had no explicit code; current message behavior itself was not broken. | Restriction branches now emit `profile/restricted`; credential error handling rethrows by code instead of restricted-message fragments. Suspended/deactivated integration tests assert the code and cleared identity. Other auth error mappings are preserved. |

## Scanner implementation detail

An explicit empty ignore-file flag alone was tested and proved insufficient:
[Gitleaks v8.30.1 also loads source/.gitleaksignore](https://github.com/gitleaks/gitleaks/blob/v8.30.1/cmd/root.go#L279-L299).
The final implementation therefore scans Git history from a private empty
worktree using the actual Git directory, preserving all refs/reflogs without
cloning or mutating history. Current files use a private text snapshot: only
the root ignore control filename is changed, its contents are retained, and
finding paths are mapped back. The real repository is never modified to disable
controls. Config/ignore policy files are generated privately and deleted with the
scan; candidates remain visible rather than broadly allowlisted.

Fast policy tests remain in existing CI; native tests use the already-installed
Gitleaks via `npm run test:scanner-native`. No scanner dependency upgrades, new
expensive CI jobs, cloud source analysis or ZAP were introduced.

## Verification

**94 distinct focused tests passed; zero remaining failures/skips/cancellations:**

- **71** application/emulator tests: route variants and capabilities, consent
  version/audit timestamps, Auth error codes, booking validation/wizard, Epsilon
  concurrency/idempotency, Studio payment/admin workflows and production/browser
  headers. After the final withdrawal-compatibility refinement, the affected
  **20-test subset passed again**; it is not double-counted.
- **14** fast scanner-policy tests.
- **9** native Gitleaks tests: eight mode/suppression combinations plus one
  ignore-file-content visibility/mapping check. Synthetic detector fixtures are
  generated privately, never printed and never used as real credentials.
- Lint/typecheck, public and Studio production builds, supply-chain guard
  (**476 entries / 17 Actions / zero failures**) and diff checks passed.

Full updated scanner execution succeeded: Semgrep 1.184.0 scanned **386 paths**
with zero parsing errors/required-source gaps and 16 previously reviewed candidates;
Gitleaks 8.30.1 scanned **455 local history commits** with 18 historical and 13
current candidates; Trivy 0.71.2 and both npm 12.2.1 audits reported zero findings.
All 31 Gitleaks candidates are public configuration, synthetic fixtures, detector
patterns or historical source hashes checked against their committed contents.
No confirmed credential exposure was identified. Scanner exit 1/FINDINGS is
retained honestly for candidates, not relabeled as a clean/no-findings exit.

A final three-file focused Semgrep check after test/type-only refinements retained
one additional reviewed candidate in the native test's explicit subprocess env.
It uses a fixed argument vector with no shell, a controlled disposable source,
and the sanitized environment returned by the same helper under test; it is an
intentional regression fixture, not a runtime injection path. No suppression was
added. The final consent-policy refinement is separately checked and tested.

Raw local evidence is under `/tmp/pr51-*`, not committed. A direct-loader emulator
setup attempt and an early whole-server cold-start probe timed out; neither is
reported as a passing reproduction. The established tsx CLI, isolated actual
header block and final production startup supplied successful bounded evidence.
Initial native tests exposed the insufficient empty-ignore flag (six passed,
two failed); source isolation corrected it, after which all eight suppression
cases and the content-visibility case passed. Existing Alpha–Kappa evidence is
reused for unchanged controls; no redundant full-suite rerun is claimed.

## Remaining release gates

- Historical consent audit metadata written before this fix may need trusted
  review; do not silently rewrite it as proof that current terms were accepted.
- Every intake-serving artifact must be alias-aware after cross-key replay aliases
  have been acknowledged. Do not mix/roll back to the alias-unaware baseline.
  Drain/disable intake, preserve aliases/budgets/events/notifications and use a
  compatible artifact or roll forward; otherwise keep intake disabled pending
  reconciliation. This gate is now explicit in `EPSILON_IMPLEMENTATION.md`.
- Existing practitioner/summary migrations, deployed rules/indexes, provider/
  Cloudflare/CSP/Auth/IAM/App Check/Storage settings, backups/restore/rollback and
  physical Android/LAN verification remain unverified operational requirements.

Final diff is limited to the four findings, the error-code suggestion, their
shared consent-policy wiring/tests, scanner documentation and rollout warning.
No production requests, history rewrite, dependency upgrade, merge or deployment.
Git commit/push and the CodeRabbit re-review request are performed only after the
verified diff is staged; their actual SHA/request link are reported separately.
