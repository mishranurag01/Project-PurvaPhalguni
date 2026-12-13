# Booking and payment state machine — PurvaPhalguni

Reconstructed from `src/server/bookingConfirmation.ts`,
`src/server/bookings.ts`, `src/server/payments/customerPayments.ts` and
`src/server/payments/gateway/contracts.ts` on 2026-12-13.

## Booking statuses

```
(pending_verification) --confirm--> (confirmed) --complete--> (completed)
        |                              |  ^
        |                              |  +--reschedule--> (rescheduled)
        +----------cancel--------------+--------cancel-----> (cancelled)
```

| Status | Meaning | Who changes it |
| --- | --- | --- |
| `pending_verification` | Request accepted; slot, payment evidence and eligibility not yet confirmed | Server on intake |
| `confirmed` | Slot reserved, eligibility re-checked, evidence recorded | Trusted server transaction only |
| `rescheduled` | Confirmed appointment moved to a new slot | Trusted server transaction only |
| `completed` | Appointment delivered | Trusted server/owner action |
| `cancelled` | Appointment cancelled; slot released by server flow | Trusted server/owner action |

`status: "refunded"` is a **payment view**, not a booking status: when
`paymentStatus` becomes `refunded`, the booking is no longer active and the
client is told to contact the administrator.

## Confirmation invariants (`bookingConfirmation.ts`)

1. The booking must still be `pending_verification` at the stored `version`.
2. Free service (`amount === 0`): server-recorded quote must still be 0 INR,
   `paymentStatus` must be `pending`, and no gateway/manual claim may exist.
3. Paid booking: `paymentStatus` must be `paid` and evidence must match one of:
   - `payment_gateway_verified` — `paymentGatewayOrders` record is `paid`, with
     matching order ID, amount in paise, currency, payment reference and
     verification timestamps;
   - `manual_upi_reconciled` — reconciled `manualPaymentClaims` plus the matching
     `bankTransactions` credit, amount and booking ID.
4. The published slot must match the service's configured duration, be in the
   future, be enabled and unbooked, and have no overlapping appointment for the
   practitioner.
5. Client eligibility, active status and per-request consent must all still hold.
6. A `practitionerScheduleLocks/{practitionerId}` document serializes
   overlapping reservations across different slot IDs.
7. An `operationId` produces exactly one `bookingEvents` record: replaying the
   same operation returns the stored version; reuse with different content
   returns `409`.
8. The slot document is claimed in the same transaction that confirms the
   booking, so a second booking cannot claim it.

## Payment model

`payments` / `paymentGatewayOrders` carry a gateway status of
`pending | succeeded | failed` (gateway contracts) and booking
`paymentStatus` moves `pending → paid → refunded`, or `not_required` for an
enabled free service. Refunds are recorded from verified evidence; a failed
refund never marks the payment refunded.

## Client-facing payment view

`GET /api/bookings/:id` (owner-scoped) derives a view status from the stored
data: `pending`, `cancelled`, `refunded`, `not_required`, and the paid state.
`receiptReady` is true only when verified evidence can produce a matching
receipt.

## Concurrency rules implemented in code

| Risk | Control |
| --- | --- |
| Duplicate submit | `operationId` + deterministic `bookingEvents` ID; replay returns stored result |
| Two clients, one slot | Transactional slot claim + `bookingId` guard on the slot |
| Two bookings, same practitioner time | `practitionerScheduleLocks` serialization + overlap scan under the transaction |
| Stale availability | Slot re-read inside the transaction; mismatch returns `409` |
| Payment/booking drift | Evidence re-read inside the transaction; amounts/currency/references must match |
| Stale booking edit | `version` compare-and-set |

## Known limits

- The overlap scan reads up to 501 confirmed/rescheduled appointments for one
  practitioner; at that bound confirmation returns `503` and requires review
  rather than guessing.
- No automated booking expiry job exists in this repository. `expiresAt` is
  stored and surfaced; release of stale unpaid bookings is an owner/backend
  operational task.
