# Epsilon findings and remediation

Alpha–Delta and the feedback fix are preserved. All observations use isolated
synthetic probes or demo emulators; no production service/data was contacted.
Implementation, compatibility and operational details are in
[EPSILON_IMPLEMENTATION.md](EPSILON_IMPLEMENTATION.md).

| Risk | Verdict | Evidence / remediation |
| --- | --- | --- |
| New-key booking/notification amplification | MITIGATED, Medium | Before: actual mocked intake handler with keys A/A/B/C returned 201/200/201/201 and created three bookings/notifications. Atomic equivalence and key binding now replay active requests without new booking/event/notification creation. |
| Missing durable per-user intake budget | MITIGATED, Medium | Server-only budget documents serialize transactions; trusted intake history enforces three newly created bookings per rolling 24 hours per authenticated UID. |
| Legacy PracticeStore target authorization | MITIGATED, Medium, deployment-dependent exposure | Before: actual general app with mocked valid Firebase identity returned 200 for notes after persisted reassignment/withdrawal, with zero authoritative client reads. Live affected handlers now read/write Firestore with fresh transactional authorization. No real-client disclosure was established. |
| Body-selected summary ID ownership | MITIGATED by Gamma | Live transaction checks prior client/booking/author ownership; development path checks prior client/author. Approval remains admin-only and is invalidated by practitioner edits. |
| Feedback budget cardinality | MITIGATED, Low | Before: 10002 synthetic IPs retained 10002 entries. After: hard 10000 bound, newcomers fail closed, active IP limits cannot be evicted. Existing five/hour budget preserved. Three focused tests passed. |
| Spoofed forwarded-IP budget bypass | NOT REPRODUCED | General/staging Express do not trust forwarded IPs. Eight spoofed addresses shared one real socket-IP budget: five attempts, three 429 responses. |
| Payment replay / paid-vs-free / consent bypass | NOT REPRODUCED | Existing trusted digests, bank claims, schedule locks and current consent checks retained; affected Studio suite passed all 21 tests, including free/paid workflows. |
| Cloud lifecycle/App Check/edge settings; historical password reuse | NEEDS REVIEW | Production verification was not authorized. Auth disablement alone does not revoke issued SDK tokens; persisted status remains authoritative. |

## Reachability and compatibility

General createApp mounts feedback, intake and the legacy API surface. Dedicated
staging exposes intake and Studio but excludes legacy notes and feedback.
Actual deployed reachability remains unverified. Server-only FCM outbox delivery
consumes adminNotifications; no push/email provider was invoked by probes.

No new 410 quarantine was added. Live affected legacy routes preserve JSON
success/data/message/timestamp envelopes, note creation's 201 status, and ISO
response timestamps. Current caller/target state, ownership, assignment and
consent replace memory-backed authorization. Encoded/case-varied paths are
covered. Legacy status-only payment-sensitive transitions now return 409 with
trusted-workflow guidance, as approved by the user; safe pending unpaid
cancellation is transactional and idempotent. Existing prototype checkout/admin
gates and development-only behavior are unchanged.

No production records were migrated. No infrastructure was provisioned. Budget
and key documents use existing Firestore and default-deny SDK rules; queries
need no composite index. Historical intake is adopted from trusted stored data;
malformed history fails closed. Memory-only seed data is never promoted into
live identities/permissions/consent/payment state automatically. Existing
historical duplicates need administrator reconciliation; no payment-bearing
record is automatically merged or cancelled.

Remaining operational limits: per-client history scans grow with history;
idempotency alias retention and global read/replay volume need ongoing review.
Creation quotas do not replace edge limits or prevent multi-account abuse.
Feedback budgets are process-local, and NAT/proxy users share socket-IP limits.
