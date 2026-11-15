# Booking payments: manual UPI and disabled gateway foundation

## Audit and prerequisites

Work is confined to `fix/booking-ui-ux` in `/home/anurag/Project-PurvaPhalguni`. No production configuration, bank evidence, branch merge, push or deployment is authorized by this implementation.

Existing components retained:

- `bookingRequests.ts`: Firebase-authorized, authoritative catalog pricing, verified-email intake, atomic request creation, per-account quota, equivalent-request replay, idempotency keys and audit.
- `manualReconciliation.ts`: transaction-time admin membership, expected booking version, immutable operation replay guards, matching settled bank credits and atomic credit allocation. Customer references remain claims.
- `bankStatementImport.ts`: trusted offline bank ledger import with provenance and duplicate-row/reference guards. The existing demonstration CLI deliberately refuses production databases.
- `paymentReceipt.ts` and `PaymentReceiptActions.tsx`: owner-scoped, evidence-rechecked official PDF/print receipts with stable receipt number and immutable business snapshot. Pending, free, refunded and unsupported paid records do not qualify. Appointment confirmation remains separate.
- Firestore rules deny browser writes to bookings and default-deny payment/ledger infrastructure collections, including administrators using browser SDKs. No rule permissions were broadened.
- Existing Razorpay prototype/signature helpers remain disabled and outside both new payment modules. They are not a payment authority.

The existing Google Pay image is `public/vision-astrology-9-upi.svg`, containing an embedded PNG QR. Automated decoding yields:

```
upi://pay?pa=mishranurag01@okicici&pn=Anurag%20Mishra&am=9.00&cu=INR&aid=uGICAgIC3_qyaDw
```

The amount is fixed at **₹9.00**. SVG SHA-256: `605ab2262d1c9e052e0f2ddfc7f7709f56a1aaad798e9dcf8c386cc902b76ee2`. The user approved this destination for private configuration. The implementation does not silently activate it: `BOOKING_UPI_ID` and `BOOKING_UPI_MERCHANT_NAME` must be supplied on the backend. The static QR is available only for an exact ₹9 INR quote, exact configured payee/name match, and the audited asset bytes. It has no per-booking reference; independent UTR/bank matching is still mandatory. Other prices never receive this QR.

Required server configuration:

| Variable | Requirement |
| --- | --- |
| `STUDIO_BACKEND_ENABLED` | `true` in an explicitly authorized environment; defaults false |
| `BOOKING_UPI_ID` | Privately configure the approved receiving UPI ID |
| `BOOKING_UPI_MERCHANT_NAME` | Actual payee name; must match the audited name for the existing QR |
| `STUDIO_UPI_ACCOUNT_IDS` | Existing receiving-account aliases accepted for independent bank reconciliation |
| `RECEIPT_BUSINESS_NAME` | Truthful legal/business identity |
| `RECEIPT_BUSINESS_ADDRESS` | Real business address |
| `RECEIPT_TAX_DETAILS` | Reviewed tax details or truthful non-applicability statement |
| `RECEIPT_FONT_PATH` | Optional licensed Unicode font; necessary for non-ASCII PDF content |
| `FIREBASE_PROJECT_ID` | Intended Firebase project, matching the existing server identity |
| Firebase Admin identity | Existing server-only ADC/secret configuration; never a frontend variable |

No merchant credentials, business address or tax identity were invented. Missing merchant configuration keeps the booking recoverable and disables payment launch. Missing business configuration does not undo a genuinely verified payment, but leaves official receipt controls unavailable with an accurate explanation.

## Six-stage customer workflow

1. Service.
2. Preferred Date & Time, retaining IST preference handling.
3. Account & Contact, retaining mutually exclusive registration/sign-in and optional authenticated phone.
4. Consultation Details & Consent, containing the existing review, disclosures, required consent and conditional email verification. Saving creates the durable booking and server price snapshot before payment.
5. Payment, using server-authoritative INR paise, booking/payment references, service description, exact-matching QR, copied UPI ID, optional UPI app launch, customer UTR claim and explicit recovery states.
6. Read-only Receipt / Confirmation. Pending claims receive an acknowledgement, never a paid receipt. Verified evidence enables the existing backend PDF/print actions. Free quotes use a ₹0 acknowledgement with no fictitious payment transaction.

The scoped interface uses matte black and `#D9A87B` accents. Forms, messages, focus states and mobile layouts retain readable contrast, 44px+ primary touch targets and reduced-motion support. The tracker has six compact indicators; payment mode does not add a second tracker.

Only the opaque booking reference and a pending submission idempotency key are persisted in UID-scoped browser storage. Consultation/birth data, phone, email, passwords and tokens are not persisted by this flow. Before an intake network call, the client can compute the same opaque request identifier as the existing server. After refresh, Firebase sign-in restores the reference and fetches the authorized server record. Preallocated intake references are resolved through the existing server idempotency mapping before owner authorization, including equivalent-request replays. If creation never completed, the customer can re-enter details using the saved submission key. Successful creation removes the pending key. The client portal exposes an owner-scoped recovery link (`?booking=<opaque-reference>`), which opens the same wizard and requests sign-in when necessary. Saved requests are also listed through an owner-only recovery endpoint; the bounded list returns at most 100 records, while direct reference recovery works independently of that list.

