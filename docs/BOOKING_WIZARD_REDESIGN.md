# Booking wizard implementation and remaining release work

> Current payment extension: see [Booking Payment Parts A/B](BOOKING_PAYMENT_PARTS_A_B.md). It supersedes the earlier five-stage/no-customer-payment description below; historical validation results remain unchanged.


This branch implements the five-stage public request interface. It is not a production release approval.

## Implemented

- Service → Preferred Date & Time → Account & Contact → Consultation Details → Consent & Final Review. Validation and first-error routing use the same five stages, including final consent validation.
- White/ivory forms, gold selection and input focus, desktop form/summary columns, sticky desktop summary, expandable mobile summary, keyboard-operable native controls and reduced-motion button support.
- Service prices, enabled states and medical-service locks are preserved. Practitioner selection is removed. Anurag Mishra is displayed as the sole practitioner.
- Optional server-only `BOOKING_SOLE_PRACTITIONER_ID` assigns the trusted practitioner profile when configured. The server checks its identifier, affiliate role, active status and name. Without configuration, records retain the existing safe `unassigned` state for administrative assignment. Client practitioner preference never grants identity or authorization. This does not change practitioner management.
- Whole-field native date-picker activation with keyboard fallback; IST preference labels, accurate conversion to UTC instants, legacy UTC compatibility, past-date/time validation, alternative-time and availability explanations.
- White inline registration/sign-in, password confirmation, existing Firebase password policy, password reset, existing consent-protected Google popup integration, sanitized 13-digit phone input and matching backend length policy.
- Verification remains conditional until final submission. Inline send/resend, 60-second cooldown, refresh, errors and disabled submission. Identity and token refresh happen before submission; backend looks up authoritative Firebase email verification. An emulator regression checks that a previously verified token cannot bypass a now-unverified account.
- Birth data/intention and consent/review are consolidated. The progressive summary reads current wizard state without persisting sensitive consultation data to browser storage. Back navigation preserves values.
- Existing backend ownership, account restrictions, consent, rate limits, idempotency, request/payment/appointment separation remain in place. No security rules were changed.

## Local emulator access

Prerequisites: Node compatible with repository packages, Java 21, Firebase CLI/emulator downloads, available loopback ports 8080/9099 and 3000. Remove service-account credential environment variables.

```sh
npm ci
npm run booking:local
```

Open the public app at `http://127.0.0.1:3000/Project-PurvaPhalguni/`. The runner sets demo-project and loopback emulator configuration in its process only, seeds profiles and starts the public Express/Vite app. It does not alter production Firebase configuration.

Disposable **emulator-only** accounts:

- `client@example.test` — verified.
- `unverified@example.test` — unverified.
- Both use `LocalClient2026!` only inside the guarded local Auth Emulator. Never provision these accounts or reuse their password in production.

The existing seed includes fictional birth data for test records. The booking form never substitutes these coordinates into customer input. Auth Emulator email actions appear in its terminal output. Registration can also create a fresh local account.

```sh
npm run lint
npx tsx --test src/tests/bookingWizard.test.ts src/tests/bookingValidation.test.ts src/tests/razorpayIntegration.test.ts
npm run test:all
npm ci --prefix tools/browser --ignore-scripts
npm exec --prefix tools/browser -- playwright install chromium
npm run test:booking:browser
npx --offline firebase-tools@14.23.0 emulators:exec --only auth,firestore --project demo-purvaphalguni "npx tsx scripts/testBookingWizardBrowser.ts --emulators"
npm run build
```

The default browser fixture blocks external origins and checks stages 1–3 and the isolated receipt print document. Pass `--emulators` under Firebase `emulators:exec` to additionally check real local registration, authorized client provisioning, unverified rejection, consent, verification refresh and final submission. It does not claim live identity-provider or payment testing. Screenshots are written to `/tmp/booking-wizard-browser/`. Native picker invocation is instrumented; the operating-system calendar UI still needs real-device acceptance testing.

## External configuration and unfinished acceptance items

### Firebase / Google

Retain Email/Password and Google provider enablement, authorized domains, appropriate email templates/action URLs, backend Admin SDK credentials and `STUDIO_BACKEND_ENABLED=true` in the intended environment. Enable the trusted sole-practitioner ID only after checking the actual profile. No live Firebase console configuration was inspected or changed.

Google popup cancellation preserves in-memory form values. Mobile **redirect** sign-in and secure draft restoration are not implemented; the current service uses popups. A redirect implementation requires a privacy-preserving draft design and profile provisioning after redirect. Do not store birth details, intentions or passwords in local/session storage as a shortcut.

### Apple

