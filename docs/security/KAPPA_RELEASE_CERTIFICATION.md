# Kappa — final security release review

> **Re-certification:** KAPPA-M01 is now closed. Current repository security:
> **PASS**; production readiness: **NOT VERIFIED**. See
> [remediation and final evidence](KAPPA_M01_RECERTIFICATION.md).
> The initial FAIL assessment and reproduction below are preserved as history.

**Repository security: FAIL. Production readiness: BLOCKED.**

The branch is not yet safe to propose for integration. Independent review found
one remaining **Medium** authorization bypass, KAPPA-M01. No confirmed unresolved
Critical, High or Low finding was identified in the reviewed scope. Production
settings were not accessed and remain **NOT VERIFIED** in addition to the
repository blocker. Prior PASS labels do not override this finding.

Branch: `security/remediation`; audited baseline:
`9c79f962ca15f1563dff542af7027598d30f4e26`. Original audit/report branch preserved.
This phase changed review documents only; no application fix, staging, commit,
push, merge, deployment, infrastructure change or production request occurred.

## Confirmed release blocker: KAPPA-M01

**Medium — trailing slash reaches memory-backed chart authorization.**

- `src/server/authoritativeLegacy.ts:28` recognizes only the exact decoded
  `/charts/generate` path. At line 33 unmatched paths continue downstream.
- Express's existing `POST /charts/generate` handler also accepts a trailing
  slash and case variants (`src/server/api.ts:1365`). That handler calls
  `evaluateClientAccess`, which reads `PracticeStore` assignments/consent
  (`src/server/authMiddleware.ts:343`), then calculates against the legacy
  client record rather than the authoritative Firestore profile.
- An authenticated practitioner whose legacy in-memory assignment remains valid
  can therefore bypass persisted reassignment and consent withdrawal. This is
  a conditional legacy-identity/data exposure, not evidence of a production
  incident or access to arbitrary Firestore records.

Focused local reproduction used valid synthetic Firebase identity, live-mode
routing, an active persisted practitioner, a client assigned elsewhere with
`consentGiven:false` / `consentWithdrawn:true`, and the existing local chart engine:

| Request | Required | Observed |
| --- | ---: | ---: |
| `POST /api/charts/generate` | 403 | **403** |
| `POST /api/charts/generate/` | 403 | **200** |
| `POST /api/CHARTS/GENERATE/` | 403 | **200** |

**Two of three authorization expectations fail.** The probe process exited 0
because it successfully reproduced the difference; that is not a security PASS.
Only loopback demo Auth/Firestore emulators were used. No response body or
private/credential value was printed. An initial temporary `.ts` module-format
setup failure was corrected to `.mts` before this successful reproduction.

Required remediation, pending approval: match the same chart route variants as
Express (including the optional trailing slash), and add a defensive live-mode
barrier preventing any chart handler from reverting to memory authority. Add
focused tests for normal, trailing-slash, case/encoded variants, reassignment,
withdrawn consent, cross-client denial and legitimate authorized calculations.
Re-run affected Epsilon/chart tests and lint; re-certify before proposing a PR.
Do not change lifecycle or payment behavior to address this routing defect.

## Independent diff and control assessment

The review included tracked changes and all untracked implementation/configuration
files. Third-party rule snapshots were checked as pinned data, not executable
application code; license metadata remains intact. All 379 Iota-covered source
hashes, including its recorded final scanner-script overrides, still match.
No unrelated implementation changes or dependency upgrades were found.

