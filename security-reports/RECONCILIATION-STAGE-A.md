# Git reconciliation — Stage A (read-only comparison, 2026-11-24)

Authorized scope: add origin, fetch VISION, verify hash, verify snapshot, create detached
worktree, compare the nine differing files, produce this report. No commits, pushes,
merges, branch switches or dependency changes were performed.

## Verification

| Item | Value |
| --- | --- |
| Remote added | `origin https://github.com/mishranurag01/Project-PurvaPhalguni.git` (fetch + push) |
| Fetch | `git fetch origin VISION:refs/remotes/origin/VISION` — exit 0 |
| Remote VISION head | `72c22ea6c3a3976eff4bc2172d7834236cbfc704` — matches the hash confirmed earlier via the GitHub API |
| Head commit | `docs: add project status handover` — mishranurag01, 2026-11-23 22:48:36 +0530 |
| Snapshot | `/tmp/purva-workspace-snapshot-20261123.tar.gz`, 18,250,456 bytes |
| Snapshot SHA-256 | `763cd5109480d06f24375c2d343f56aa4def809972f560e9c90aa86cb26d6ae2` — unchanged |
| Worktree | `/tmp/vision-worktree`, detached HEAD at `72c22ea` (created with `git worktree add --detach`; original workspace still on `master` at `510478a`) |

## Tree comparison (recomputed from fetched objects, not from the earlier API snapshot)

- Remote blobs: 716 — identical: 707 — differing: 9 — remote-only: 0.
- Local-only outside ignored/scratch dirs: `security-reports/AUDIT-REPORT-2026-11-07.md`
  (plus `.mlai/learned/*` memory files, not part of the tracked comparison).
- Every remote path exists locally; nothing would be lost by adopting local content.

## Per-file reconciliation

### 1. `.github/workflows/verify-coordinated-admin.yml` — RETAIN LOCAL
- Remote: audit step carries `continue-on-error: true`; push trigger covers `feature/**` only; no pepperpotts install step.
- Local: adds `VISION` to push branches, adds `npm ci --prefix packages/pepperpotts`, removes `continue-on-error`.
- Evidence: local changes are the approved CI-blocking fix from this session (workflow check passed 2026-11-23 19:26 UTC run).
- Risk of remote: audit failures silently ignored, CI never runs on VISION pushes, pepperpotts deps absent in CI.

### 2. `README.md` — RETAIN LOCAL
- Remote: setup lists `npm ci` only.
- Local: adds `npm ci --prefix packages/pepperpotts` (the package the workflow also installs).
- Risk of remote: documented setup misses a required install step.

### 3. `PROJECT_STATUS.md` — RETAIN LOCAL
- Remote: handover written before the workspace audit; describes branch VISION and upstream commit `37c405d3c1` as the working state.
- Local: corrected handover — workspace is `master` at `510478a` with no remote, fresh 2026-11-23 test results (424 app + 53 security + 121 rules), honest limitation notes.
- Risk of remote: reintroduces an inaccurate handover that contradicts the audited reality.

### 4. `docs/P5-PEPPERPOTTS-INTEGRATION-MAP.md` — RETAIN LOCAL
- Remote: historical integration inventory only.
- Local: adds a "Current implementation" section (implemented receipt naming, mounted routes) and explicitly marks the old inventory as historical.
- Risk of remote: readers cannot tell what is implemented versus planned.

### 5. `docs/pepperpotts/pepperpotts-readme.md` — RETAIN LOCAL (one name fix pending)
- Remote: describes receipt issuance as not wired/not activated, `PEPPERPOTTS_*` naming only.
- Local: documents the implemented state — mounted routes, `RECEIPT_*` naming with legacy aliases, mounted rate limiter, current test commands. Verified against code: `src/server/receiptServices.ts`, `receiptSigningService.ts`, `receiptRateLimit.ts` and `docs/RECEIPT_SIGNING_MIGRATION.md` all exist.
- Defect found in local copy: cites `RECEIPT_ISSUANCE_ENABLED`; the canonical variable is `RECEIPT_SIGNING_ENABLED` (legacy alias `PEPPERPOTTS_ISSUANCE_ENABLED`) per `src/server/receiptEnvironment.ts`. Fix in Stage B, not now.
- Risk of remote: documents an unmounted API that is in fact mounted.

