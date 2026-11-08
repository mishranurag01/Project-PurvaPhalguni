# Local security scanners

Run `npm run scan:security -- --output /tmp/purva-security-results` from a full
Git clone. Requires Semgrep 1.184.0, Gitleaks 8.30.1, Trivy 0.71.2, npm 12.2.1,
and Python 3.12 (the versions verified in Theta). Advisory services and Trivy
OCI repositories require network access; source is scanned locally, with no
Semgrep token, cloud analysis, metrics, or ZAP. An execution or coverage error
returns 2; retained candidates return 1; zero candidates returns 0. A clean
scanner result is not a complete application security assessment.

`rules/` contains the seven original public Semgrep registry packs, fetched
2026-11-07. Each rule retains its upstream metadata and license notice.
`manifest.json` records the download URL, rule count, and SHA-256 of the
canonical JSON snapshot. These snapshots are for internal scanning under their
individual upstream licenses, including Semgrep Rules License v1.0; do not
repurpose or redistribute them as a competing rules service. Updates require
an explicit review, updated hashes, and rerunning parser/coverage checks.
The scanner never silently downloads a changed rule pack.

The source snapshot includes tracked and nonignored untracked supported text,
including tests and `.github`. Generated/dependency/private ignored files,
binary assets, unsupported extensions, rule snapshots, and human reports are
explicitly inventoried or described in the report. No size-based source skip
is enabled. Semgrep's default ignore list is overridden. JSON/TOML may have no
applicable semantic rule; lockfiles are covered by Trivy and npm audit.
Firestore rules have no native Semgrep semantic parser: the generic check
only catches unconditional grants. Existing emulator authorization tests are
the meaningful semantic coverage (91 passing Beta/Epsilon tests retained).
Raw outputs are private temporary files, deleted after processing. Sanitized
JSON retains candidate locations/IDs and coverage, without source snippets,
secret matches, arbitrary scanner messages, or credential values.

Gitleaks scans all locally available refs and reflogs plus current source.
Shallow history is incomplete; remote/unavailable/deleted Git objects cannot
be claimed as scanned. See `docs/security/ZETA_SUPPLY_CHAIN.md` and the Theta
report for retained public Firebase configuration, demo-verifier, and
synthetic test-key classifications. Candidates stay visible rather than
being suppressed by broad allowlists. Trivy includes development dependencies,
checks each npm lockfile target, and fails freshness validation after 48h.
Repository evidence cannot prove provider credential rotation or production
configuration.

Gitleaks suppression policy (PR #51): both modes use an isolated `useDefault`
configuration and ignore inline `gitleaks:allow` markers. Repository config/env
allowlists cannot override it. Gitleaks 8.30.1 also unconditionally reads the
source-root ignore file, even with an explicit ignore flag: history therefore
uses a private empty worktree with the actual Git directory (all refs/reflogs,
no clone or history mutation); current scanning uses a private text snapshot.
A root `.gitleaksignore` is scanned under a temporary harmless filename and
findings map back to its original path. Its contents are not omitted. Run
`npm run test:scanner-native` with installed Gitleaks, Trivy and Semgrep for the eleven native
history/current, repository-control and inline-suppression regressions; fast policy tests stay in existing CI.