| Control | Independent result |
| --- | --- |
| H-01 | Cookie decoding produces a controlled 400; authentication promise rejection forwards to Express error handling. JWT verification retains revocation checks and role/profile validation. |
| M-01 | Active-client predicates use persisted UID/role/status, self-registration cannot assign privilege/status, and restricted withdrawal permits only the exact prior true→false transition with request-time timestamps. No recursive rule dependency introduced. |
| M-02 | Backend/helper and SDK messaging use explicit persisted permissions. Missing/malformed flags fail closed. Practitioner summary edits invalidate approval; only trusted admin publication sets approval. Admin UI displays strict effective values. |
| M-03 | Specific loopback defaults, exact Host/Origin policy, preview parity and explicit bounded remote opt-in independently inspected. No wildcard host/CORS shortcut remains. |
| L-01 | All 17 Actions pinned; read-only token permissions, disabled persisted checkout credentials, existing triggers/release gates preserved. |
| L-02 | CSP follows selected Firebase auth/API origins; no script unsafe-inline/eval. Documented inline-style exception, framing, referrer, nosniff, API/error/offline policies and policy-sensitive SW cache revision inspected. |
| L-03 | Exactly 192 resolved URLs and 192 integrity fields repaired. All 472 application package paths, versions, dependency edges and other entry metadata unchanged. Browser tools retain existing exact CI versions in a separate four-entry lock. |
| Epsilon booking | UID from verified identity; server-only serialization/budget docs and booking/history reads share the creation transaction. Rolling three-creation limit, full equivalence replay and stable notification/event IDs inspected. Pending receipts never assert payment/appointment confirmation. |
| Epsilon legacy | Notes/profile/booking transactions check ownership, current role/status, assignment and consent, but chart path normalization has the confirmed gap above. Safe pending cancellation and 409 payment-sensitive transition behavior remain intentional. |
| Feedback | Bounded 10,000-entry map, no active-entry eviction, fixed socket-IP budget, escaped mail fields and bounded provider request. Process-local/NAT/proxy limitations remain documented. |

The 20 other changed markup files differ only by equivalent ampersand escaping;
the two admin permission components additionally contain the intentional strict
permission changes. Changed tests provision explicit permissions, preserve
payment/booking assertions and isolate independent quota scenarios. Serial file
execution retains concurrency inside security tests and adds bounded deadlines.

## Evidence reuse and focused verification

Iota's **427 automated tests, 49 browser checks and 14 original probe checks**
remain valid evidence for the cases actually exercised. No full-suite rerun was
needed; those tests omitted the new chart path variants and are not sufficient
for certification by themselves. Iota's lint and both frontend builds are reused.

Kappa ran only the focused three-route emulator probe, additional redacted
Gitleaks scans of previously excluded reports/rule packs, source/lock/diff checks,
and the offline supply-chain guard (**476 entries, 17 Actions, zero failures**).
`git diff --check` passes. The focused probe exposes the two denials that are
missing; no passing result is fabricated or test expectation weakened.

Final Iota scanner evidence retains 16 Semgrep and 23 Gitleaks candidates, all
justified exceptions; zero Semgrep parsing errors/required-source gaps, zero
Trivy findings, and zero npm vulnerabilities. The wrapper's original metadata
ERROR and bounded successful version recovery remain explicitly recorded.
Source hashes match, so these scans are reused, not represented as a new clean
end-to-end scanner invocation. Heuristic scanners did not detect KAPPA-M01.

Additional secret scans found three candidates, independently classified without
printing matched values: a generated SHA256 in Iota evidence (verified against
its source), an upstream private-key-header detector without key material, and
a Slack documentation placeholder in a rule exclusion. No confirmed credential
exposure was found. Historical Firebase browser identifiers/demo verifiers keep
Zeta's repository-only classification; external reuse/key restrictions remain
unverified. Scanner exclusions include generated/human reports, pinned rule
inputs, ignored dependencies/private files and binary assets. Firestore semantic
coverage comes from emulator tests, not a claimed Semgrep language parser.

## Mandatory release checklist — not executed

- [ ] **Close KAPPA-M01 and obtain a new repository PASS.** Hold any commit/PR
  proposal targeting `VISION` until that gate is met.
- [ ] Freeze a reviewed source revision and fresh dependency/advisory evidence.
  Keep website, Studio, Node API, rules and cache revisions coordinated. Verify
  selected production builds are release-mode and contain no emulator targets;
  default Studio output is deliberately local, not a production candidate.
