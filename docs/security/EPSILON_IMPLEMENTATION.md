# Epsilon implementation

Client intake (`workflow: unpaid_request`) now serializes through server-only
`bookingRequestBudgets/{uidDigest}` documents. A single-field clientId query
counts trusted intake creations in the preceding rolling 24 hours, including
cancelled requests. Default limit is 3; the server-only
BOOKING_REQUESTS_PER_24H setting accepts integer values 1–100 and fails closed
for invalid configuration. No client parameter changes this policy.

Normalized service, requested time/timezone and practitioner preference identify
an active equivalent slot. All other normalized business details must also
match to replay; changed details conflict with 409. An equivalent active intake
(pending_verification, confirmed or rescheduled) returns its existing receipt
regardless of submission key or age. Completed/cancelled intakes allow a new
creation, subject to the rolling quota. Same-key replay remains bound to the
original record even after it terminates. `bookingRequestKeys` stores trusted
key-to-booking aliases and digests, so replay keys cannot later be reused with
conflicting details. Replays do not create booking events/notifications or
consume creation quota. Invalid/failed transactions have no quota side effects.

Historical intake records are recognized by server requestDigest; old normalized
fields are reconstructed to determine equivalence. Inconsistent history fails
closed for administrator review. Existing duplicates are not automatically
merged/cancelled; administrators must reconcile those without altering payment
history. The clientId-only query needs no composite index, but scans this
client's history. Large histories may require a separately reviewed indexed
migration. Alias retention and global request-volume controls remain operational
concerns: this policy caps creations, not authenticated read/replay traffic.

Existing booking updates, rescheduling and administrator-managed records do not
consume client intake quota. Multiple service types remain distinct equivalents
and may be booked within the three-creation cap. Free intake still records
paymentStatus=pending and status=pending_verification. Only the existing trusted
Studio confirmation flow establishes an appointment and handles free/paid
eligibility. No payment settlement/refund behavior was changed.

## Legacy data migration

In live mode, legacy client profile, consent, practitioner notes, client and
practitioner booking reads, assigned-client lists and chart authorization use
current Firestore documents. Every transaction verifies caller status/role;
administrators require current enabled membership. Practitioner access requires
current assignment, active client state and granted/nonwithdrawn consent. Notes
are author-scoped (or admin-only broader access), clients cannot read notes,
and caller-supplied note IDs are ignored. Existing JSON envelopes and note
creation status 201 are preserved. Profile writes keep immutable identity,
roles and client-selected assignment/account controls protected. Consent uses
server timestamps and preserves withdrawal history; the existing restricted
client SDK withdrawal exception remains unchanged.

Live summary APIs already use Gamma's transactional ownership/review policy;
these remain intact. Profile schema validation now recognizes the metadata
written by the migrated legacy contract (consentDate/version and geographic
fields), without granting clients new privilege-field edit access.

The user approved 409 guidance for legacy payment-sensitive status transitions:
confirmation, completion and rescheduling must use trusted Studio workflows.
Safe unpaid pending cancellation is transactional, owner/assignment checked,
idempotent and emits one cancellation event/notification. Paid/claimed or
scheduled booking cancellation requires trusted review (409). No new 410
quarantine was added. Existing development-only memory-backed behavior remains
available only outside live mode. Existing deliberately disabled checkout/admin
prototype endpoints retain their previous gates.

No prototype seed records are silently copied into live collections. Existing
real Firestore data is authoritative; absent records return 404. Any historical
memory-only data needs explicit administrator review/import, never automatic
promotion of seed identities, assignments, consent, payment or approvals.
No production migration, infrastructure provisioning or deployment was run.

## Evidence

Before: mocked actual intake handler with keys A/A/B/C returned 201/200/201/201
and created three otherwise equivalent bookings/notifications. The actual general
app returned 200 for a mocked current Firebase practitioner after persisted
reassignment/withdrawal, without reading the authoritative client.
After: emulator tests assert different-key concurrent equivalents produce one
booking/event/notification; concurrent distinct creations stop at three; replays
work at quota; rolling expiry, cancellation, service distinctions, admin records,
withdrawal, reassignment, encoded/case-varied paths and cross-client access are
covered. Focused feedback evidence is retained separately: 3 tests passed,
with a hard 10000-entry capacity and five-attempt socket-IP budget.

Final verification: Studio 21/21; Epsilon plus affected summary API 9/9;
Firestore rules 91/91; unchanged focused feedback evidence 3/3 retained.
All final runs have zero failed/cancelled/skipped tests and the emulator wrapper
exited 0 with clean shutdown. Lint/typecheck and git diff --check passed.
Frontend production build evidence from Delta is reused: this continuation
changes server logic, rules, tests and documentation only.

Compatibility note: legacy completion/rescheduling status-only calls receive
409 rather than an unsafe direct state mutation. Where Studio has no equivalent
completed/rescheduled operation yet, a separately designed trusted workflow is
needed; this change does not invent one or change payment/refund behavior.

## Alias-aware rollout and rollback gate (PR #51 review)

After a cross-key equivalent replay acknowledges a `bookingRequestKeys` alias,
every instance serving intake must understand aliases. Do not mix the original
alias-unaware intake implementation with this version or roll intake back to it:
that older version could create a second booking for the acknowledged replay key.
Drain/disable intake before a rollback, keep aliases/budgets/bookings/events and
notification state intact, and restore only an alias-aware compatible artifact or
roll forward. Otherwise keep intake disabled pending explicit reconciliation.
Never delete aliases or reset payment/consent state to make old code appear
compatible. This is an operational release gate, not a claim that deployment
version isolation or recovery was verified against production.
