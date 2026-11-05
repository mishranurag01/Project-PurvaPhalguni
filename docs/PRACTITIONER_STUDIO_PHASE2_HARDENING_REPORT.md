# Phase 2 hardening report — 2026-10-31

Branch: feature/practitioner-studio. Baseline: b474c8da360c07863da4f7a07547c316955c29c9.
The owner authorized this hardening increment and a feature-branch-only push.
No merge, deployment, provisioning, production Firebase mutation, pricing change,
Razorpay activation or paid-service activation is part of this work.

## Free confirmation design and behavior

Unpaid request creation still records pending_verification / payment pending.
The backend now freezes the validated catalog amount, currency, active tier,
source and server time in pricingSnapshot. Clients cannot submit this snapshot.

A legitimately free confirmation requires all of these inside one transaction:

- Frozen request amount is exactly ₹0 INR and its server-owned snapshot also
  records zero from publicCatalog/vision. Legacy zero records without that
  evidence require review/migration; there is no automatic rewrite.
- The same service is currently enabled, bookable and still has a consistent
  effective ₹0 INR catalog price. Medical-inclusive service locks remain in force.
- No payment claim or paymentVerification is present; payment is still pending.
- Client identity/eligibility and fresh per-request consent are valid, practitioner
  is eligible, and the selected future published slot meets the service duration.
- The shared practitioner lock and appointment query establish no conflict.

Confirmation sets paymentStatus to **not_required**, not paid, and records a
free_enabled_service confirmation basis, booking audit event and ordinary generic
confirmation notification. It does not create a bank credit, payment claim,
Razorpay verification, paymentMethod or payment-verified notification.

Paid quotes cannot use this path if the live catalog is later changed to zero.
They still require independent, single-use bank credit reconciliation matching
reference, amount, date, source account and allocation. Paid and free cases share
all consent, practitioner, slot-lock, version and idempotency checks. A free quote
that is repriced or disabled fails closed; accepting a changed quote needs a new
reviewed request, not a frontend override. No existing prices, locks or live
catalog records were changed to make tests pass.

Admin confirmation controls and WhatsApp eligibility understand the free basis.
The paid-reconciliation form is not offered for zero-price requests. Client labels
and the admin payment-pending filter distinguish free eligibility review from
actual pending paid-service reconciliation.

## Wizard usability and responsive implementation

Replaced the previous misleading demonstration form with a smaller consistent
component, retaining the white/warm surfaces, navy type, gold accents, rounded
cards and existing MagneticButton styles.

- Eight input steps: service, optional practitioner preference, preferred UTC
  time, signed-in contact, birth details, optional intention, consent and review.
  The successful request receipt is separate, not a ninth editable step.
- No nonfunctional password field. Contact explicitly uses the current Firebase
  identity; a real Sign In / create-account route is provided before personal
  intake. Auth restoration updates the visible identity.
- Validation runs before advancing, and all earlier fields are revalidated on
  submission. Invalid review input returns to the relevant step with a focused
  error. Past/invalid dates, malformed phone numbers, missing coordinates, length
  bounds, missing sign-in and unchecked consent are handled before API submission.
  Backend validation remains authoritative.
- Empty catalogs render safely. Disabled services remain visibly locked, and
  service data is derived from current props so a changed lock is not stale state.
- Native form submission supports Enter, progress permits only returning to
  earlier steps, headings receive focus after transitions, and the error alert is
  focusable. Labels wrap controls; selection buttons expose pressed state.
- Narrow layouts use scrollable readable progress controls, minimum 44px inputs
  and actions, responsive grids, stacked actions and wrapping receipt references.
  Dates and time preferences explicitly say UTC/GMT; no fake availability or
  automatic birth-coordinate/timezone resolution is claimed.
- Unknown submission outcomes retain the exact payload/key and original account
  in memory. Editing is frozen while retrying an uncertain outcome; retries do not
  silently change details or move the request to another signed-in account.
  Definitive validation failures permit correction. No private form is custom-
  persisted in localStorage. Cross-reload recovery remains a later design task.

A fictional offline fixture was built outside the repository, but the available
computer-use tool reported **No browser is available**. No mobile screenshot,
pixel/overflow measurement or real browser interaction pass is claimed. Pure
validation regressions and real React server-render checks passed; 320/375/768px
browser/device acceptance remains an explicit pre-staging limitation.

## Consent and access-control audit/corrections

The prior client consent toggle only updated PracticeStore. It now writes the
signed-in client's Firestore profile and listens for committed server state. It
reports saving, unavailable/offline and permission errors rather than claiming an
unsaved withdrawal. The profile mirror used by the client UI follows that state.

Rules now accept null-safe immutable affiliate assignment comparisons, so an
unassigned client can update their own consent. Consent changes require canonical
boolean state, consentUpdatedAt=request.time, and lastConsentWithdrawalAt=request.time
on withdrawal. Regrant must preserve the withdrawal marker. Role/assignment
changes, deleting/backdating history, cross-user updates and untrusted audit
markers at profile creation remain denied. The ordinary profile schema remains
bounded and validated on create and update.

Confirmation compares per-request agreedAt against the last withdrawal and the
profile creation time (when present). Regrant cannot revive old request consent,
and recreating a profile cannot revive snapshots from before its creation.
New requests require active account consent as well as their explicit consent
statements. Both paid and free confirmation transactions reread that profile.
Withdrawal acknowledged before a confirmation commits therefore invalidates the
older snapshot; transactions can still legitimately serialize confirmation before
an arriving withdrawal. This does not auto-cancel an already confirmed appointment.