- [ ] Inventory practitioner records with trusted tooling under separate approval.
  Apply the idempotent, transaction-based permission plan in
  `GAMMA_PERMISSION_MIGRATION.md`: preserve valid booleans; missing/malformed
  messaging→false, review→true; never infer privilege from tier. Review historical
  shared summaries individually; never bulk-stamp approval.
- [ ] Review legacy data before import. Do not promote demo IDs, in-memory
  assignments, consent, payment state or approval markers automatically. Validate
  historical intake timestamps/equivalence fields; malformed history fails closed.
  Keep booking aliases/budgets/events consistent and preserve withdrawal history.
- [ ] Publish and attest the reviewed Firestore rules/index revisions only with
  authorization. Budget/key collections remain server-only. New budget/history
  queries use ordinary single-field indexes; existing messages require the
  declared conversationId/timestamp index. Confirm no deployed index exemptions
  or missing builds invalidate these assumptions.
- [ ] Verify Firebase project/database, persisted account restrictions, Auth
  authorized domains and administrator memberships. SDK stale tokens rely on
  persisted status, not an invented immediate Auth-disablement guarantee. Confirm
  the intended practitioner-access policy for suspended clients; existing
  assigned/consented notes access does not treat suspension as consent withdrawal.
- [ ] Verify least-privilege runtime IAM, principal/key separation and recovery
  accounts. App Check is absent in repository code; decide/design rollout before
  enabling enforcement. Inspect any actual Storage bucket/rules before usage.
- [ ] Attest Cloudflare site/Studio/API origins, Worker allowlist/gates, fixed HTTPS
  upstream, origin isolation and credential-stripping behavior. TLS, DNS, WAF,
  cache transforms and protected release environments remain unverified. CORS is
  not backend authentication or a firewall.
- [ ] Test deployed headers on public, Studio, error and offline responses and
  actual OAuth/provider channels in an approved environment. GitHub Pages does
  not apply `_headers`; choose a header-capable host/proxy. Do not relax CSP with
  wildcard/script-eval exceptions. Validate HSTS and any injected platform scripts.
- [ ] Establish isolated backups/retention, RPO/RTO, restricted backup principals
  and a restore drill. Restore into isolation with provider sends disabled;
  reconcile current revocations/consent/payment/idempotency before reopening.
- [ ] Prepare rollback with immutable artifacts and owner sign-off. Use compatible
  forward fixes or close affected ingress if needed; never restore vulnerable
  rules/code or stale account rights. Preserve server budget/alias/payment/event
  records to prevent duplicate requests and notification/payment replay.
- [ ] Complete physical Android USB-reverse/LAN checks when a device is available;
  none was attached in Iota. Verify actual OAuth, payment and notification
  delivery separately; local fixtures are not provider attestations.

Remaining design risks: process-local IP limits reset on restart and share NAT/
proxy budgets; multiple accounts and long-lived booking history require edge/
capacity planning. These documented limits are not falsely counted as solved
by per-UID quotas. No new infrastructure or lifecycle change is authorized here.

## Git hygiene and integration hold

Index inspection found **zero staged paths**: no secret, build output, temporary
probe or generated scan report is staged. Existing sanitized machine evidence
under `docs/security/*EVIDENCE.json` remains unstaged; it is intentional review
evidence, not automatically approved commit content. Preserve it, and explicitly
review/exclude generated scanner outputs when an eventual commit manifest is
prepared. Pinned rule snapshots are intentional scanner inputs with provenance,
not scan results. Private raw scanner logs and probes remain outside the repo.

Because repository certification **fails**, no ready-to-execute commit/PR plan
is prepared. After authorized remediation and re-certification, prepare one
reviewed combined remediation commit and a PR from `security/remediation` to
`VISION`, with migration/rollback gates and operational limitations in its body.
Approval is still required before any commit, push, PR publication, merge or
deployment. Stop after Kappa and await remediation approval.
