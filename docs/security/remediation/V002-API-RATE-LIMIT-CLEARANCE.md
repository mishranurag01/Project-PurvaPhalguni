# V-002 — API request-budget clearance

**PASS — locally verified and ready for independent review; not deployed.**
Date: 2026-11-14. Branch: `security/vision-v002-api-rate-limits`.
Base: freshly fetched `origin/VISION`, `5cd6b9df195f5ed50e962005d102a75977e3b69d`.
Baseline: V-002 in the audit branch's
`docs/security/vision-20261113/SECURITY-FINDINGS.md`, audit commit
`fe10f54d745082b5cd615d947a77b7677109a55b`.

## Cause and change

`createApp` mounted request budgets only on selected routers. Shared authentication,
booking intake and migrated routes could repeatedly verify tokens/read profiles/open
transactions without request-budget enforcement. The transactional booking creation
quota did not limit rejected requests or replays.

Reuse the established 60-second, bounded-memory budgets, with unchanged defaults:
**600/IP**, **240 UID reads**, **120 UID writes**, **600 public requests**.

- Apply the IP guard to API dispatch before body parsing and Firebase work. Cheap
  CORS/preflight handling remains first so allowed browser origins receive 429s.
  Key by socket peer, explicitly disable proxy trust, and ignore forwarding headers.
- Apply shared UID read/write budgets immediately after fresh token verification
  in common authentication and unpaid intake, before profile reads/route transactions.
  GET/HEAD share reads; other methods share writes. Different users are independent
  within the shared IP ceiling. Never derive budget identity from body/query/headers.
- Deduplicate identical charges within one response using private Symbol state;
  nested router guards/repeated authentication cannot charge one request twice.
  This does not cache authorization or skip token revocation checks.
- Preserve Studio/public/feedback budgets and the staging application's policy;
  the new authenticated-budget opt-in belongs only to `createApp`.
- Client/admin booking lists now return at most 100 records plus `nextCursor`;
  `?cursor=<last-document-id>` continues the document-ID ordering. Query fetches are
  capped at 101, ownership filters remain, and malformed cursors fail with 400.
  Detail reads and mutations retain their existing behavior. Real emulator tests
  retrieve all 105 synthetic records without duplication for clients and admins.

Every request-budget rejection uses the existing consistent HTTP **429**, positive
`Retry-After`, `Cache-Control: no-store` and error body. IP rejection avoids all Auth
and database work. UID rejection still requires fresh token verification to establish
trusted identity, but avoids subsequent profile reads and route transactions.

## Exact verification

Only loopback HTTP, synthetic provider fixtures and isolated demo emulators were
used. No hosted stress tests or production credentials/customer records were used.
Focused fixtures mock Auth, collection/document reads and transactions. Emulator
project: `demo-purvaphalguni`; Firestore `127.0.0.1:18081`, Auth `127.0.0.1:19098`,
hub `14401`, logging `14501`, websocket `19151`; disposable home/config, no imports.

| Check | Result |
| --- | --- |
| Before-fix reproduction (16 tests) | 2 passed, 14 expected failures; exit 1 |
| Focused budget/auth resilience after fix | 30 passed, 0 failed/skipped; exit 0 |
| Relevant emulator/security suites | 134 passed, 0 failed/skipped; exit 0 |
| Final budget/auth/header regressions | 33 passed, 0 failed/skipped; exit 0 |
| Final `npm run lint` | passed; exit 0 |
| `CF_PAGES=1 npm run build:admin` | public and Studio builds passed; exit 0 |
| Final diff whitespace/scope review | passed |

Reproduction used limits of one/two and counters for verification, profile reads and
transactions. Coverage includes anonymous/invalid-token exhaustion, concurrency,
forwarded-IP rotation, verified-UID isolation, forged UID hints, token rotation,
read/write and HEAD behavior, migrated aliases, booking replay exhaustion, Firebase
work avoided after rejection, bounded pages, existing Studio/public/staging controls,
and browser CORS on pre-parser rejection.

Focused command (no emulator required):

```sh
node --import tsx --test --test-concurrency=1 --test-timeout=120000 src/tests/apiRequestBudgets.test.ts src/tests/apiRateLimit.test.ts src/tests/apiResilience.test.ts src/tests/productionHeaders.test.ts
```

The 134-test emulator run covered `unifiedAdminSecurity`, `legacyRouteSecurity`,
`summaryAuthorization`, `bookingValidation`, `studioApi`, `staging`, `clientProfile`,
`messagesApi`, `feedbackBudget`, `serverAuth`, `epsilonSecurity` and
`productionHeaders`. It verifies persisted authorization, payment/booking integrity
and existing workflows. Emulators shut down successfully. No full-suite/browser or
scanner reruns were performed. New regressions are included in `test:security`.

Earlier fixture corrections included one TypeScript cast error; final checking is
green. The initial build attempt failed with sandbox `spawnSync git EPERM`; the
host rerun succeeded. Vite emitted bundle-size warnings; these were not changed.

## Review, limits and preservation

Reviewed guard ordering, all affected authentication paths, double-charge handling,
UID trust, headers, booking privacy/continuation and the final nine-file scope.
No role/status/consent/assignment rules, booking creation quota, duplicate detection,
payment behavior, production routing, secrets or unrelated files were changed.

Limits remain per-process fixed windows with the existing 5,000-bucket cap; restarts
reset them and replicas multiply capacity. Shared edge limits require deployment
owner review. Behind a proxy, users share the socket-peer IP ceiling; forwarding
headers must not be trusted without a separately verified ingress design.

Intake's full historical quota/duplicate query is intentionally retained: silently
truncating it could permit duplicates or bypass the rolling quota. Practitioner
histories, notes and summary lists also retain their current contracts/consent
filtering. They now have bounded request frequency, but some per-request query cost
remains unbounded. Further pagination needs privacy-aware continuation and consumer
review; it is outside this minimal fix. Client/admin booking consumers must follow
`nextCursor` for histories over 100 records. No cursor from consent-filtered
practitioner records is exposed. Deployment effectiveness remains unverified.

V-001 commit `141c067f3d2ea25af5b4ce94b2d06c436e7e7721` and its worktree are
preserved; this independently based branch does not incorporate that separate fix.
The uncommitted G-001 report/worktree and original checkout remain untouched.
Only the six implementation/package files, two regression-test files and this report
are included. Raw logs, emulator configuration and build artifacts are excluded.
No push, merge, deployment or infrastructure change was performed.
