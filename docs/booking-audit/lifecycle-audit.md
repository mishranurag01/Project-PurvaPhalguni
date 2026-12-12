# Manual-UPI booking lifecycle audit — 2026-11-16

Scope: `fix/booking-ui-ux`, starting at `83ca953`, fetched and fast-forward checked before editing. No merge, rebase, push or deployment to any other branch. Existing untracked `.codex-attachments/` and `.wrangler/` are excluded.

## Lifecycle and integrity

- Anonymous booking inputs remain in memory. No extra local copy of names, contact/birth information, intentions, passwords, tokens or payment credentials is written by this draft implementation. Sign in to obtain server persistence. Existing Firebase SDK authentication persistence is unchanged.
- `PUT /api/bookings/draft` authenticates a fresh Firebase identity, checks active client profile and consent, validates bounded allowlisted fields, and reserves the public reference transactionally. The UID document key binds the owner. The reference reservation contains only reference/time metadata, no customer fields or identity. All direct SDK access is denied by existing default-deny rules.
- The initial server registration fixes `createdAt`, ISO `expiresAt`, and Firestore Timestamp `expireAt` at exactly +600,000 ms (10 minutes). Every save and the booking conversion apply the earlier of the stored deadline and `createdAt` + 10 minutes, so a longer legacy deadline cannot survive conversion. Updating or reopening cannot renew it. GET removes an expired draft transactionally; the TTL policy removes abandoned documents asynchronously even if the customer never returns.
- Reference reservations remain as minimal tombstones after draft deletion. They prevent an old browser request from reviving an expired reference after TTL deletes the UID document. No birth details, intentions or account identifiers are retained in those tombstones. Existing pre-reservation drafts are reserved on authenticated access or save; historical references already deleted before this rollout cannot be reconstructed.
- A one-second debounce, serialized save queue, unchanged-field suppression and monotonic revision checks prevent excessive writes and stale overwrites. A second tab receives a conflict instead of overwriting the winner. Save failures block conversion and explain reload/recovery. Draft fields remain disabled during restoration. Visibility changes flush pending work; browser unload warns about unsaved edits. A process crash can still lose changes inside the debounce/network window.
- The explicit **Save Booking & Continue to Payment** action waits for the draft save, then atomically creates one booking, binds the public reference and deletes the matching draft. Reference conversion is a second idempotency guard in addition to request keys, equivalent-request/slot checks and existing request budgets. Concurrent conversions with different keys return the same booking. Autosave cannot recreate a converted draft. There is no unconditional draft DELETE route that can delete a newer draft.
- New bookings store `paymentInitiatedAt` and `paymentExpiresAt` (+30 elapsed days) at this explicit action, including when merchant configuration is temporarily unavailable. The subsequent payment-instructions action uses the same booking. Refresh and repeat initialization do not change the deadline. Legacy bookings retain an existing persisted attempt deadline; legacy bookings with no deadline use the fixed creation time +30 days. Previously issued shorter deadlines are not silently extended.
- A pending UTR remains pending after expiry and cannot be overwritten by another customer claim. An existing payment attempt permits late evidence submission; that never authorizes a new payment. Operation replays remain idempotent. Cross-account access, reference reuse, amount/status overrides, independent bank-evidence checks and administrator reconciliation controls remain enforced.
- No TTL is placed on bookings, payment attempts, claims, receipt snapshots, bank records, disputes or audit records. The 30-day deadline disables new payment instructions; it is not a deletion authorization. Preserve unresolved claims/disputes and verified transactions until the owner adopts a legally reviewed records schedule and legal-hold procedure. This audit does not invent a statutory retention term. Automatic deletion of these records remains intentionally unavailable pending that policy.

## “Temporarily unavailable” investigation

The shared edge/Node staging ingress allowlist also omitted the new draft endpoint entirely; exact authenticated GET/PUT forwarding is now allowed, with other methods and path variants denied. The draft and intake clients now honor the configured API base URL. The payment component showed that fallback when its payment-status request failed and it had no independent reference. New intake now returns the persisted public reference, the parent passes it directly, and a UID/booking-scoped local recovery entry stores only that public reference. The saved-booking list also carries the persisted reference and requests the newest 100 records in descending creation order. Older records remain available through their saved recovery URL or administrator support. Thus a failing second payment API request cannot hide a newly registered reference. Legacy bookings without a short reference receive one on authenticated payment access or intake replay, with collision checks. Internal IDs remain routing/binding keys and are never substituted into a public-reference label. Legacy official receipt snapshots preserve their internal binding while their rendered booking-reference row uses a public reference or support message.

## Firebase rollout steps — not executed

The read-only database metadata check confirmed `(default)`, Standard edition, native mode, `asia-south1` in the existing project.

