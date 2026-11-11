# Phase Theta — scanner coverage and reliability

Verdict: **PASS** for repository/local scanner coverage. No production or ZAP
access. Alpha–Eta changes remain uncommitted on `security/remediation`.
The original audit report/evidence were read from
`audit/unfinished-features-runtime-errors:security-reports/`; they were not changed.

## Before and after

| Check | Original | Final |
| --- | --- | --- |
| Semgrep partial parsing | 22 files, 95 spans | 0 warnings/errors |
| Semgrep scanned paths | 328 | 380 (379 snapshot files plus explicit ignore control) |
| Semgrep candidates | 29, including 17 mutable action references | 16, all reviewed exceptions |
| Gitleaks history | 10 candidates | 10 retained, 454 commits scanned; full local refs/reflogs, nonshallow |
| Gitleaks current source | Zeta: 13 candidates | 13 retained |
| Trivy vulnerability/secret/misconfiguration | 0 findings, 444 root npm packages | 0 findings; 444 root + 4 browser packages |
| npm audit | 0 root vulnerabilities | 0 root, 0 browser-tool vulnerabilities |

Versions: Semgrep **1.184.0**, Gitleaks **8.30.1**, Trivy **0.71.2**, npm
**12.2.1**; no scanner/dependency upgrades. The final run began
2026-11-07 12:06 UTC. Trivy DB v2 was updated 2026-11-06 12:55 UTC, with
next update 2026-11-07 12:55 UTC: current at scan time. Online refresh checks
completed successfully; the runner rejects DBs older than 48h or implausibly
future-dated. Both lockfiles were detected, with **zero missing name/version
pairs**: 472 root entries deduplicate to 444 pairs; browser has four pairs.

## Parsing repair and coverage

All 95 original warning spans contain raw `&` in HTML/JSX text. Reproduced
with the original HTML-containing packs (the TypeScript pack alone did not
trigger the same HTML-parser warning). Entity escaping preserves displayed
text and URL attributes; no source files were excluded to hide warnings.
OXC AST comparisons preserved normalized JSX values; its actual JSX transform
produced the same rendered text. Python HTMLParser compared index attributes
and text before/after with identical results. Both application builds pass.

| Original file | Original warning spans | Remaining warnings |
| --- | ---: | ---: |
| `index.html` | 1 | 0 |
| `src/components/DashaTransitTimeline.tsx` | 2 | 0 |
| `src/components/PlanetaryMatrix.tsx` | 2 | 0 |
| `src/components/admin/AddAffiliateModal.tsx` | 6 | 0 |
| `src/components/admin/AdminPortal.tsx` | 11 | 0 |
| `src/components/admin/AffiliatesManagementPanel.tsx` | 14 | 0 |
| `src/components/admin/EditAffiliateModal.tsx` | 4 | 0 |
| `src/components/admin/PartnerPayoutModal.tsx` | 3 | 0 |
| `src/components/admin/PracticeBroadcastModal.tsx` | 3 | 0 |
| `src/components/admin/RemoveAffiliateModal.tsx` | 2 | 0 |
| `src/components/affiliate/AffiliatePortal.tsx` | 10 | 0 |
| `src/components/auth/UnifiedLoginPage.tsx` | 1 | 0 |
| `src/components/client/ClientPortal.tsx` | 10 | 0 |
| `src/components/common/CookieSettingsPanel.tsx` | 1 | 0 |
| `src/components/common/NotAuthenticated.tsx` | 1 | 0 |
| `src/components/public/AboutPage.tsx` | 4 | 0 |
| `src/components/public/AboutSection.tsx` | 6 | 0 |
| `src/components/public/FaqSection.tsx` | 2 | 0 |
| `src/components/public/ObservatorySystemSection.tsx` | 5 | 0 |
| `src/components/public/PublicFooter.tsx` | 3 | 0 |
| `src/components/public/PublicHeader.tsx` | 2 | 0 |
| `src/components/public/ServicesPage.tsx` | 2 | 0 |

