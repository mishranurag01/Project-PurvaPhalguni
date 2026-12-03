# Manual UPI reconciliation and guarded appointment confirmation

> Current payment extension: see [Booking Payment Parts A/B](BOOKING_PAYMENT_PARTS_A_B.md). It supersedes the earlier five-stage/no-customer-payment description below; historical validation results remain unchanged.


Implemented locally on feature/practitioner-studio, 2026-10-30. This increment
supersedes the initial Phase 2 prohibition on manual verification/confirmation
only for the explicitly approved bank-backed workflow described here. Checkout,
Razorpay, live Firebase changes, deployment and paid services remain disabled.

## Workflow

1. An authorized admin records a bank/UPI reference, positive amount in INR,
   payment date as shown on the bank record, and bounded recording notes. Amounts
   are parsed from decimal strings into integer paise without floating-point
   parsing. Reference normalization trims whitespace and uppercases; only bounded
   ASCII bank/UPI reference characters are accepted.
2. Recording/correcting a claim leaves payment pending and does not confirm the
   appointment. Even amount mismatches can be recorded for review. Previous
   candidate snapshots and notes remain in immutable booking audit events.
3. A trusted operator independently obtains an official bank transaction export,
   validates its provenance, and imports normalized settled credits into a private
   server-only ledger. Client screenshots are not authoritative evidence. There is
   no browser or ordinary admin API for creating/importing ledger records.
4. The admin requests reconciliation of the saved claim. The server requires an
   exact reference, INR amount and bank date match to a settled credit for an
   explicitly allowlisted receiving account. The credit must match the full
   booking amount and must not already belong to another booking. It is allocated
   atomically to the booking while claim, booking, audit and generic notification
   are written together. Mismatches/partial or excess amounts stay pending for
   separate review; no automatic refund or partial-payment policy is introduced.
5. The booking now displays `paid` with verification method
   `manual_upi_reconciled`, verifier and time, while appointment status remains
   `pending_verification`. It never claims `razorpay_verified`.
6. An admin publishes an agreed practitioner availability window (explicit UTC
   start/end) for Astrology or Cartomancy. Publication does not reserve a slot.
   The practitioner must be an active affiliate identity. Displayed availability
   is advisory until the final transaction checks conflicts.
7. An admin selects a published window and requests confirmation with notes and
   the expected booking version. The server rereads the reconciled claim, bank
   evidence and allocation, client consent/eligibility, service availability,
   practitioner eligibility and existing appointments. It requires at least the
   existing service duration (40 minutes Astrology, 30 Cartomancy) and a future
   enabled slot. It reserves the full published window and confirms atomically.

No endpoint accepts browser-supplied paid/status/slot-confirmed flags as evidence.
Legacy paid records or legacy manual-payment prototype approvals do not qualify
without the new reconciled claim and private bank evidence. The old generic
booking action route still cannot confirm appointments or mark payments paid.

## Trusted import boundary and local demonstration

Private ledger fields include reference, amountPaise, paymentDate, currency,
beneficiaryAccountId (non-secret alias), settled credit status/direction,
statementSha256, sourceRecordId, source, importedBy/At, and matchedBookingId.
Only `source: bank_statement_import` is supported. A direct bank or UPI feed is
not configured. No PDF OCR or screenshot verification is implemented.

`src/server/bankStatementImport.ts` is the trusted offline import adapter;
`scripts/importStudioBankStatement.ts` is an emulator-only demonstration entry.
The CLI requires both emulator hosts and FIREBASE_PROJECT_ID=demo-purvaphalguni.
It refuses to run against a real project. The operator must provide a Firebase ID token through the process environment variable STUDIO_BANK_IMPORT_ID_TOKEN; the CLI verifies the token and admin membership and records its authenticated UID. Never put that token in source control, shell history or chat. No bank statement was imported into a
real database during development. A separately reviewed staging ingestion path
and authoritative export format must be agreed before deployment.

Configure STUDIO_UPI_ACCOUNT_IDS with receiving-account aliases in the **server**
environment. The default is empty and reconciliation fails closed. This is not a
bank credential and is not bundled into the frontend. STUDIO_BACKEND_ENABLED
continues to default false. No .env, service-account or live Firebase setting was
changed.

Example fictional normalized rows (a real import must be independently checked
against the original bank export):

```json
[
  {
    "reference": "UPI-EXAMPLE-001",
    "amount": "499.00",
    "paymentDate": "2026-10-29",
    "sourceRecordId": "statement-row-12",
    "direction": "credit",
    "status": "settled"
  }
]
```

Demo-only command, run inside the already configured demo emulators:

```sh
npx tsx scripts/importStudioBankStatement.ts /private/original-bank-export /private/normalized-credits.json receiving-account-alias independently-downloaded-bank-statement
```

The CLI hashes the original artifact and never stores its filesystem path or
logs transaction contents. Batches are bounded to 200 rows. Duplicate references
or row IDs within a batch are rejected. Existing evidence/allocations cannot be
overwritten; an identical import is idempotent. Batch provenance is immutable. A private per-statement-row guard also prevents reimporting one row under a different reference in another batch.

