# Firebase Security Audit and Hardening

**Branch:** `audit/firebase-security`
**Scope:** Firestore Security Rules and the application's related access paths
**Production deployment/data access:** None. All emulator validation used the `demo-purvaphalguni` project.

## Original findings and disposition

| # | Original severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | An affiliate could create practitioner notes for any client. | Fixed. Notes require the caller to be an affiliate assigned to the client, or an authenticated admin. Reads and updates also respect assignment. |
| 2 | Major | Any authenticated user could create a reading summary for any client. | Fixed. Creation requires an admin or an assigned affiliate, a matching client profile, and a booking whose client and affiliate relationships match. Client-authored summaries are denied. |
| 3 | Moderate | A client could set `assignedAffiliateId` during profile creation. | Fixed. Client self-registration cannot include it; self-service updates cannot add or change it. Admin profile updates may set assignment. |
| 4 | Moderate | An existing admin could create, change, or delete admin verification records through the client SDK. | Fixed. Client SDK writes to `/admins` are denied for everyone. Bootstrap and delegation are documented as trusted Console or protected Admin SDK operations. Existing admin records remain readable and continue to authorize their UIDs. |
| 5 | Minor | Summary, note, message, and public catalog fields lacked consistent type, length, timestamp, array, or nested-shape validation. | Fixed. Added bounded field validation, ISO-8601 or Firestore timestamp checks, contemplation count/item bounds, and nested pricing validation. |
| 6 | Minor | Embedded IDs could differ from document IDs; some identity, booking, client, author, and creation fields could be changed. | Fixed. Embedded IDs must match paths; summary and note authors, clients, booking links, and creation timestamps are immutable for updates. Message sender identity and timestamp cannot be changed by participants. |

## Files changed

- `firestore.rules` — assignment and booking checks, role boundaries, admin write denial, field validation, immutable field rules, and catalog schema checks.
- `src/tests/firestoreRules.test.ts` — emulator regression tests for the original vulnerabilities, valid workflows, malformed inputs, immutable fields, and constrained list queries.
- `src/tests/unifiedLogin.test.ts` — uses the Firestore emulator host supplied by Firebase CLI, so the integration suite also works with alternate isolated test ports.
- `FIREBASE_AUTH_SETUP.md` — clarified trusted admin provisioning and delegation.
- `docs/FIREBASE_SECURITY_AUDIT.md` — this report.

## Rule changes

### Practitioner notes and summaries

Affiliate note creation, reading, updating, and deletion now require the caller's `/users/{uid}` profile to have role `affiliate` and the target client's profile to name that affiliate in `assignedAffiliateId`. Admins retain access. Affiliate summary creation also verifies the booking exists, belongs to the specified client, and names the caller as affiliate. Admin summary creation still requires a real client profile and a booking linked to that client. Summary updates preserve the path ID, author, client, booking, and creation timestamp; affiliate deletion also requires current assignment and a valid booking relationship.

Clients cannot create summaries. Summary and note IDs must equal their Firestore document paths. Notes and summaries require valid creation/update timestamps on creation; creation time cannot change afterward. Practitioner note reads and updates also stop working for an affiliate after the client's assignment changes.

### Profile assignment and administration

Client self-registration is limited to a client profile without `assignedAffiliateId`, and the profile creation timestamp must equal Firestore's request time. Self-service profile updates retain the existing affiliate assignment and continue to limit changed fields. An admin may assign an existing affiliate through an authorized profile update; assignments to missing/non-affiliate UIDs are rejected.

The rules now deny client SDK create, update, and delete operations on `/admins/{uid}` for all callers, including existing admins. A project owner must create the first `/admins/{UID}` record through Firebase Console, or use an independently protected server-side Admin SDK provisioning process. Additional admins must be delegated through the same trusted process after verifying the exact Firebase Auth UID. Existing `/admins` documents are preserved by this change.

### Field and nested validation

Summary and note text fields have type and size limits. Summary contemplation arrays are limited to 20 strings of at most 300 characters each. Message text, names, timestamp, sender role, and participant IDs are validated; a sender must match the authenticated UID and the role in their trusted profile (or be an authorized admin). Embedded message IDs must match the path. The message schema now accepts the `senderRole` field used by the application's `DirectMessage` model.

The public VISION catalog remains admin-write/public-read and still accepts the app's six-entry service list. Each service's known fields and nested pricing values are checked, including numeric price values, booleans, the optional active tier, and bounded button labels. Firestore Rules have an expression-evaluation limit, so the nested pricing validator checks required nested values and exact expected key counts instead of repeatedly running a large nested key allowlist expression. The catalog remains admin-write only.