1. Release the API and website together after reviewing this commit. Stale already-open tabs must reload because draft writes require a revision and conversion requires the saved draft revision. No production release was performed in this task.
2. Build the new `bookings(clientId ASC, createdAt DESC)` index before releasing the API, so recovery lists remain available. Review and apply the `bookingDrafts.expireAt` TTL policy in `firestore.indexes.json`. An operator can use the project's normal index release process (`firebase deploy --only firestore:indexes --project <reviewed-project>`) or enable that collection-group field in the Firestore TTL console. This task does not execute either operation. The draft fields map is also exempted from indexing to reduce unnecessary indexing of private form content.
3. Verify the TTL policy reaches ACTIVE. Only Timestamp `expireAt` on `bookingDrafts` is eligible; ISO `expiresAt` remains the API/display deadline. Monitor expiry-to-deletion delay and deletion counts. Do not enable a generic TTL on booking/payment collections.
4. If older draft documents without `expireAt` exist, use a reviewed trusted migration to derive it from the original `createdAt +10min` without extending expiry. The recent commits already wrote this field, but production document contents were not inspected or migrated. Reserve outstanding legacy draft references before enabling TTL if a strict historical non-reuse guarantee is required.
5. Keep existing merchant, Firebase auth, bank-account allowlist and receipt business/font settings. Check them through the existing environment configuration process; no secrets or production payment records were read or modified.
6. Adopt the business's records schedule and legal-hold policy before adding any financial cleanup job. Preserve unresolved disputes independently of payment-window expiry.