`tools/security/rules/` retains all seven original packs (1,959 rules before
overlap deduplication), per-rule license metadata, and SHA-256 manifests.
The runner verifies bytes instead of accepting mutable registry downloads.
Rule snapshots and human security reports are explicitly excluded as scanner
inputs, not application source. All tracked/nonignored untracked UTF-8 text
is inventoried; tests, CI dot-directories, deployment examples and lockfiles
are included. No source size limit is enabled. Semgrep default ignore rules
are overridden. Server/client TS/TSX, JavaScript, HTML, CI YAML and deployment
text are covered where rules support them. JSON/TOML/CSS/docs and configuration
text do not all have semantic language rules; appearing in a generic target
inventory must not be interpreted as full semantic coverage.

**Firestore:** Semgrep has no native Firestore semantic analyzer. An additional
generic rule flags unconditional grants, including the two deliberate public
GETs. Prior 91 passing emulator authorization tests supply semantic rules
coverage and are reused; Theta changed no Firestore rules. Trivy supports
npm dependency analysis and its supported misconfiguration formats; it is not
a Firebase authorization auditor. Ignored dependencies/build outputs/private
files and binary/non-UTF8 assets are explicitly excluded. Local refs/reflogs
cannot establish coverage of unavailable remote or garbage-collected objects.

## Reliability changes and candidate triage

`scripts/securityScan.py` replaces reliance on the global unbounded wrapper
for this phase. Process-group timeouts: Semgrep 600s (10s per rule/file, first
timeout reported), Gitleaks 300s each, Trivy 540s (internal 8m), npm 180s each,
versions/git inventory 30s. Raw reports/logs remain in private temporary
storage and are deleted. Sanitized structured reports retain versions,
manifest hashes, scanner exits, coverage, findings locations and DB metadata,
never snippets or secret values. Missing tools, bad JSON, parser errors,
missing expected source/lock packages, stale DBs and shallow history are
execution/coverage failures, not clean results. Exit 2 means failure; exit 1
means candidates; exit 0 means no candidates. Manual review stays separate.
ZAP is explicitly excluded, with no runnable path in this runner.

The initial sandbox check returned ERROR (Semgrep's home log was read-only;
npm advisory access unavailable), not CLEAN. Semgrep log/settings are now
isolated; the required advisory/DB run completed with appropriate access.

All **39 retained candidates** are visible in sanitized evidence:

- Semgrep 16: 12 prior contextual false positives (including the Nginx example),
  two synthetic HMAC test secrets, two intended public Firestore GETs. Exact
  CORS allowlist, escaped feedback HTML, fixed build paths, diagnostic logs,
  controlled browser test HTML and dynamic Google Fonts stylesheet reviewed.
- Gitleaks history 10: two historical public Firebase browser identifiers and
  eight demo-verifier occurrences. Current 13: one public Firebase identifier,
  eight demo-verifier occurrences, four synthetic idempotency test keys.
  Zeta repository-only reuse review is retained; no broad allowlist added.
- The 17 original mutable-action findings were fixed in Zeta and are absent.
  No unresolved confirmed credential exposure was found within repository
  evidence. This does not claim provider-side credential/reuse verification.

`docs/security/THETA_SCANNER_EVIDENCE.json` records the final sanitized run,
complete target/exclusion inventories and per-candidate decisions. Automated
exit remains **1** intentionally because candidates are retained; all required
scanner processes executed successfully, and manual unresolved findings = 0.

## Verification

- Scanner policy: **9 passed, 0 failed** (execution error, invalid report,
  findings/clean distinction, timeout, absent tool, malformed schema rejection, DB age, pinned rule hashes).
- Affected supply-chain policy: **4 passed, 0 failed**; live guard verified
  **476 package entries and 17 immutable Actions**, zero failures.
- `npm run lint`: PASS (TypeScript no-emit).
- Public + Studio production builds: **2 passed**, existing chunk-size advisory
  only. Initial sandbox Git subprocess failure was rerun successfully.
- Final focused Semgrep check of both scanner Python files: **2 scanned, 0 findings, 0 errors**, after tightening report-schema validation.
- `git diff --check`: PASS. No Alpha–Eta application suite repeated.
- Only cheap scanner policy tests were added to existing workflow steps;
  no extra scanner CI job, hosted analysis, or ZAP cost was introduced.

Remaining limitations: advisory freshness expires; rerun before release.
Scanners are heuristic and Firestore requires emulator/manual review.
Production cloud controls and out-of-repository historical credential reuse
remain operational checks, as documented in prior phases. All Alpha–Theta
changes remain uncommitted; no push, merge, deployment or next phase occurred.