Assigned affiliate booking reads require current affiliate role/status and client
consent. Clinical summary/note assignment checks also require current consent.
Owner/admin booking reads retain their existing scope. Affiliate booking list
queries must constrain **both affiliateId and clientId**: Firestore rules do not
filter unauthorized records. An unconstrained multi-client assignment query is
intentionally denied. The current persistent affiliate feed is not migrated by
this task; this query contract must be used in any future implementation.

Manual UPI review retained its private bank evidence boundary, immutable import
provenance, one-credit allocation, audit snapshots and conflict/idempotency guards.
No simple status flag, screenshot or ordinary admin browser write substitutes for
bank reconciliation. Default-deny private collection rules remain in place.
[Machine-readable review](./PRACTITIONER_STUDIO_SECURITY_REVIEW.json) records fixed
findings and remaining operational risks. These are prototype rules requiring
independent review; emulator success is not production security certification.

## Tests executed

| Command / run | Actual result |
| --- | --- |
| Baseline npm run lint, npm run build, npm run test:all | Passed: 112 application/API + 67 rules tests |
| First expanded run | 117 application/API passed; 68 rules passed, 1 failed because the affiliate test expected an unscoped consent-dependent collection query to succeed |
| Corrected query regression | Scoped query succeeds; broader query is explicitly tested as denied |
| Full hardening suite including render and free-overlap regressions | 119 application/API + 69 rules = 188 passed, zero failures/skips |
| npm run lint | Passed |
| npm run build | Passed; existing non-blocking >500 kB chunk warning |
| git diff --check | Passed |

Tests include real emulator API request creation, frozen-zero provenance, rejected
client quote injection, free/paid repricing boundaries, disabled services, zero-
price payment-claim refusal, free confirmation replay, no fabricated payment event,
free slot overlap, bank credit reuse/races, paid overlap/races, current consent,
withdrawal/regrant history, private access rules, unassigned client updates,
forbidden history deletion/backdating/escalation, wizard validation and React
render/empty-state regressions. No live bank or production data was used.

Build and full-suite verification logs for publication are stored locally under
/tmp/studio-hardening-build-publish.log and /tmp/studio-hardening-tests-publish.log.
They are not repository artifacts. Formatting used pinned Prettier via npx; no
new project dependency or lockfile change was introduced.

## Staging plan, risks and approval decisions

[Staging deployment plan](./PRACTITIONER_STUDIO_STAGING_PLAN.md) is documentation
only. It proposes a narrowly allowlisted same-origin Pages proxy to an isolated
Node backend, with separate staging Firebase identities/data and no production
configuration reuse. It explicitly documents that the existing raw-TypeScript
start command/legacy API entry needs a reviewed staging runtime entry first.

Cloud Run is a billing-gated proposal, not free-hosting approval. Emulators remain
the verified zero-cloud-spend option. The plan cites official Pages, Cloud Run and
Firebase documentation for request billing, scale-to-zero, operation costs and
alerts-versus-spend-cap behavior. No cloud command was executed to provision it.

Owner decisions still required: host/project/edition/region, billing and budget,
proxy/domain/IAM configuration, real bank-export ingestion and trusted operator,
retention/abuse controls and legacy migrations, post-confirmation withdrawal and
reversal handling, refunds/rescheduling policy, browser/device acceptance and any
staging deployment. Production release remains a separate approval.

Remaining risks: no actual browser/mobile visual pass; no real bank-source
verification or automatic reversal monitor; legacy zero bookings lack new quote
provenance; legacy profiles with extra fields may need schema migration before
client writes; no cross-reload request recovery; bounded history/listener scaling;
pre-existing non-booking prototype modules; and no retroactive erasure of already
read client data by access-rule revocation.

## Changed files

- src/server/bookingRequests.ts, bookingValidation.ts: server-owned quote snapshot,
  active account consent and safe bookable-service metadata lookup.
- src/server/bookingConfirmation.ts, consentEligibility.ts: free basis and shared
  paid/free consent/slot guards.
- src/types/practice.ts: frozen quote, confirmation basis and not_required status.
- src/shared/bookingWizard.ts: shared testable wizard steps/validation.
- src/components/public/BookingWizard.tsx, src/App.tsx: request wizard and real
  sign-in navigation.
- src/services/studio/clientConsent.ts, src/components/client/ClientPortal.tsx:
  persisted consent, committed-state subscription and truthful payment labels.
- src/components/admin/{AdminPortal,StudioManagementPanel,ManualUpiReconciliationPanel}.tsx:
  free-request filtering/confirmation labels and eligible manual message drafts.
- firestore.rules: consent timestamps, ownership and consent-scoped affiliate reads.
- src/tests/{bookingWizard,studioApi,firestoreRules}.test.ts and package.json:
  expanded complete regression suite.
- docs/PRACTITIONER_STUDIO_STAGING_PLAN.md,
  docs/PRACTITIONER_STUDIO_SECURITY_REVIEW.json and this report: deployment plan,
  audit and verification handoff.

## Publication and secret review

Only the explicit hardening paths are staged and pushed to feature/practitioner-studio.
The unrelated untracked .aws entry is left untouched and excluded. No .env,
service-account key, bank statement, development log or offline UI fixture is
included. A staged-content credential-pattern scan is performed before commit;
its result is reported with the final commit SHA. This scan is a check for likely
credentials, not a substitute for the independent audit. Pricing controls, the
six-service animation, production Firebase config and Razorpay implementation
files are not edited. Protected remote branch SHAs are checked before/after the
feature-only push. The final commit SHA is returned in the completion message.
