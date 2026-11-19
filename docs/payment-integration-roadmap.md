# Payment integration roadmap

> Current payment extension: see [Booking Payment Parts A/B](BOOKING_PAYMENT_PARTS_A_B.md). It supersedes the earlier five-stage/no-customer-payment description below; historical validation results remain unchanged.


## Current mode: manual UPI verification

Booking requests must remain pending until an authorized administrator independently reconciles a bank/UPI transaction and confirms an available appointment slot. A client-supplied UTR or screenshot is untrusted. Store the verification decision, verifier identity, time, reference, amount and audit trail on a trusted backend; reject duplicate transaction references. Require recorded, valid consent. Do not allow browser clients to mark payments as paid or bookings as confirmed.

## Future mode: Razorpay

Implement a server-side provider adapter that creates orders from server-derived INR prices (in paise), stores provider order IDs against pending booking requests, verifies checkout signatures, independently checks captured payment status, verifies webhook signatures against the raw body, and processes webhook events idempotently. Reconcile amount, currency, order, payment and booking reference before confirmation. Secrets remain server-side only; never use VITE_ variables for secrets. Keep live Razorpay checkout disabled until merchant onboarding, secure persistence, consent checks, tests and deployment are ready.

## Before merging VISION into J.A.R.V.I.S

Audit unused code and dependencies, production bundle size, Firestore rules, payment and consent workflows, Shri Ram Shalaka authenticity and the six-service animation regression. Do not merge or deploy until the checks pass.