Timestamp validation accepts Firestore timestamps and ISO-8601 strings compatible with the app. String validation checks format and sensible date/time component ranges; Firestore Rules do not provide full calendar-date parsing (for example, they cannot reliably reject every impossible month/day combination).

## Regression tests

The Firestore rules tests now cover:

- Client self-registration and profile update attempts to supply an affiliate assignment, plus legitimate admin assignment.
- Assigned and unassigned affiliate note and summary operations, and admin note/summary operations.
- Summary booking/client consistency, summary privacy, and constrained list queries.
- Admin SDK-client boundary: an admin cannot delegate, update, or delete `/admins` documents through the client SDK.
- Malformed and oversized summary, note, message, and nested catalog values.
- Mismatched IDs, invalid timestamps, immutable creation and relationship fields, and legitimate message/catalog writes.
- Client, affiliate, admin, and unauthenticated access scenarios, including relevant list queries.

Against the original rules, the expanded baseline suite reported **48 passing and 7 failing assertions**. Failures included the confirmed unauthorized assignment, unassigned note, and admin delegation cases, plus validation cases that the original rules accepted. The baseline also exposed two compatibility expectations the original rules rejected: an assigned affiliate and an admin could not create a correctly linked summary. The hardened rules support both valid cases.

## Application compatibility and backend boundary

The browser Firebase SDK currently reads/writes user profiles, public contact settings, and the VISION catalog. The catalog shape matches `saveVisionCatalogService`; client profile creation continues to accept the registration payload using `serverTimestamp()`. Booking, notes, summaries, and message services are currently backed by `PracticeStore`/in-memory flows rather than direct Firestore collection calls. The new rules therefore secure these Firestore paths if/when used, while leaving current server/API workflows unchanged.

Firebase Admin SDK bypasses Firestore Rules. In this repository, the server uses Admin SDK to verify Firebase ID tokens and load `/users` and `/admins` profiles. Notes, summaries, bookings, and other API data are presently served from `PracticeStore`, so their authorization depends on server middleware, not these rules. `authenticateToken` checks the verified role, and `evaluateClientAccess` checks affiliate assignment; note and summary routes call these guards. Legacy password login and registration return 410 in production, but the development-only in-memory session path remains available outside production. Production deployments must keep `NODE_ENV=production`, protect Admin SDK credentials, and independently review any future server-side Firestore writes because rules do not constrain them.

## Validation results

| Check | Result |
|---|---|
| `npm run lint` | Passed (`tsc --noEmit`). |
| `npm run build` | Passed. Vite emitted its existing large-chunk advisory; no build failure. |
| `npm run test:all` | Wrapper could not complete because `npx` attempted to download `firebase-tools` and registry DNS was unavailable. No production connection was made. |
| Equivalent installed-CLI workflow on local `demo-purvaphalguni` emulators | The default `npm test` suite passed 96 tests against Auth/Firestore emulators. The final Firestore rules rerun passed 65 tests after the final rule/test refinements. |
| `npx --no-install tsx --test src/tests/razorpayIntegration.test.ts` | 3 passed, 0 failed. |
| `npx --no-install tsx --test src/tests/jhoraNormalizer.test.ts` | 15 passed, 0 failed. |

Across the completed test suites, **179 tests passed and 0 failed**. `npm run test:all` itself could not resolve its `npx` package download; the equivalent workload was run directly with the installed Firebase CLI and the local demo emulators.

The default Firestore port 8080 became unavailable after overlapping emulator startup attempts. Validation used a temporary config under `/tmp` to bind only local demo emulators to alternate ports; test setup reads the CLI-provided emulator port. The emulator still used `demo-purvaphalguni`. No production Firebase project, credentials, or data were used.

## Manual configuration and remaining risks

- A project owner must publish the updated `firestore.rules` in Firebase Console for the rules to take effect in Firebase. This audit did not publish or deploy them.
- Bootstrap any new administrator by creating the Auth account, verifying its UID, then creating `admins/{UID}` through Firebase Console or a protected Admin SDK operation. The client SDK cannot create or revoke admin records. Admin revocation likewise requires a trusted Console/Admin SDK action.
- Existing records with embedded IDs that do not match their Firestore paths, invalid timestamps, or missing required creation timestamps may no longer be writable through client SDK rules. Review/migrate such records with a trusted process before enabling any future direct Firestore note/summary writes.
- Affiliate list queries for notes must constrain both `authorId` and a particular `clientId`, allowing rules to verify that client's current assignment. A broad “all notes by this affiliate” query is denied because Firestore Rules do not filter query results.
- Admin SDK server writes bypass these rules. Any future Firestore-backed API must retain explicit authentication, role, assignment, booking, validation, and audit checks in the server.
- No production deployment was performed.