### 6. `docs/pepperpotts/pepperpotts-verification.md` — RETAIN LOCAL
- Remote: "endpoint not currently exposed; must be reviewed before activation".
- Local: describes the implemented verification endpoint (no owner identity exposed, returns status/amount/service type/issue date/document hash; invalid, revoked or unknown tokens fail closed) and the one-page A4 receipt limit.
- Risk of remote: understates the shipped surface.

### 7. `scripts/testPublicWebsiteBrowser.ts` — RETAIN LOCAL
- Remote: resolves `playwright` and `axe-core` from the main repository `node_modules` (not installed there, by policy).
- Local: resolves both from `tools/browser/package.json` — the approved zero-footprint toolchain (exit 0 on 11/11 checks).
- Risk of remote: browser suite cannot run in this workspace at all.

### 8. `security-reports/AUDIT-REPORT.md` — RETAIN LOCAL (regenerated)
- Remote: byte-identical to the locally preserved historical report `security-reports/AUDIT-REPORT-2026-11-07.md` (both SHA-256 start `490d9412fdd25519`).
- Local: regenerated against current code — verdict, fresh scanner results (2026-11-23), per-finding resolution status, H-01 re-verification, git-reconciliation section.
- Risk of remote: none — the remote version is already preserved verbatim under its dated name. Zero historical loss.

### 9. `src/index.css` — RETAIN LOCAL
- Remote: no `adminFoundation.css` import.
- Local: adds `@import "./shared/adminFoundation.css";`; the file exists locally (2,328 bytes) and the coordinated release verification depends on it.
- Risk of remote: shared admin foundation styles dropped from the public entry.

## Stage B considerations (not executed)

- All nine files: adopt the local version; the remote contribution is fully represented by the historical report already on disk.
- `.gitignore:183` ignores `/security-reports/`, yet VISION tracks `security-reports/AUDIT-REPORT.md`; committing the regenerated report will need `git add -f` or a gitignore exception.
- `.mlai/learned/*` is not gitignored and is local-only; decide deliberately whether it belongs in the commit.
- Suggested commit shape: one commit for the nine reconciled files + regenerated report, separate commit(s) for the remaining untracked project files, so review stays understandable.

## fast-xml-parser LOW advisory (GHSA-474x-hrwr-fgx4 / CVE-2026-126066) — investigated, no changes

- Installed: 5.11.2, chain `firebase-admin@13.10.0 → @google-cloud/storage@7.22.0 → fast-xml-parser@5.11.2`. Present in `npm audit --omit=dev`.
- Advisory: quadratic CPU rescan of unterminated stop-node bodies (`readStopNodeData` → `readTagExp` per `<`), CWE-407, availability-only, CVSS 3.1 3.7 LOW, requires the **non-default `stopNodes` option**. Patched in 5.12.0 (latest 5.12.1); `@google-cloud/storage@7.22.0` declares `^5.3.4`, so 5.12.0 already satisfies the range — a lockfile-only update suffices when permitted.
- Reachability in this application: not exploitable, four independent reasons:
  1. No app code imports `@google-cloud/storage` or `firebase-admin/storage` (imports are firestore/app/auth/messaging only).
  2. No `TransferManager` usage anywhere in `src/`, `functions/`, `scripts/`.
  3. Inside the library, `fast-xml-parser` is required only by `transfer-manager.js`, and it constructs `new XMLParser()` with no options — `stopNodes` is never enabled.
  4. The XML it would parse comes from Google's Storage XML API responses (trusted origin), not attacker-supplied input.
- Remediation when authorized: `npm audit fix` (non-forced, stays in the `^5.3.4` range) or `npm update fast-xml-parser`; both touch only `package-lock.json`.

## Artifacts created this stage

- `security-reports/RECONCILIATION-STAGE-A.md` (this file; gitignored evidence directory).
- Scratch only, outside the repository: `/tmp/vision-worktree/` (git worktree), `/tmp/stageA-diffs/*.diff` (nine unified diffs), `/tmp/purva-recon2.py`, `/tmp/purva-cred-helper.sh` (deleted after use).
- Repository files modified: none. `package-lock.json`: untouched. Branches: unchanged. Nothing committed or pushed.