UPI parameters use `URLSearchParams`: `pa`, `pn`, `am`, `cu=INR`, `tr`, `tn`. A stable, server-bound 34-character alphanumeric payment reference fits the URI reference field; the full booking ID remains the primary application reference. The note is bounded below 50 characters. These fields follow the [NPCI UPI linking specification](https://www.labnol.org/files/linking.pdf); bank-specific acceptance and app policies still require real-device testing. No PSP transaction ID, merchant category, signature or success callback is fabricated. App enumeration is not attempted. An app launch, cancellation, browser focus/visibility event, QR scan or submitted UTR never changes payment status to paid.

## Part A architecture and security

`src/server/payments/manual/` owns merchant configuration, audited QR selection, owner-scoped state, initiation and unverified claims. `src/components/public/payments/BookingPaymentFlow.tsx` owns the payment/acknowledgement presentation; `src/services/studio/customerPayments.ts` owns authenticated browser requests.

| Endpoint | Behavior |
| --- | --- |
| `GET /api/bookings/payment-requests` | Active client account's minimal saved request list |
| `GET /api/bookings/:id/payment` | Fresh identity, current owner/profile, trusted quote and payment state |
| `POST /api/bookings/:id/payment/initiate` | Empty body only; stable server-created attempt bound to owner, booking, amount, currency, merchant and reference |
| `POST /api/bookings/:id/payment/claim` | Reference, bank date, expected version and operation ID only; server supplies amount/currency |
| Existing Studio manual-UPI route | Admin-only record, reject or independently reconcile a pending claim |
| Existing payment-receipt route | Revalidates current owner and reconciled bank evidence before each PDF/print response |

New attempts, short-reference bindings and customer reference-use guards are server-only Firestore collections. The edge/Node staging allowlist includes only the exact new GET/POST paths. Customer claims cannot invoke reconciliation, write bank evidence, select an amount, mark a payment paid, or confirm an appointment. Admin rejection requires an authorized transaction and notes and keeps the booking unpaid. A rejected customer claim can be corrected with a new operation ID/version; all prior candidates remain audited. An admin-recorded claim is not overwritten by a customer.

The payment window is seven elapsed days from the persisted booking creation time. Expired instructions cannot launch a payment. An already-paid customer with an existing attempt can still report a reference after expiry for independent review. A pending claim remains pending rather than expiring into a prompt to pay again. Bank payment date validation uses the Indian calendar date. Free, ready, unconfigured, pending, rejected, expired, independently verified, closed, refunded and evidence-review states are explicit. Network errors are retryable with the same booking/operation; no new booking is created by initiation, status checks, claim retries or receipts.

The existing bank import must be performed by a trusted operator using independently obtained bank evidence. Claim/reference uniqueness is not bank proof. The bank ledger's settled credit, exact amount/reference/date/currency, configured receiving account, one-booking allocation and receipt protections remain the final authority. No automatic bank feed, real bank import, refund workflow or production operator process is introduced.

## Part B architecture (disabled)

`src/server/payments/gateway/` is independent of manual UPI:

- `contracts.ts`: checkout creation, payment initiation, provider references, status lookup, server verification, raw-body signature validation, verified webhook events, idempotent processing, refund requests/status, failure and cancellation contracts.
- `disabled.ts`: the only factory result is an unconfigured adapter. Signatures fail; checkout, verification and refunds fail closed. An environment flag cannot activate a provider. No gateway checkout is advertised to customers.
- `webhooks.ts`: refuses disabled/unsigned events, checks raw-body digest and event identity, loads the server-created checkout binding, requires independent captured-payment evidence and compares booking, attempt, owner, amount, currency, idempotency key and provider references.
- `firestoreWebhookStore.ts`: atomic event/payload replay guards, valid attempt transitions and provider-payment binding. It can record verified gateway capture infrastructure only; it never sets booking payment status or issues a receipt.

There is no public gateway/webhook/refund endpoint and no live provider implementation. Future integration replaces the adapter factory and supplies reviewed server checkout-session creation, raw-body webhook routing and receipt evidence projection. The same payment page/booking ID/receipt schema can be retained; only its active payment-method panel and verified-evidence adapter need wiring. Provider capture/refund/receipt integration and activation require separate sandbox acceptance and explicit authorization. Manual UPI remains the only customer payment method until then. No successful production gateway transaction is simulated.

## Verification

The focused final regression run passed 66 tests covering payment, wizard, validation, receipts, headers, staging ingress and the existing Studio API. Further final check results and screenshot paths follow below. Emulator payments and business details are explicitly fictional test fixtures, not live financial records. The default emulator ports were occupied, so payment QA uses isolated loopback ports 18080/19099 without stopping existing services.

The TypeScript configuration now excludes generated `dist`, `studio/dist`, `.wrangler`, attachment/cache and temporary browser-fixture output from the source check. Source/test checking remains enabled. Earlier overlapping checks had scanned generated JavaScript bundles and caused severe memory pressure; those runs were stopped and a single bounded source check passed. The optional broad suite was interrupted after host-induced deadlines and metadata-probe delays; affected relevant tests were rerun successfully in the focused run. No failing broad run is represented as a clean full-suite pass.


### Final results

- Source lint/type-check: passed with `GOMEMLIMIT=384MiB GOGC=50 GOMAXPROCS=2 npm run lint` after excluding generated artifacts.
- Public and administration builds: `npm run build:admin` passed; the final public build after presentation QA also passed. Existing runtime font-path, config-loader migration and large-chunk warnings remain.
- Focused unit/API/regression checks: **66 passed, 0 failed**. Security checks: **53 passed, 0 failed**. Firestore rules: **121 passed, 0 failed**. **240 checks passed in total**, without counting overlapping earlier runs twice.
- Chromium passed at **375, 768, 1024, 1440 and 1920px**: all six stages, exclusive authentication modes, matching ₹9 QR, server price overriding a stale browser price, safe UPI fallback messaging, reference-only URL recovery with storage cleared, pending-claim recovery after page reload, no duplicate booking, no horizontal overflow, read-only acknowledgement, independently verified receipt, actual PDF download and isolated print invocation. The booking remained `pending_verification` after payment reconciliation. The printed document omits private consultation details.
- The browser harness now follows the current combined date/time summary, responsive laptop proportions, birth-time dialog and real India location directory. It explicitly passes isolated loopback emulator hosts into its compiled browser fixture and selects the festive pricing tier consistently with the ₹9 server quote. Earlier stale-fixture/port/pricing attempts are not counted as passing runs.
- Final screenshots were visually inspected for desktop/mobile payment and verified receipt states. The mobile payment summary collapses; verified states clear obsolete pending notices and label the verified transaction and amount paid accurately.

Artifacts are local: `/tmp/booking-wizard-browser/`. Payment examples: `375-payment.png`, `1440-payment.png`, `375-payment-pending.png`, `1440-request-received.png`, `1440-receipt-verified.png`, `verified-emulator-receipt.pdf`, `receipt-print.pdf`. The gallery is `PAYMENT_REVIEW.md`. Logs: `/tmp/payment-final-verification.log`, `/tmp/payment-browser-final.log`, `/tmp/payment-lint-final.log`, `/tmp/payment-build.log`, `/tmp/payment-build-public-final.log`.

Remaining manual steps before live use: privately configure the approved merchant destination, actual receipt business/address/tax values, allowlisted receiving-account aliases, intended Firebase/server environment and authorized domains/origins; establish the trusted real-bank export/import operating procedure; test actual UPI app launches/cancellations and merchant acceptance on intended phones; physically print a receipt and verify Unicode fonts where needed. Headless tests prevented real UPI app launches and instrumented printing/email completion. No live bank credit, provider or money movement was tested. A complete repository-wide suite should be rerun in CI or on a less constrained host; the local broad attempt was interrupted after resource/metadata-probe timeouts, while the relevant affected checks passed in the focused rerun. Gateway activation, real provider/refund integration, merging and deployment remain separate authorized work.

### Changed files

- `.env.example`
- `deploy/staging/policy.ts`
- `docs/BOOKING_PAYMENT_PARTS_A_B.md`
- `docs/BOOKING_WIZARD_REDESIGN.md`
- `docs/PRACTITIONER_STUDIO_MANUAL_UPI.md`
- `docs/payment-integration-roadmap.md`
- `package-lock.json`
- `package.json`
- `scripts/testBookingWizardBrowser.ts`
- `src/App.tsx`
- `src/components/admin/ManualUpiReconciliationPanel.tsx`
- `src/components/client/ClientPortal.tsx`
- `src/components/public/BookingWizard.tsx`
- `src/components/public/booking.css`
- `src/components/public/payments/BookingPaymentFlow.tsx`
- `src/server/bookingRequests.ts`
- `src/server/manualReconciliation.ts`
- `src/server/payments/gateway/contracts.ts`
- `src/server/payments/gateway/disabled.ts`
- `src/server/payments/gateway/firestoreWebhookStore.ts`
- `src/server/payments/gateway/webhooks.ts`
- `src/server/payments/manual/customerPayments.ts`
- `src/server/payments/manual/merchant.ts`
- `src/server/payments/manual/routes.ts`
- `src/services/studio/customerPayments.ts`
- `src/shared/bookingPayment.ts`
- `src/shared/bookingWizard.ts`
- `src/tests/bookingPayment.test.ts`
- `src/tests/bookingWizard.test.ts`
- `src/tests/customerPayments.test.ts`
- `src/tests/firestoreRules.test.ts`
- `src/types/practice.ts`
- `tsconfig.json`
