# V-001 Firestore authorization clearance

**Verdict: PASS — locally verified; ready for independent review.**

Date: 2026-11-14. Branch: `security/vision-v001-firestore-authorization`.
Base: freshly fetched `origin/VISION`, `5cd6b9df195f5ed50e962005d102a75977e3b69d`.
Investigation baseline: V-001 in `docs/security/vision-20261113/SECURITY-FINDINGS.md`
on `audit/vision-security-20261113` at `fe10f54d745082b5cd615d947a77b7677109a55b`.

## Cause and smallest fix

`hasClientAssignment` verified assignment, consent, client role and practitioner
status, but omitted the target client's status. Its consumers allowed SDK booking
reads and practitioner-owned note/summary reads and writes despite backend denial.

Add one target-status predicate to that helper. Match `isActiveStatus` in
`src/shared/accountStatus.ts` and `authorizeClient` in
`src/server/authoritativeLegacy.ts`: explicit `active` or absent legacy status
permits access; pending, suspended, deactivated and malformed statuses deny it.
Existing assignment, consent, ownership, schema validation, publication review,
practitioner restrictions and active-admin exceptions remain in place. Booking
writes remain server-only. Restricted-client consent withdrawal remains independent
of this helper and is covered by the existing rules suite.

## Reproduction and verification

Only synthetic fixtures in isolated `demo-purvaphalguni` emulators were used:
Firestore `127.0.0.1:18080`, Auth `127.0.0.1:19099`, hub `14400`, logging `14500`.
A disposable home/config directory and unset credential variables isolated the
runs from local credentials. Initial sandbox startup/runner attempts failed before
a usable reproduction; localhost verification succeeded outside the sandbox.

| Check | Exact result |
| --- | --- |
| Unmodified rules, V001 tests | 24 passed, 6 failed as expected; exit 1 |
| Fixed rules, V001 tests | 30 passed, 0 failed/skipped; exit 0 |
| Focused backend authorization | 17 passed, 0 failed/skipped; exit 0 |
| Broader relevant tests | 216 passed, 0 failed/skipped; exit 0 |
| `npm run lint` (`tsc --noEmit`) | exit 0 |
| `git diff --check` | exit 0 |

Before the fix, pending/suspended/deactivated/null/invalid targets allowed booking
get/list and note/summary get/list/create/update/delete for assigned practitioners
with consent; the sixth failure demonstrated retained access after a live status
change. Unassigned and withdrawn-consent controls denied access. After the fix,
all matrix expectations pass, including legacy missing-status access, reactivation,
author isolation, anonymous denial and active/restricted admin cases. Backend
regression checks independently confirm 200/403 status parity across bookings,
notes and summaries.

With the emulator environment above exported (`GCLOUD_PROJECT` and
`FIREBASE_PROJECT_ID` both `demo-purvaphalguni`), run in order:

```sh
node --import tsx --test --test-concurrency=1 --test-timeout=120000 --test-name-pattern=V001 src/tests/firestoreRules.test.ts
node --import tsx --test --test-concurrency=1 --test-timeout=120000 src/tests/practitionerPermissions.test.ts src/tests/summaryAuthorization.test.ts src/tests/legacyRouteSecurity.test.ts
node --import tsx --test --test-concurrency=1 --test-timeout=120000 src/tests/firestoreRules.test.ts src/tests/auth.test.ts src/tests/serverAuth.test.ts src/tests/clientProfile.test.ts src/tests/messagesApi.test.ts
npm run lint
```

## Review and limits

Reviewed all helper consumers: booking access, notes, summaries and messages;
messages already independently require active participants. The added conjunction
only narrows practitioner access. Existing positive and negative rules tests pass,
including consent withdrawal, summary review and immutable ownership checks.
Some rejected summary requests log the emulator's expression-budget denial;
positive access fixtures pass. This is representative regression coverage, not
proof for every possible document shape or query.

Only `firestore.rules`, the two affected test files and this report are included.
No production data/credentials, `.aws`, `.wrangler`, raw audit evidence or unrelated
changes were accessed or included. Existing work was preserved in its checkout.
No audit scans or full application/UI suite reruns were performed. No push, merge
or deployment is authorized by this clearance; deployed behavior is unverified.
