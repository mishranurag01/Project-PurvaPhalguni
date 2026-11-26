# Phase 2 persistence engineering note

> Subsequent approved increment: [manual UPI reconciliation and guarded confirmation](./PRACTITIONER_STUDIO_MANUAL_UPI.md) supersedes the initial restrictions on those workflows below. This document retains the initial Phase 2 implementation history.

Local implementation only. No deployment or live migration is authorized.

## Approved policy and enabled workflow

On 2026-10-30 the owner explicitly approved authenticated unpaid consultation
requests, always created as `pending_verification` / payment `pending`. They are
requests, not appointments or purchases. This approval does not enable checkout,
Razorpay, payment verification, confirmation, or production Firebase changes.

POST /api/bookings handles only `workflow: unpaid_request` in the new persistent
path. Other workflows retain the existing endpoint and production 503 gate.
STUDIO_BACKEND_ENABLED defaults off and gates the new intake and Studio endpoints.
The same-origin browser API requires an approved backend/routing setup to work.

## Runtime and trust

server.ts runs Express and can serve the Vite build. Cloudflare Pages static
hosting alone does not run this Node process. An approved staging backend and
routing configuration are prerequisites for end-to-end acceptance. No hosting
resource is created here. Browser Firebase configuration is unchanged.

New endpoints accept Firebase bearer tokens only, verify revocation and recheck
/admins/{uid} for Studio or the matching active client profile for request intake.
Legacy PracticeStore sessions cannot authorize new persistence writes. Restricted
accounts are rejected. Request UID and email derive from the verified token.
Admin credentials stay server-side; no private payloads are logged. API responses
are no-store. The public receipt omits birth data and consultation intentions.

## Records and atomicity

- bookings/{request-SHA256(uid:key)}: validated client contact, service snapshot,
  INR amount, statuses, UTC requested instant, appointmentTimezone, preference
  date/time, consent evidence, optional explicit WhatsApp consent/time, server
  timestamps, version, request digest. Practitioner preference is untrusted text;
  actual assignment stays unassigned. The requested instant reserves no slot.
- bookingEvents/{eventId}: server-only audit. Creation ID derives from booking ID;
  admin action IDs derive from booking ID and operation ID. Records preserve
  actor, source, time, previous/new status, reason and resulting version.
- adminNotifications/{eventId}: generic title/body, kind, bookingId, UTC createdAt,
  readBy. Created in the same transaction as booking/audit. IDs deduplicate retries.
  Notifications never contain name, phone, birth details or intention.
- studioTemplates/{fixed template ID}: body (1–3000 chars), version, updatedBy,
  UTC updatedAt. Version-checked transactional saves prevent lost edits. Missing
  records use built-in defaults (version 0); malformed saved records fail closed.

Intake hashes normalized input and scopes the idempotency key to the authenticated
UID. Same key/same payload replays the existing receipt without writing; changed
payload returns 409. A transaction reads the client profile, existing booking and
catalog before creating booking, event and notification. Catalog changes during
submission cause transaction retry. Expired time preferences fail for new writes,
while retries of existing requests remain possible.

## Pricing, consent and time

All six supported services are eligible when the administrator explicitly enables them in the persisted publicCatalog/vision record. The public catalog is the source of truth for availability and price: the selected service must be enabled, active, and contain a matching INR price and active tier amount. Missing, inconsistent or invalid pricing fails closed. Medical-inclusive services remain subject to their separately documented clinical, consent, scope-of-practice and operational safeguards; they are not permanently blocked by a hardcoded service allowlist. There
is no prototype price fallback and this work changes no pricing controls/data.

Per-request v2.4 consent and non-medical acknowledgment are required; withdrawn
client profiles are rejected. Consent timestamps come from the server. Optional
WhatsApp contact is separate and requires an explicitly international + number.
Birth coordinates must be supplied explicitly; no fabricated location resolution.
The existing wizard offers GMT time preferences: store ISO UTC plus Etc/UTC and
show GMT. Arbitrary local timezone scheduling is deferred until scheduling design.

## Management matrix

| Existing status | Record review | Cancel pending request | Confirm / reschedule / complete / payment changes |
| --- | --- | --- | --- |
| pending_verification | Same status; audit and version increment | cancelled; payment unchanged; audit + notification | Denied |
| confirmed | Denied | Denied | Denied |
| rescheduled | Denied | Denied | Denied |
| completed | Denied | Denied | Denied |
| cancelled | Denied | Denied | Denied |

Admin actions require a nonempty bounded reason, expected version and operation
ID. Stale updates return 409. Repeating a completed operation with matching actor
and payload returns its result; changed reuse returns 409. Pending cancellation
does not issue refunds or declare payment outcomes. No endpoint can turn a new
request into a paid or confirmed appointment. Those transitions require trusted
payment evidence where applicable, eligibility/consent checks and transactional
slot validation in a separately reviewed increment.

## Reads, templates and messaging

Admin booking tab, dashboard and Studio read Firestore independently of
PracticeStore. Client portal uses a UID-filtered Firestore query. Browser booking
writes remain denied. Loading, feed errors, empty and cache/synchronization states
are explicit. Admin lists initially show the latest 100 bookings/notifications;
notification selection fetches a referenced older booking directly if needed.

Template edits persist only after Save. Reload saved templates fetches another
device's changes; stale saves return 409. No background overwrite of unsaved edits
occurs. Request/cancellation templates must match the record's status. Confirmation
and reminder launches remain blocked pending trusted confirmation integration.
Unknown placeholders remain visible and block draft launch. WhatsApp opens only
with explicit recorded consent and a valid + country-code number. No auto-send or
delivery claim is implemented. All preview text is rendered as React text.

## Rules, threat model and migration

Default-deny rules retain server-only writes for bookings, notifications, events,
and templates. Admin notification collection reads use admin membership without
an impossible per-document ID constraint; individual gets retain ID validation.
Template reads/edits use the trusted API. Read receipt endpoints change only the
current admin UID, preserving other admins' receipts. Client cross-user reads,
role spoofing, direct payment writes and notification forgery remain denied.

No automatic import/merge/deletion of PracticeStore data occurs. Legacy records
without a version remain read-only; missing currency or consent is displayed as
unverified and does not enable WhatsApp. Timestamp read models accept existing
ISO strings and Firestore timestamps. Client-local cancellation is removed because
it never updates authoritative records; clients are directed to the administrator.
Other prototype profile/messages/assignment modules are outside this increment.

Security review covers unauthenticated/client/affiliate/forged-admin access,
revoked admin membership, payload field pollution, bounded strings, invalid dates,
prices/phones, cross-client access, read receipts, concurrent requests/template
saves, stale versions and replay deduplication. Emulator tests provide local
verification; they do not establish deployed security or production readiness.

## Rollout and remaining gates

Use only demo-purvaphalguni emulators for development tests. Standard/native SDK
APIs match the repository's existing Firebase SDK and emulator; no live database
edition query or provisioning is performed. Deploying to a real database requires
separate instance/edition review and explicit owner authorization.

Before staging acceptance: review rules and backend hosting, explicitly reconcile
catalog pricing, define retention/deletion policy, test client/admin browser UX
and WhatsApp on actual devices, and test safe routing/auth refresh. Pagination,
appointment confirmation/scheduling and independent payment verification remain
future work. Studio PWA, Android installation, push/email and production release
remain later milestones, with explicit approval and cost review where required.