There is no Apple provider implementation in the repository, and enabled Firebase providers cannot be confirmed from client configuration. A disabled “Continue with Apple” button explicitly explains that Apple sign-in is unavailable. Required before implementation: Apple Developer membership, Sign in with Apple enabled App ID, Services ID for web, verified domain and return URL (`https://purvaphalguni092.firebaseapp.com/__/auth/handler` for the checked-in auth domain; use the isolated test-project domain when testing), Team ID, private key/key ID, and Firebase Apple provider configuration. Keep the private key server/provider-side. Integrate Firebase OAuth with account/privacy consent and authorized client profile provisioning; test private relay email and linking/collision handling.

### Payments and official receipts

The request flow collects no payment. The repository has administrator-only manual UPI reconciliation against imported bank records. Razorpay signature helpers exist, but `RAZORPAY_CHECKOUT_ENABLED` remains false. The unrelated prototype payment service remains outside this wizard and is not a payment verification authority.

Official payment receipts now have owner-authorized backend PDF/print endpoints and client portal actions for independently reconciled manual UPI payments. They recheck the booking, client profile, reconciled claim and bank credit in a transaction and persist an immutable business/payment snapshot and stable official number. Unpaid, zero-value, refunded, foreign-owned, unsupported gateway and incomplete records fail closed. Existing request acknowledgements remain separate. No zero-value paid receipt is issued.

Required server configuration: `RECEIPT_BUSINESS_NAME`, `RECEIPT_BUSINESS_ADDRESS`, and `RECEIPT_TAX_DETAILS` containing the actual legally reviewed business/tax information (including a truthful non-applicability statement where appropriate). Missing configuration returns 503 rather than inventing legal details. `RECEIPT_FONT_PATH` can select a licensed server-side Unicode font; use a font covering the customer languages and verify glyph rendering before release. Standard PDF fonts are used for ASCII data by default. PDF generation fails with a clear configuration error for non-ASCII customer/business details without a configured Unicode font; the UTF-8 print document remains available. The endpoint stores receipts in the server-only `paymentReceipts` collection; client rules remain deny-by-default.

The white A4 PDF and isolated HTML print document omit consultation data and carry: “This receipt confirms payment only. Appointment confirmation and the final allocated consultation time are communicated separately.” The present bank import supplies a date but no payment time, so the document explicitly states that time was not supplied and separately lists the real verification timestamp. No gateway reference is fabricated for UPI. Exact bank payment time and gateway references require evidence that actually provides them.

PDF actions download authenticated backend data through a temporary Blob URL. Print opens an isolated window from the customer’s click and writes only the escaped backend receipt document, preserving the existing frame security policy. Website navigation and interactive controls are absent from the print document. Browser URLs contain no bearer token or consultation data. Production issuance still requires legal/business configuration review and multilingual font acceptance.

Before live Razorpay: merchant onboarding; server-only API key/secret and webhook secret; server-derived orders; capture/API verification; raw-body signed webhooks; amount/currency/order/booking matching; unique transaction/event processing; refund handling; ownership tests and sandbox end-to-end verification. Payment verification must remain separate from appointment allocation.

## Deployment prerequisites

Complete the mobile redirect work and receipt configuration/acceptance, run full emulator/rules and authenticated browser acceptance, test real mobile date-picker/keyboard behavior and provider flows, configure business/payment/provider settings, review existing build warnings, and obtain deployment authorization. No merge, push or production deployment is performed by this task.

## Security dependency observation

`npm audit --omit=dev` reports one low-severity advisory for optional `fast-xml-parser@5.11.2` through the existing Firebase Admin / Google Cloud Storage chain (GHSA-474x-hrwr-fgx4). That exact version was already present in the base lockfile; PDFKit did not introduce it. No broad dependency update was applied as part of the booking redesign.

## Changed files