TTL deletion is asynchronous, typically within 24 hours after expiry, not an exact deletion timer. API refusal is immediate at the deadline. See [Firestore TTL behavior](https://firebase.google.com/docs/firestore/ttl) and [index/TTL configuration](https://firebase.google.com/docs/reference/firestore/indexes). Emulator tests validate timestamp/deadline and authorization behavior; they cannot certify the live TTL worker.

## Validation

Results are recorded below after checks complete. Initial focused emulator run: 9/10 passed; the sole failure expected 404 for a disabled DELETE endpoint, which correctly returned 405. The assertion was corrected; the draft was preserved. Initial TypeScript runs also exposed and corrected JSX list-key inference and new draft nullability/replay typing errors.

## Bugs fixed

1. Missing exact draft ingress GET/PUT rules and inconsistent configured API-base handling.
2. Unreserved/colliding draft references, expired-reference reuse, and abandoned references losing their expiry identity after TTL.
3. GET cleanup racing a newer draft; unconditional DELETE racing autosave/new drafts.
4. Stale or overlapping autosaves, restoration overwriting edits, auth changes retaining private fields, and save status/expiry not reflecting registration.
5. Conversion not checking the registered draft deadline; different request keys creating competing conversions; autosave resurrecting a draft after conversion or an uncertain response.
6. Payment deadline derived only from creation instead of a persisted new-lifecycle deadline; refresh must honor the persisted deadline and existing attempts.
7. Pending UTR replacement potentially obscuring administrator reconciliation; submissions now retain the pending claim until administrator review.
8. Public reference unavailable when the separate payment request fails; internal-ID fallbacks in intake/payment/receipt/recovery UI.
9. Draft notice displacing the desktop summary; missing appointment/payment caution on the initial screen; missing reference-copy action.
10. Recovery query selecting an arbitrary first 100 records instead of newest records.
11. Test fixtures copying a public reference into independent bookings, non-idempotent emulator setup and tests failing to retry documented uncertain transaction responses with the original key.

12. A future birth date was discarded by the input handler, so submit replaced the specific future-date error with a misleading missing-date error. The invalid value is retained for consistent client/server validation.

13. Cached UPI instructions could remain visible after a failed payment refresh or after the deadline passed in an open tab. Failed payment operations now clear the view while retaining the reference, and a deadline timer hides expired instructions.

14. The payment component did not display the server's detailed status message or exact deadline; both are now visible so expiry, reconciliation and configuration guidance reach the customer.

15. Conversion now checks the saved draft revision inside the booking transaction, so an unchanged older tab cannot submit over a newer edit in another tab. Reference/key replay is checked first so a lost successful response still recovers the original booking.

## Exact files changed

- `deploy/staging/policy.ts`
- `firestore.indexes.json`
- `package.json`
- `scripts/testBookingWizardBrowser.ts`
- `src/components/public/BookingWizard.tsx`
- `src/components/public/payments/BookingPaymentFlow.tsx`
- `src/domain/bookingValidation.ts`
- `src/server/bookingDrafts.ts`
- `src/server/bookingRequestPolicy.ts`
- `src/server/bookingRequests.ts`
- `src/server/paymentReceipt.ts`
- `src/server/payments/manual/customerPayments.ts`
- `src/services/studio/bookingDrafts.ts`
- `src/services/studio/bookingRequests.ts`
- `src/services/studio/customerPayments.ts`
- `src/tests/apiRequestBudgets.test.ts`
- `src/tests/bookingDrafts.test.ts`
- `src/tests/customerPayments.test.ts`
- `src/tests/firestoreRules.test.ts`
- `src/tests/paymentReceipt.test.ts`
- `src/tests/staging.test.ts`
- `src/tests/studioApi.test.ts`
- `docs/booking-audit/lifecycle-audit.md`

## Recorded test runs and remaining operational limits

| Check | Result |
| --- | --- |
| `npm run lint` (repository lint command is TypeScript) | Passed |
| Separate `tsc --noEmit` | Passed |
| `npm run build` | Passed; existing extensionless-config-import, font CSS runtime path and chunk-size warnings |
| `npm run build:studio` | Passed; chunk-size warning |
| Final `npm test` in fresh Auth/Firestore emulators | Passed: 391 main + 53 security tests; zero failures, cancellations or skips |
| `npm run test:rules` in Auth/Firestore emulators | Passed: 121 tests; expected permission-denial logs are negative-test evidence |
| Initial seven-width browser coverage | Passed at 320, 360, 375, 430, 768, 1024 and 1440px; no horizontal overflow; birth-clock focus/viewport checks passed |
| Final authenticated browser lifecycle | Passed, exit 0: restoration, lost-response retry, reference recovery, open-tab expiry, failed-refresh instruction hiding, desktop/mobile payment controls, UTR, bank reconciliation, receipt PDF/print, free acknowledgement and mobile sign-in |

Failure history (retained rather than reporting only the green reruns):

- Initial TypeScript checks failed on JSX key inference and new draft/replay nullability/types; corrected, then both lint and separate TypeScript checks passed.
- Initial focused emulator run: 9/10 passed, with one incorrect 404 expectation for the safely disabled DELETE route (actual 405). Corrected; the five expanded draft lifecycle integration tests subsequently passed.
- First broad run: 383/390 passed. Five draft tests shared a failed Auth fixture setup (`uid-already-exists`); the render test found the missing initial caution text; one concurrent intake request returned the documented uncertain 503. Setup is now idempotent, the caution is restored, and the intake test retries only the identical operation/key on 503.
- Next main suite: 391/391 passed. Its security phase initially passed 52/53: the replay-budget mock lacked a public reference and could not implement the new legacy-reference migration. The fixture now represents a referenced booking; no production authorization/budget check was relaxed.
- A standalone security attempt without emulator environment variables correctly refused 11 emulator-dependent tests (42/53 passed). A fresh emulator-backed rerun then passed 53/53, and the final complete `npm test` also passed both phases.
- Initial authenticated browser attempt timed out waiting for the future-birth-date validation message. Captured UI showed the handler had discarded the invalid future value; submit consequently reported a missing date. Fixed the handler and reran the authenticated lifecycle.
- A subsequent authenticated browser rerun encountered local Auth network failure and a draft-save timeout. The UI reported the failures instead of claiming registration. The main suite still completed with all 444 tests passing; the browser flow was rerun on fresh dedicated emulators.
- The dedicated browser flow passed restoration, lost-response replay and reference-on-status-error checks, then exposed stale test selectors for the UPI link and bank-date correction control. Updated the harness to match the existing UI.
- A restoration assertion observed a stale input after reload. The product now drops callbacks from older renders; the harness explicitly waits for the actual recovery GET and restored inputs. One failed run lost a browser execution context during navigation; error collection was hardened so it cannot mask the original test error. The final fresh run passed all lifecycle assertions and exited 0.
- Updated the browser harness to use the current Continue to Payment action, preserve IndexedDB authentication for the independent desktop session, and distinguish desktop QR behavior from mobile UPI-app links. No real UPI payment or external notification was made.

No live TTL deletion, real-device UPI handoff, production merchant configuration or production records-policy enforcement is certified by these local tests. The emulator does not run the production TTL worker. Anonymous inputs and changes inside the debounce/network window can be lost on a browser/process crash; customer messaging distinguishes pending saves from registration. Conflicting or failed draft saves require reload/recovery rather than overwriting newer data. Financial records have no automatic deletion deadline until an approved records/hold policy exists.

Logs and browser captures are local in `/tmp/purva-booking-*.log`, `/tmp/purva-security-final.log` and `/tmp/booking-wizard-browser/`; generated build artifacts and local fixtures are not committed.


Final verification logs: `/tmp/purva-booking-verified-tests.log` (391 +53 passed), `/tmp/purva-booking-final-rules.log` (121 passed), `/tmp/purva-booking-verified-browser.log` and `/tmp/purva-booking-verified-run.log` (both test and browser exit 0). Final lint, separate TypeScript and public production build passed after the final code edits. The Studio production build also passed. The final reference conversion revision guard is included in the repeated full test run.

Protected branch pointers were checked unchanged: `VISION` at `5cd6b9df195f5ed50e962005d102a75977e3b69d`; `J.A.R.V.I.S` and `main` at `5b2d987dce5f89f95c64b38c0c035c4ea9025bd9`. Only the booking branch receives the local commit. No push, merge into another branch or deployment was performed.
