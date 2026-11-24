# Project PurvaPhalguni — security audit

Audit date: 2026-11-07. Branch: `audit/unfinished-features-runtime-errors`; reviewed HEAD: `9c79f962ca15f1563dff542af7027598d30f4e26`.

**Verdict: FAIL — confirmed security defects remain. Coverage: INCOMPLETE.** This is a source audit with isolated local probes, not production penetration testing or a security certification. No production endpoints, credentials, or databases were tested. No source fixes, commits, pushes, or deployments were performed. Only audit artifacts and the report-directory ignore entry were created. OWASP ZAP was skipped entirely.

## Findings overview

| ID | Severity | Finding | Confidence / scope |
|---|---|---|---|
| H-01 | High | Malformed cookie terminates the general Express API process | Reproduced with actual middleware in isolated child process; deployment-dependent exposure |
| M-01 | Medium | Direct Firestore access bypasses client suspension | Reproduced with repository rules in demo emulator |
| M-02 | Medium | Practitioner messaging and summary-review permissions are not enforced | Messaging helper and Firestore summary publication reproduced locally |
| M-03 | Medium | Development and preview servers permit arbitrary origins and hosts | Confirmed configuration; external exploit not attempted |
| L-01 | Low | CI actions use mutable tags | Confirmed configuration; no compromise observed |
| L-02 | Low | Main static-site configuration lacks browser security headers | Confirmed repository gap; live response headers unverified |
| L-03 | Low | Numerous lockfile entries lack package integrity digests | Confirmed metadata gap; no malicious package established |

No Critical vulnerability was established. Severity reflects reviewed impact and preconditions, rather than copying scanner severity. Suspected issues and false positives appear separately below.

## Scope and methods

Read the global `security-audit` skill and Firebase security-rules auditor checklist. Reviewed authentication/token handling, client and practitioner access, admin membership and mutations, Firestore rules, messaging, bookings, payments, profiles, legacy API paths, browser rendering, feedback HTML, CORS, headers, dependency metadata, CI configuration, and available Git history. Checked rule create/update symmetry, authoritative identity and roles, business restrictions, field/type/size restrictions, and document field versus caller identity checks.

History was not shallow: 503 commits reachable through available refs/reflogs were counted. Gitleaks scanned complete locally available Git history; this does not include deleted remote-only objects or unavailable private refs. No fetch was performed. Report values intentionally omit secret matches, password hashes, source snippets containing credentials, and raw scanner logs. Historical file references refer to the stated commit, not necessarily HEAD.

Only audit-authored isolated probes were executed in addition to scanners and read-only dependency audit. Existing application tests and builds were not run; this audit makes no new claim about their pass status. The probes use synthetic identities and demo data. No live Firebase project was selected or queried.

## Scanner execution and coverage

| Tool | Version | Executed result | Interpretation |
|---|---|---|---|
| Gitleaks | 8.30.1 | 10 candidates; native exit 10 | Two public Firebase client identifiers and eight historical demo password-hash fields; no confirmed live private credential leak |
| Semgrep CE | 1.184.0 | 29 candidates, 328 scanned files; native exit 1; 22 partial-parsing warnings | Partial coverage; wrapper reports ERROR. Seventeen mutable-action alerts grouped as L-01; twelve contextual false positives |
| Trivy | 0.71.2 | Filesystem vulnerability/secret/misconfiguration scan, exit 0, zero findings | No known findings in supported analyzed inputs; not proof all configuration is secure |
| npm audit | Registry audit | Lockfile-only, ignore-scripts, exit 0; zero advisories | Supplemental dependency advisory check, no packages installed or fixed |
| OWASP ZAP | Not executed | Skipped | No active or passive web scan |

Semgrep used `p/default`, `p/owasp-top-ten`, `p/typescript`, `p/react`, `p/nodejs`, `p/java`, and `p/python`, OSS mode and metrics disabled. The 22 warnings are `PartialParsing` warnings, not evidence that the application itself has invalid syntax. Affected files and spans are retained in `semgrep-diagnostics.json`; they include login, client/admin/practitioner portals, several modals, public pages, and `index.html`. Unparsed regions can hide defects. Native exit 1 also reflects findings; it must not be presented as a fully successful clean scan.

Trivy's supplemental coverage check explicitly included development dependencies, all severities and all packages, with vulnerability, secret and misconfiguration scanners. Its reported target was `package-lock.json`, npm language packages, 444 packages; no findings. Excluded generated/dependency/report directories include `.git`, `node_modules`, build outputs and `security-reports`. This does not establish coverage of every Firebase or deployment configuration format. The vulnerability database metadata reports update `2026-11-06T12:55:02.577403897Z`; full metadata is retained. npm reported 472 dependency entries in its metadata and zero advisories. Differences in package counts reflect tool accounting. Neither tool establishes absence of undisclosed vulnerabilities or malicious packages.