- `src/components/public/BookingWizard.tsx`: five-stage white interface, account/verification controls, progressive summary and receipt actions for verified replays.
- `src/components/public/PaymentReceiptActions.tsx`: authenticated PDF download and isolated print actions.
- `src/components/client/ClientPortal.tsx`: receipt actions after reconciled payment.
- `src/shared/bookingWizard.ts`: five-stage validation and final-consent routing.
- `src/domain/bookingValidation.ts`: IST conversion, legacy UTC support and matching phone length.
- `src/server/bookingRequests.ts`: trusted practitioner configuration and authenticated receipt routes.
- `src/server/paymentReceipt.ts`: payment-evidence checks, ownership, immutable receipt snapshot, A4 PDF and escaped print HTML.
- `deploy/staging/policy.ts`, `deploy/staging/proxy.ts`: exact receipt GET allowlist and bounded, marked PDF/HTML responses; other routes keep JSON-only behavior.
- `scripts/bookingLocalStack.ts`, `scripts/seedStudioEmulators.ts`: guarded demo configuration and verified/unverified accounts.
- `scripts/testBookingWizardBrowser.ts`: responsive, print and optional real-emulator authenticated browser checks.
- `src/tests/bookingWizard.test.ts`, `src/tests/bookingValidation.test.ts`, `src/tests/paymentReceipt.test.ts`: wizard policy, time conversion and receipt evidence/format/privacy coverage.
- `src/tests/studioApi.test.ts`: authoritative verification and owner-only paid receipt API assertions.
- `src/tests/staging.test.ts`, `src/tests/firestoreRules.test.ts`: receipt ingress and direct-client receipt collection denial.
- `src/tests/epsilonSecurity.test.ts`, `src/tests/apiRequestBudgets.test.ts`: verified-account fixtures matching authoritative Firebase checks.
- `package.json`, `package-lock.json`: local/browser commands, receipt tests, server-side PDFKit and its types.
- `docs/BOOKING_WIZARD_REDESIGN.md`: implementation, test access, configuration, security and remaining release requirements.

## Validation results (2026-11-15)

- `npm run lint`: passed after final implementation/formatting.
- `npm run build:admin`: public and administration builds passed. Existing warnings remain for the runtime public-font stylesheet path, Vite config-loader migration and large chunks.
- Main test suite: **368 passed, 0 failed** against Auth/Firestore emulators.
- Security suite after updating its authoritative-account mock: **53 passed, 0 failed**.
- Firestore rules suite: **121 passed, 0 failed**; production rules were not changed.
- Final focused booking/receipt/ingress suite: **23 passed, 0 failed**.
- Chromium at **375px and 1440px**: five stages, practitioner selection removal, date-picker invocation, time selection, live summary changes, password mismatch, phone filtering, back navigation and no horizontal overflow passed under reduced-motion settings.
- Authenticated emulator browser: registration and client profile provisioning, existing verified login on a mobile viewport, continuation while unverified, authoritative backend rejection, consultation details, consent, send/cooldown/verification refresh, final request creation, correct UTC storage and receipt locked before payment passed. Email completion was simulated with the Auth Emulator Admin SDK; no live inbox verification is claimed.
- Receipt browser: a **synthetic emulator-only** statement/claim was reconciled through the existing backend functions. Authenticated PDF download and actual print-action invocation passed; appointment status stayed pending. The downloaded PDF and separate browser print output each rendered as **one A4 page**, were visually inspected, and omitted the private consultation intention and birthplace. Browser print invocation was instrumented to avoid opening an OS print dialog; physical printing still requires device acceptance.
- Google popup acceptance was attempted in the headless emulator harness but no popup opened. Google provider authentication/cancellation is therefore **not claimed as verified**. No Apple or live payment-provider tests were performed.

Earlier attempts: sandbox network/IPC restrictions required permitted reruns; one Firestore startup timed out. The initial main-suite failures were cascading unverified legacy test fixtures; updating those fixtures produced the clean 368-test run. Two initial security-suite failures came from a mock missing `auth.getUser`; the corrected 53-test suite passed. The original monolithic `test:all` invocation therefore did not itself complete green; its main, security and rules constituents were validated successfully in the reported runs. Temporary Vite dev-harness timeouts were resolved by compiling the isolated browser fixture. A native `maxLength` expectation was corrected without changing phone validation.

Preview/test artifacts are local only: `/tmp/booking-wizard-browser/375.png`, `/tmp/booking-wizard-browser/1440.png`, `/tmp/booking-wizard-browser/authenticated-request.png`, `/tmp/booking-wizard-browser/verified-emulator-receipt.pdf`, `/tmp/booking-wizard-browser/receipt-print.pdf`. Synthetic receipt documents are labelled for QA and are not valid financial records.


## AIDesigner reference implementation (2026-11-15)

The second supplied desktop reference and the supplied mobile reference guide the implemented React interface. Editor controls, portraits, watermarks, duplicate headings and duplicate trackers are excluded.

