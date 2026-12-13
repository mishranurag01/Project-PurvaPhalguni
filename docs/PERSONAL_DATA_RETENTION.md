# Personal data, retention and erasure — design and current state

Status: **design + inventory complete; automated retention/erasure is not
implemented.** No record is deleted automatically today. Until the owner
approves a policy version, the safe behaviour is a hold, and that is what this
document specifies.

## Data inventory (Firestore collections in `firestore.rules`)

| Collection | Data | Sensitivity | Current retention |
| --- | --- | --- | --- |
| `users` | Client/practitioner profile, contact, consent/withdrawal timestamps | Personal | Indefinite (hold) |
| `bookings` | Appointment request, pricing snapshot, consent snapshot, confirmation evidence | Personal + financial | Indefinite (hold) |
| `messages` | Client/practitioner conversation | Personal, possibly health-related | Indefinite (hold) |
| `practitionerNotes` | Practitioner-authored session notes | Personal, likely health data | Indefinite (hold) |
| `readingSummaries` | Consultation summaries | Personal, possibly health data | Indefinite (hold) |
| `paymentGatewayOrders`, `paymentGatewayPayments`, `paymentGatewayEvents` | Order, payment reference, gateway event log | Financial | Indefinite (hold) |
| `refundRequests`, `refundEvents` | Refund request and completion evidence | Financial | Indefinite (hold) |
| `bookings` receipt fields | Receipt number, business/tax snapshot | Financial/accounting | Indefinite (hold) |
| `adminNotifications`, `*Signals`, `paymentQuota` | Operational metadata | Low | Indefinite (hold) |
| `publicAdministration`, `publicCatalog`, `publicSettings` | Published content | Public | Versioned by owner |
| Encrypted Firestore backups (Backblaze B2) | Full export of the above | Highest | Rotation defined by backup lifecycle, not by this repo |

## Rules that must hold

1. **Unknown policy results in a hold, never deletion.** A record whose
   category, jurisdiction or policy version is not recognised must not be
   erased by an automated job.
2. **No deletion without an approved policy version and an audit record.**
   Erasure produces an append-only tombstone (record ID hash, category, policy
   version, actor, timestamp, reason) without retaining the erased content.
3. **Legal/accounting holds win.** Financial records and records under an
   active legal hold are retained even when a general retention period expires.
4. **Consent withdrawal is not erasure.** Withdrawal stops future processing;
   whether past records are erased depends on the approved policy and legal
   obligations.
5. **Backups follow the policy.** An erasure is not complete until the maximum
   backup retention window has passed or the backup copy has been purged under
   the approved procedure.
6. **Dry run first.** Any planner lists what it would delete, grouped by
   category and policy version, and requires explicit owner approval per run.

## Proposed policy format (versioned, not yet active)

```json
{
  "version": "retention-2026-01",
  "approvedBy": "<owner identity>",
  "approvedAt": "<ISO-8601>",
  "categories": {
    "messages": { "retainDays": null, "basis": "hold" },
    "bookings": { "retainDays": 2555, "basis": "accounting" }
  }
}
```

`null` / missing / unknown version means hold. A planner must reject a policy
file without `version`, `approvedBy` and `approvedAt`.

## Owner and legal decisions required before implementation

1. Which jurisdictions apply, and the lawful basis for each category.
2. Retention periods for messages, practitioner notes and reading summaries
   (likely health data) versus financial records.
3. Whether consent withdrawal triggers erasure, anonymisation or retention.
4. Backup retention window and the approved purge procedure.
5. Who may approve an erasure run, and the audit destination.

Until these are answered, the repository intentionally ships **no deletion
job**. The absence is a documented hold, not an oversight.