**Trust limitation:** a SHA-256 hash records artifact integrity; it does not
cryptographically prove that the issuer was a bank. The trusted operator must
obtain and validate the original export independently. Ordinary dashboard admins
cannot promote their own screenshot/claim into a bank record. This separation is
what prevents a frontend checkbox or status toggle from fabricating verification.

## API and storage

All routes below inherit the existing Firebase-token-only Studio admin gate,
revocation check, restricted-profile check, no-store response header and feature
flag. Ordinary clients, affiliates, forged roles and legacy sessions are denied.

| Route | Function |
| --- | --- |
| POST /api/studio/bookings/:id/manual-upi | Record/correct claim or reconcile saved claim |
| GET /api/studio/bookings/:id/payment-review | Admin-only claim and booking audit trail |
| POST /api/studio/slots | Publish practitioner availability |
| GET /api/studio/slots | Load up to 200 published enabled windows; occupied/past entries filtered |
| POST /api/studio/bookings/:id/confirm | Recheck evidence/consent/availability and reserve atomically |

New private collections are manualPaymentClaims, bankTransactions,
bankStatementImportBatches, bankStatementRows, bookingSlots and practitionerScheduleLocks. Existing
Firestore default-deny rules already deny browser reads/writes to these paths,
including admin browser SDK access. No rule change or deployment is needed for
this local increment. Details are exposed only through the trusted admin API.
Booking documents contain only minimal verification metadata; private bank
reference/notes and other statement transactions are not returned to clients.

Booking events preserve actor/time, candidate corrections, reconciliation notes,
previous/new payment state, slot, evidence ID and previous/new booking state.
Payment and confirmation notifications contain generic summaries, no client or
bank transaction details. Existing read receipt semantics remain unchanged.

## Races, replay and availability guarantees

All mutations use expected versions and operation IDs. Successful retries return
the recorded result without duplicate notifications or audit events. Changed
reuse/stale versions return 409. Failed validation writes nothing. Bank credit
allocation occurs inside a transaction, so concurrent claims cannot both consume
one credit.

Confirmation reads and updates a per-practitioner schedule-lock document, in
addition to reserving the selected slot. Thus overlapping windows with different
slot IDs cannot both be booked concurrently. Existing confirmed/rescheduled
appointments are queried and compared using UTC intervals; adjacent intervals
are allowed. An existing active appointment with unknown intervals blocks new
confirmation until reviewed/migrated. Schedule history over the bounded query
limit (500) also fails closed instead of claiming availability.

The requested GMT preference remains in requestedStartAt. Confirmation stores
appointmentStartAt/appointmentEndAt, slotId and Etc/UTC, updates the displayed
appointment date/time, and assigns the validated practitioner. The full published
window is reserved. No implicit rescheduling, completion, confirmed cancellation,
refund, partial-credit application, zero-price exemption or slot-release policy
has been added.

## Dashboard behavior

Message Studio includes a dedicated manual UPI panel and audit trail. It clearly
labels pending claims, manually reconciled payments, future Razorpay evidence,
and legacy unverified paid records. Inputs and actions are distinct. A failed
network outcome retains the operation payload for safe retry. Reload fetches the
latest claim, audit and slots; stale booking versions are rejected by the backend.
Client booking cards also distinguish manual UPI reconciliation from Razorpay
verification without exposing bank evidence.

Confirmation/reminder WhatsApp drafts become eligible only for the new confirmed
records with manual verification metadata and a reserved slot. Existing recorded
WhatsApp consent, phone and unresolved-placeholder checks still apply. Opening a
draft never sends automatically or proves delivery.

## Verification and remaining limits

Automated emulator coverage includes recording without changing payment,
mismatched amounts, missing/altered/reversed/unallowlisted evidence, forbidden
screenshot/paid flags, bank-credit reuse and concurrent allocation, import replay
and conflict, denied client/affiliate access, stale versions, payment evidence
rechecks, consent withdrawal, suspended practitioners, short slots, overlapping
concurrent confirmations, idempotent confirmation retries and adjacent bookings.
Rules tests deny reads/create/update/delete on new private paths for every
browser role, including admin.

Before staging: choose the actual authoritative export source/format and trusted
operator procedure; review source-account ownership, deployment credentials and
least privilege; perform browser/device acceptance; migrate any real legacy
appointments; and define reconciliation exceptions, reversal/revocation monitoring,
retention and slot administration lifecycle. There is no background bank feed,
automatic chargeback/reversal processing or post-confirmation payment monitor.
A bank record marked reversed blocks a new confirmation, but historical verified
records are not silently rewritten. Such corrections require an explicit audited
operational policy before broader release. Pagination and zero-price appointment
handling also remain separate follow-up work. No claim of production readiness
or live bank verification is made by emulator tests.


## Executed local checks (2026-10-30)

- Baseline: npm run lint, npm run build, npm run test:all passed (110 application
  tests + 66 Firestore rules tests).
- Expanded implementation: npm run lint and npm run build passed; build retains
  the non-blocking Vite chunk-size warning.
- npm run test:all passed with 112 application/API tests + 67 rules tests (179
  total), including the expanded payment allocation and appointment race checks.
- git diff --check passed. No browser/device end-to-end or real-bank test was run.
- Test bank records are fictional emulator fixtures. The importer never processed
  a real bank statement during development.