- `src/components/public/booking.css` defines scoped white/ivory/charcoal/champagne surfaces, a 1360px outer maximum (1296px content), a 68:32 desktop form/summary ratio, 32px gutter, 30px progress circles, 9px service/summary radii and 48px white inputs. Desktop summary stays alongside every stage; smaller screens use one column and a native expandable summary. Sticky summary is restricted to tall desktop viewports and can scroll internally.
- `src/components/public/BookingWizard.tsx` retains the existing five-stage validation, Firebase account flows, IST conversion, submission/idempotency and receipt authorization calls. Registration and sign-in replace one another; only authenticated contact state contains the registered email and optional phone. Passwords clear on mode change and authentication. Apple is explicitly disabled, with requirements above; there is no fabricated provider flow.
- Service availability, prices and durations come from the existing catalog and lock policy. Unless a valid service was preselected, the wizard starts with no selection and the requested summary empty state. Practitioner identity uses an AM monogram, with no invented portrait.
- Birth city and country have separate fields. Their combined value uses the existing server `birthDetails.city` contract, retaining its 120-character validation and avoiding a database migration. Local birth time remains distinct from preferred appointment time in IST. Coordinates still require customer input; no geocoder or timezone is fabricated.
- Review now includes birth information, coordinates and intention, with edit controls returning to each prior stage. Summary values update directly from current form state, including wrapped long intentions; secrets never enter it.
- `src/App.tsx` scopes the existing public header to the booking palette. `src/index.css` imports the scoped stylesheet; other public pages retain their existing visual styling. All payment/receipt backend code and the zero-value acknowledgement behavior remain unchanged.
- `scripts/testBookingWizardBrowser.ts` now checks 375, 768, 1024, 1440 and 1920px, both account modes, absent duplicate contacts, disabled Apple state, desktop column alignment, progressive values and overflow. Emulator mode captures authenticated contact, details, review and acknowledgement at each width and retains the existing real local submission and bank-reconciled receipt checks.

### Follow-up verification results

- `GOMAXPROCS=2 npm run lint`: passed (the repository lint command is TypeScript checking).
- `npm run build`: passed. Existing runtime font-path, config-loader migration and large-chunk warnings remain.
- Main application suite: **368 passed, 0 failed**; security suite: **53 passed, 0 failed**; Firestore rules: **121 passed, 0 failed**. Total: **542 passed**. No security rules or payment backend files changed.
- Focused booking, validation, receipt and Razorpay boundary suite: **19 passed, 0 failed** (overlaps the full suite).
- Chromium: **375, 768, 1024, 1440 and 1920px** passed. Checks cover a single progress tracker and service heading, four unavailable services, desktop column alignment/proportions, date-picker invocation, selected time/summary updates, back navigation, password mismatch, exclusive registration/sign-in views, one unauthenticated email field, no unauthenticated phone, disabled Apple and no horizontal overflow.
- Authenticated emulator browser: registration and client provisioning; optional phone filtering; unverified backend rejection; consultation details and a long unbroken intention; consent; verification send/cooldown/refresh; final unpaid request; correct IST-to-UTC storage; locked receipt before payment; verified-account sign-in on mobile. Contact, details, review and acknowledgement were checked and captured at all five widths.
- Receipt browser: synthetic bank credit and claim reconciled through the existing backend; authenticated PDF download and isolated print invocation passed; appointment remained pending. These are fictional local QA records, not real payments. The receipt document omits private consultation data and explicitly separates payment from appointment confirmation.
- Visually inspected final desktop service/review, mobile registration/details, and receipt document captures. Screenshot gallery: `/tmp/booking-wizard-browser/README.md`; files use `<width>-<stage>.png` (for example `1440-service.png`, `375-register.png`, `1440-review.png`). Receipt captures: `receipt-document.png`, `verified-receipt-actions.png`; PDFs: `receipt-print.pdf`, `verified-emulator-receipt.pdf`.
- Logs: `/tmp/booking-ui-verification.log`, `/tmp/booking-ui-focused.log`, `/tmp/booking-ui-build.log`, `/tmp/booking-ui-lint.log`. Firebase CLI startup initially exceeded its 60-second Firestore deadline; the successful final run started the same official Auth and Firestore emulator implementations directly in a guarded, loopback-only temporary runner with a bounded JVM heap. No production credentials or settings were changed. Native TypeScript parallelism was bounded for this 4GB host.

Remaining external acceptance: live Google provider/cancellation behavior, Apple provider configuration and integration, real-device native date-picker behavior and physical printing. OS picker/print invocation was instrumented in Chromium; Auth Emulator Admin SDK simulated email completion. Existing mobile redirect and production receipt/legal/font configuration prerequisites above still apply. No live provider, payment, push, merge or deployment is claimed.

Changed files in this follow-up: `src/App.tsx`, `src/components/public/BookingWizard.tsx`, new `src/components/public/booking.css`, `src/index.css`, `scripts/testBookingWizardBrowser.ts`, and this document. Screenshot artifacts and logs remain local QA output, outside the commit.