## High

### H-01 — malformed cookie can terminate the general Node API

**Affected:** `src/server/authMiddleware.ts:42`, `:62`, `:77`; route mount `src/server/api.ts:208`, `src/server/app.ts:85`. Example affected route: `/api/auth/me` on the general Node application.

**Evidence and root cause:** Cookie parsing calls `decodeURIComponent` on every cookie value. `extractToken` runs before the `authenticateToken` try/catch. A malformed percent encoding in an unrelated cookie throws a URIError inside async middleware. Installed Express 4.22.3 does not automatically forward rejected middleware promises. Under tested Node 24.21.0 defaults the unhandled rejection exits the process.

**Reproduction:** In a disposable child, mount the actual middleware on a loopback Express route and request it with synthetic `Cookie: audit=%`, without an Authorization header. `probes/cookie-crash.mjs` did this without contacting Firebase: `cookie-probe-results.json` records child exit 1, URIError observed, no Express error-handler interception, and no timeout. No real token or customer request was used.

**Impact and limits:** An unauthenticated requester can interrupt that Node process if the general API is reachable. A restart supervisor reduces outage duration but does not remove repeatability. The dedicated staging application uses a different route surface and proxy handling; this result does not establish that a deployed staging endpoint or Cloudflare static hosting is exploitable.

**Recommended fix:** Reject malformed cookies safely with 400/401; make all Express 4 async middleware promise-safe using a wrapper or explicit `next(error)`. Review other middleware call sites, including role guards. Add regression cases for malformed unrelated cookies, malformed auth cookies, absent tokens and valid tokens. A deliberate Express 5 migration is an alternative, with compatibility tests. Do not continue serving after arbitrary uncaught exceptions as the primary fix.

