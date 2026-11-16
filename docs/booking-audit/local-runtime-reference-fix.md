# Local booking reference regression — 2026-11-17

## Verified cause

The checkout was `fix/booking-ui-ux` at `71296da7698287cb66290f10b9262832ef6c8cd4`, with no tracked edits before diagnosis. The Express/embedded Vite process had started before that commit. Vite read current frontend modules from disk, while plain `tsx` retained the older backend modules in memory. Authenticated POST `/api/bookings`, GET `/api/bookings/payment-requests`, and GET `/api/bookings/:id/payment` all returned successful responses without a public reference. A newly created synthetic booking also lacked its reference in Firestore. The actual payment UI displayed “Temporarily unavailable.”

The frontend and API shared port 3000; there was no separate Vite proxy or configured `VITE_API_BASE_URL`. Both used the local `demo-purvaphalguni` project, Auth emulator 9099 and Firestore emulator 8080. The failure was process version skew, not an authentication error or a production Firebase project mismatch.

## Changes

- `package.json`: watch backend dependencies in both development launchers; seed the disposable booking stack once before starting the watcher; add the live runtime browser regression command.
- `scripts/bookingLocalStack.ts`: support `--no-seed`, allowing watch restarts and restored emulator sessions to retain existing records.
- `src/shared/bookingPayment.ts`: share public reference format validation.
- `src/services/studio/bookingRequests.ts`: reject incomplete successful intake responses with an explicit uncertain-save recovery message; require a public reference in a parsed receipt.
- `src/services/studio/customerPayments.ts`: reject payment DTOs missing a valid public reference, retaining the existing UI recovery path and withholding payment instructions.
- `src/components/public/payments/BookingPaymentFlow.tsx`: make the unresolved-reference state explicit; retain the existing issued/cached reference fallback.
- `src/tests/bookingWizard.test.ts`: cover outdated intake DTOs and internal-ID rejection.
- `scripts/testBookingRuntimeBrowser.ts`: authenticate a synthetic customer against the actual served app and local emulators; exercise reference persistence, recovery, malformed responses and idempotency.
- `docs/booking-audit/local-runtime-reference-fix.md`: this report.

## Runtime recovery and data preservation

Exported the running Auth and Firestore emulators to a private temporary snapshot before stopping only the identified booking services. Imported that snapshot without rerunning seed code. All 29 original Firestore documents were identical; the four original accounts retained identity, password hashes/salts and account security fields. Firebase's emulator importer advances `validSince`, invalidating earlier sessions; revocation checks were preserved. Existing browser users may need to sign in again.

Started the current API under `tsx watch` using `scripts/bookingLocalStack.ts --no-seed`. A backend dependency touch restarted only the API. The emulators remained running; all 77 documents and nine accounts present at that later checkpoint were unchanged. The larger count includes synthetic regression fixtures.

The old synthetic booking created during reproduction was recovered through its authenticated API: same booking ID, only `publicReference` added, payment/customer fields unchanged, no duplicate. No production services or real customer payment records were modified.

Current services: app `http://127.0.0.1:3000/Project-PurvaPhalguni/`, API `http://127.0.0.1:3000/api/bookings`, Auth `127.0.0.1:9099`, Firestore `127.0.0.1:8080`, emulator hub `127.0.0.1:4400`, Vite HMR `127.0.0.1:24678`.

## Verification

- Original authenticated live-browser reproduction: passed diagnostic expectations, including the exact unavailable message and missing references in all three successful API responses.
- Focused automated tests (`developmentAccess`, `bookingWizard`, `bookingPayment`, `studioPwa`): **46 passed, zero failed**, no skips.
- `npm run lint`: passed.
- `tsc --noEmit`: passed.
- `npm run build`: passed.
- `npm run build:studio`: passed. Builds retain existing config-extension, font-path and chunk-size warnings.
- `npm run test:booking:runtime:browser`: passed against the running app. Verified authenticated creation, Firestore reference binding, list/payment DTO references, same-key replay without duplicates, browser-generated draft reservation/restoration and same-reference conversion. The actual BookingWizard/BookingPaymentFlow rendered the same reference after refresh, with payment GET requests aborted, and with a successful payment DTO deliberately stripped of its reference. The malformed DTO produced an explicit error and no payment instructions.
- Watch restart preservation and old synthetic booking recovery: passed as described above.
- `git diff --check`: passed before commit.

Earlier harness attempts failed when the cookie dialog intercepted a click and when a full homepage form run timed out waiting for autosave text. The final harness accepts necessary cookies and exercises draft operations through the actual served browser client modules, then verifies recovery in the actual payment UI. It does not claim a complete click-through of every booking form step. No full backend/rules suite was rerun for this follow-up; backend transaction and security-rule implementations were unchanged.

## Operation and limitations

The runtime browser test creates synthetic accounts and booking records in the demo emulators and requires the seeded service catalog and Playwright installed under `tools/browser`. It refuses remote origins, remote API configuration and non-demo frontend Firebase configuration. Synthetic fixtures remain in the local emulator session. Temporary evidence logs and screenshots are under `/tmp/purva-runtime-*`; they are not committed or durable backups.

For an existing valuable emulator session, export/import it and run the watcher with `--no-seed`; do not rerun the seed launcher over that data. `booking:local` is intended to initialize a disposable test stack. Process watch prevents future backend edits from silently leaving Express behind Vite, but cannot retrofit an already running pre-fix process.

No Firebase configuration change or deployment is required for this local runtime fix. Existing lifecycle TTL and production configuration requirements remain documented in `lifecycle-audit.md`; they were not deployed here. Only `fix/booking-ui-ux` is changed; VISION, J.A.R.V.I.S and main retain their original refs. No push, merge or deployment was performed.
