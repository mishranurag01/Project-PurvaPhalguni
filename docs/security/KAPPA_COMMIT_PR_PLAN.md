# Proposed combined remediation commit and PR — approval required

Repository certification now passes; production readiness is not verified.
This is a plan only. No staging, commit, push, PR publication, merge or deployment.

Proposed commit title:
`security: remediate API, Firebase and development-server audit findings`

Proposed PR title:
`Resolve security audit findings and close legacy route authorization bypass`

Source branch: `security/remediation`. Base branch: `VISION`.
Local target at review: `e75b1ebbd588bd3cb4f1716659a51e89246d8de4`.
Its merge base with remediation is audited commit
`9c79f962ca15f1563dff542af7027598d30f4e26`; the target tree is identical to that
baseline (one merge commit ahead, no source delta). No merge/rebase was performed.
Refresh/review the actual target after approval; this is not a remote-freshness claim.

Proposed PR description:

> Malformed cookies could terminate the API; stale SDK identity and practitioner
> permission gaps bypassed restrictions; legacy routes trusted memory-backed
> assignment/consent. The changes enforce controlled async errors, persisted
> identity and permission checks, trusted summary approval, atomic booking quotas
> and idempotency, bounded feedback budgets, loopback/exact development access,
> browser headers, immutable CI Actions and dependency provenance. The final
> chart trailing-slash bypass now uses centralized routing and a live fallback barrier.
>
> Validation: prior full Iota evidence (427 automated tests, 49 browser checks,
> 14 probes) plus 48 affected tests after closure, zero remaining failures.
> Lint and focused source/security checks pass; unaffected builds/rules/dependency
> evidence reused. Confirmed repository findings: C0/H0/M0/L0. Production remains
> unverified; migration, cloud/provider, backup/rollback and device checklist gates
> must be completed separately. No production access or deployment occurred.

After explicit approval, prepare exactly one combined remediation commit from a
reviewed path manifest. Include intentional source/config/test changes, curated
Markdown reports and pinned scanner **input** rules/manifests. Keep original audit
history untouched. Exclude generated scan-result/evidence JSON by default, build
outputs, dependencies, raw logs, `/tmp` probes and credential files. Preserve the
unstaged evidence locally; include selected sanitized evidence only if separately
reviewed and approved. Never use blanket `git add .`.

Inspect the staged diff, path list and redacted secret checks before committing;
verify target changes since this review and update evidence if they affect code.
Only after approval may the commit be created and the branch/PR published to
`VISION`. Keep release checklist and the distinction between repository PASS and
unverified production explicit. No automatic merge or deployment.