**Complexity:** Small–medium. References: [Express 5 promise-error change](https://expressjs.com/en/guide/migrating-5.html), [Node unhandled rejections](https://nodejs.org/docs/latest-v24.x/api/process.html#event-unhandledrejection).

## Medium

### M-01 — suspended clients retain protected Firestore SDK access

**Affected:** `firestore.rules:40`, `:241`, `:248`, `:262`, `:291`; client profile, booking and consent workflows using direct Firestore access. API comparison: `src/server/authMiddleware.ts:169`.

**Evidence and root cause:** `isSignedIn` checks authentication but does not enforce current client `activeStatus`. Self-profile and client-owned booking rules consequently accept a still-authenticated suspended client, despite API-side account-state enforcement. A UI login gate cannot protect SDK calls made outside the UI.

**Reproduction:** Seed a fictional client with `activeStatus: suspended` in the loopback demo emulator, create an authenticated rules-test context for that UID, and attempt own profile read, own booking read, own name update and consent update with valid timestamps. All four were allowed. Attempts to read another client's profile or change the caller's role to admin were denied. See `probes/firestore-rules.cjs` and `firestore-probe-results.json`.

**Impact and limits:** Suspension does not consistently stop protected own-account operations. This is not evidence of cross-client access. Actual production Auth disabling, token revocation, deployed rules and business requirements for continued privacy/consent access were not verified. Admin SDK revocation checks on API requests do not automatically add a revocation policy to direct Firestore access.

**Recommended fix:** Define a shared authoritative active-client predicate for protected reads and writes and mirror API policy in rules. Explicitly document narrowly permitted withdrawal/privacy operations if these should remain available. If immediate token revocation is required for SDK access, implement trusted revocation metadata and enforce it in rules. Test missing, suspended, disabled and active profiles and stale tokens.

**Complexity:** Medium. [Firebase session revocation and rules guidance](https://firebase.google.com/docs/auth/admin/manage-sessions).

### M-02 — practitioner permission switches do not control backend access

**Affected:** `src/components/admin/EditAffiliateModal.tsx:337`, `:387`; `src/types/practice.ts:9`, `:51`; `src/server/conversations.ts:13`; `src/server/messages.ts:43`; `src/server/messageIngestion.ts:27`; `firestore.rules:199`, `:226`, `:305`, `:309`.

**Evidence and root cause:** Admin-configurable `canDirectMessageClients` and `requireAdminSummaryReview` permissions exist and are persisted, but messaging authorization evaluates role, active status, assignment and consent without evaluating the messaging permission. Summary rules validate booking/assignment but permit publication without enforcing the required admin-review permission.

**Reproduction:** The audit probe supplied the actual conversation authorization helper with an active assigned practitioner whose messaging permission was false and an appropriately consenting client. Authorization succeeded. Separately, emulator rules allowed an assigned practitioner with `requireAdminSummaryReview: true` to create a valid shared summary linked to a booking; the assigned client could read that unreviewed summary. Direct browser writes to the messages collection were denied, so the messaging issue concerns the authorized backend helper/read policy, not unrestricted direct writes.

**Impact:** A practitioner can exercise privileges an administrator disabled, and publish information through a workflow represented as requiring review. Cross-assignment and arbitrary-user access were not demonstrated. Existing role and consent checks remain meaningful but do not implement these finer permissions.

**Recommended fix:** Enforce authoritative permission values on conversation reads and sends, including direct message read rules and contact queries. Introduce a trusted review/publication state: only an authorized admin can approve publication when review is required. Mirror constraints in Firestore rules; define fail-closed behavior for missing or malformed permissions and deliberately account for tier defaults. Test permission changes, reassignment, consent withdrawal and unpublished-summary confidentiality.

**Complexity:** Medium–large because UI, server policy, stored review state and rules must agree.

### M-03 — unrestricted development/preview origin and host configuration

**Affected:** `vite.config.ts:48`, `:50`, `:52`, `:60`, `:62`, `:63`; development integration in `server.ts`.

**Evidence:** Both Vite development and preview bind `0.0.0.0`, allow all CORS origins and disable host checking with `allowedHosts: true`. This configuration removes protections against hostile web origins and DNS rebinding when the server is reachable. Static production bundles do not inherit these server options.

**Reproduction/support:** Inspect those options; compare with Vite's documented warnings. No hostile-origin exploit, developer server, tunnel, or network listener was launched for this finding. Exposure requires use of this configuration on a reachable developer/preview host; live production exposure is unknown.

**Recommended fix:** Default to loopback, explicit origins and explicit owned hosts. Add narrowly scoped remote-development configuration when needed. Protect preview/tunnel access rather than exposing a permissive development server. Test allowed and rejected Host/Origin combinations.

**Complexity:** Small. [Vite server security options](https://vite.dev/config/server-options.html#server-cors).

## Low

### L-01 — mutable third-party CI action references

**Affected:** `.github/workflows/validate.yml:27`, `:29`, `:33`; `.github/workflows/verify-coordinated-admin.yml:17`, `:18`, `:22`, `:38`, `:43`, `:55`, `:58`, `:62`, `:69`, `:73`, `:97`, `:112`, `:113`, `:129`.

Seventeen Semgrep alerts identify action tags such as major-version tags instead of immutable commit SHAs. Moving a trusted tag could change executed CI code without a repository diff. Existing read-only content permissions reduce impact; no action compromise, token theft or unauthorized deployment was observed. Pin reviewed full commit SHAs and automate reviewed updates. Complexity: Small. [GitHub secure-use guidance](https://docs.github.com/en/actions/reference/security/secure-use).

### L-02 — static frontend lacks explicit browser hardening headers

**Affected:** `public/_headers:1`; comparison `src/server/app.ts:27` and `studio/public/_headers`.

The main public static header file declares caching and 404 robot behavior, but no CSP/frame restriction, nosniff or referrer policy. Node response headers and the separate studio header file do not automatically protect the main Cloudflare static frontend. No XSS exploit or live framing result was demonstrated; hosting-level headers could mitigate this gap and were not queried. Add a tested policy, initially report-only where appropriate for CSP, then enforce suitable `frame-ancestors`, `object-src`, `base-uri`, referrer and content-type protections while preserving Firebase/fonts and other required resources. Complexity: Small–medium.

### L-03 — lockfile lacks integrity metadata for 192 package entries

**Affected:** `package-lock.json:3546` (Express), `:5236` (React), `:5743` (TypeScript), and the complete inventory in `dependency-provenance.json`.

Of 472 non-linked lockfile entries, 192 lack `integrity`; many also omit `resolved`. Exact versions remain pinned, but the lock does not record a frozen package-byte digest for these entries. This is supply-chain hardening, not evidence of malicious dependencies or a known CVE. Regenerate and review the lockfile using the intended official registry/toolchain in a separately approved change; verify registry provenance and reproducible clean installs. No dependency installation or lockfile modification occurred here. Complexity: Small–medium.

## Suspected issues and unresolved production questions

These are not counted as confirmed vulnerabilities.

1. **Potential booking cost/notification abuse — Medium, needs abuse-policy verification.** `src/server/bookingRequests.ts:10`, `:30`, `:63` accepts authenticated intake with per-request idempotency; a new request identifier can create another booking/event/notification set. The general route has no visible durable per-UID pending/daily quota. Staging has a shared process/IP budget, which is different from per-account business limits. No flooding or cost experiment was performed. Confirm edge/App Check limits, then consider durable per-UID quotas and semantic duplicate suppression.
2. **Legacy memory-backed authorization and update paths — Medium, conditional.** `src/server/authMiddleware.ts:355`, legacy notes at `src/server/api.ts:819`, `:860`, summaries at `:932`, `:966` and summary upsert around `:1000` use `PracticeStore` target data rather than a single fresh persistent authorization source. A body-selected existing summary ID is not independently scoped to its prior owner before upsert. Current records and paths include prototype data; real-client persistent data exposure was not established. Quarantine unused legacy endpoints or migrate ownership, assignment, consent and update checks to trusted storage before production use.
3. **Identity lifecycle and cloud controls — Unverified.** Cloud MFA policy, API-key restrictions, App Check enforcement, deployed rules, Auth disable/revocation workflows, IAM/service-account scope, edge policies, backups and secret rotation cannot be certified from source. Ordinary stateless JWT logout semantics are not by themselves proof of a vulnerability; document whether logout is intended to revoke all sessions. No live tokens were tested.
4. **Feedback budget capacity — Low, suspected.** `src/server/feedback.ts:18` maintains an IP budget whose cleanup removes expired entries rather than imposing a hard cardinality cap. High-cardinality request patterns may increase memory within the window, while NAT users share limits. No memory-exhaustion test was performed. Confirm proxy IP trust and edge limits; consider bounded storage.
5. **Historical demo password reuse — Unknown.** Demo hash fields are not API credentials, but reuse outside the prototype was not verified. If any corresponding password ever served a real account, rotate it through an approved workflow. Do not infer safety merely from a fictional fixture label.

## Scanner triage and false positives

Every candidate is retained with its original scanner severity in the scanner JSON. `scanner-triage.json` supplies reviewed decisions without overwriting those originals.

**Gitleaks: 10 candidates, no confirmed live private credential leak.** Two detections in historical `firebase-applet-config.json:2` and `:4` are public Firebase client API identifiers used by the browser SDK. They are not Admin private keys. Their cloud restrictions and abuse resistance remain unverified. [Firebase explains the public client-key model](https://firebase.google.com/docs/projects/api-keys). Eight `generic-api-key` detections are `passwordHash` fields in historical `src/services/demoData.ts:65`, `:81`, `:105`, `:129`, `:155`, `:178`, `:201`, `:224`, commit `8262f44c7f9dd18b2f1aa5ada1ab89a07a19476d`. These are false positives as issued API keys; hash/password reuse remains an explicit uncertainty. No matches or hash values are reproduced.

**Semgrep: 17 hardening alerts grouped into L-01; 12 contextual false positives:**

| Location | Alert context | Reviewed reason |
|---|---|---|
| `deploy/staging/nginx.conf.example:22` | Forwarded host | `$host` is forwarded to a fixed local upstream; no attacker-selected upstream or sensitive host-derived URL sink was established |
| `index.html:8` | Missing integrity | Canonical metadata link, not executable third-party script |
| `scripts/testAuditPhase2Browser.ts:120` | Script-tag HTML construction | Synthetic isolated fixture using trusted operator/test inputs, not a public input-to-HTML path |
| `src/errors/errorHandler.ts:63` | Format string | Development JavaScript console logging, no native printf/eval sink |
| `src/services/store.ts:1035` | Format string | JavaScript logging with bounded event context, no executable formatting sink |
| `src/server/app.ts:58` | Reflected CORS | Reflection occurs only after exact allowlist membership; untrusted preflight origins rejected |
| `src/server/feedback.ts:51` | Raw HTML | Text values HTML-escaped; other values constrained/validated before template use |
| `vite.config.ts:24`, `:25`, `:27`, `:29`, `:31` | Path joins | Build/operator output directory and static route constants, not request-controlled path traversal |

False-positive decisions apply to the observed flows, not every future caller or deployment. In particular, the Vite path alerts are distinct from the real permissive server configuration in M-03.

## Manual coverage and controls observed

| Area | Evidence / controls observed | Remaining boundary |
|---|---|---|
| JWT/authentication | Admin SDK token verification with revocation checking; server-side UID/profile/membership evaluation | Malformed-cookie failure H-01; cloud session/MFA settings unverified |
| Admin authorization | Dedicated enabled membership, trusted transactional mutation checks; browser admin-membership writes denied | Production IAM and deployed membership provisioning unverified |
| Profile integrity | Self-creation restricted to client role; identity/assignment immutable on self-update; backend own-UID field allowlist and awaited persistence | Suspension policy inconsistent for direct SDK access, M-01 |
| Conversations | Active role, assignment, consent checks; durable message IDs/budget; direct browser writes denied | Granular permission omitted, M-02 |
| Summary publication | Booking and assignment validation | Required review not enforced, M-02 |
| Payments/bookings | Trusted ledger/reference uniqueness, amount/currency checks, slot-lock transactions and current consent; signature verification infrastructure for adapters | Actual live payment provider/configuration not exercised; intake quota concern remains |
| Input and API permissions | Field allowlists, body size limits, bounded queries, strict CORS origin allowlist and private/public projection separation | Legacy memory-backed API scope needs production-use decision |
| XSS/injection | React escaped rendering; feedback text escaping; no reviewed `dangerouslySetInnerHTML`, eval or dynamic-function sink established; Firestore rather than SQL query execution in reviewed flows | Not proof all input flows are safe; CSP absent in static configuration |
| Browser data | Public-asset cache allowlist; private admin/session store keys cleared at boundary | Device storage, installed service workers and live responses not inspected |
| Secrets/dependencies | No confirmed Admin private-key leak; advisory scans clean for covered lockfile | Historical reuse, cloud key restrictions and integrity gaps remain |

The emulator additionally denied unauthenticated profile reads, cross-client profile reads, client role escalation, client self-granted admin membership, direct message writes and browser-side admin delegation. These targeted negative results do not establish complete authorization correctness. Firebase Storage rules were not available in the audited configuration; Storage security is unassessed.

## Verification ledger

- Global audit script executed without a staging URL. Exit 2 reflected partial/error coverage; ZAP was not invoked.
- Gitleaks complete available-history scan: 10 candidates, no execution errors recorded.
- Semgrep CE: 29 findings, 22 partial-parsing warnings; supplemental diagnostics captured and raw output discarded after sanitized extraction.
- Trivy filesystem scan and supplemental development-dependency coverage scan: exit 0, zero findings. Coverage and database timestamps retained.
- npm registry advisory audit: `--package-lock-only --ignore-scripts`; exit 0, zero advisories, no install/fix.
- Cookie probe: isolated child exits 1 as expected for reproduced defect; parent records controlled outcome. This is a confirmed failure condition, not an application test pass.
- Conversation permission probe: actual helper authorized synthetic disabled-permission practitioner, confirming the policy defect.
- Firestore emulator: 12 observations completed, probe process exit 0. **Firebase CLI wrapper exited 2 after a shutdown timeout**; this infrastructure error is not reported as a successful full CLI run. Debug evidence points to the post-probe shutdown phase; no claim is made about its deeper cause. All writes used the loopback demo emulator, not live production Firebase.
- No source fixes, application test-suite runs, production builds, browser penetration tests, production header checks, load tests, credential validation, migrations or deployments performed.

## Recommended sequence — requires separate approval

1. Fix H-01 and add malformed-cookie/promise-propagation regression coverage.
2. Define and enforce suspended-account and practitioner-permission policies consistently across APIs and Firestore; add emulator negative tests before any rule deployment.
3. Restrict development hosts/origins, then verify supported development environments.
4. Address static headers, immutable CI pins and lockfile integrity in reviewed changes.
5. Resolve deployment unknowns and suspected abuse/legacy routes; repeat affected scans and parser coverage checks after changes.

No production configuration was changed. Any future rules deployment, IAM/Auth policy change or dependency regeneration requires an approved implementation and deployment workflow.

## Artifact index

`gitleaks.json`, `semgrep.json`, `trivy.json`, `zap.json` and `summary.json` preserve tool outcomes. `scanner-triage.json` records reviewed classifications; `historical-secret-triage.json` records redacted historical context. `semgrep-diagnostics.json`, `trivy-coverage.json`, `trivy-database-metadata.json`, `npm-audit.json` and `dependency-provenance.json` document coverage. `cookie-probe-results.json`, `conversation-probe-results.json`, `firestore-probe-results.json`, `probe-execution.json` and `probes/` document isolated reproduction. `firebase-rules-assessment.json` provides the rules checklist assessment. `local-secret-file-metadata.json` contains presence-only checks for selected conventional credential filenames; an empty result is not an exhaustive secret search.
