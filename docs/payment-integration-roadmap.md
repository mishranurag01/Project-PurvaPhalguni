# Payment integration roadmap

## Current payment architecture

The active online payment implementation is the dedicated Cloudflare Worker
under `deploy/payments/`, using Cashfree hosted web checkout. The Worker owns
order creation, idempotency, provider verification, signed webhook validation
and atomic Firestore settlement. The Render application server remains
responsible for the existing booking APIs, manual UPI reconciliation and PDF
receipt rendering/delivery; payment verification itself does not depend on
Render being awake.

The test environment is:

- Website: `https://test.purvaphalguni.com`
- Cashfree: Sandbox only
- Worker: `https://purvaphalguni-payment-gateway.mishranurag01.workers.dev`
- Firebase project: `purvaphalguni092`

The Worker URL is available only after the Worker has been deployed and
configured. Keep `VITE_PAYMENT_GATEWAY_URL` empty until its health check
reports a configured sandbox environment.

## Required test coverage before accepting the integration

1. Signed-in booking owner can create or resume one idempotent Cashfree order.
2. The server derives the amount from the booking and published service catalog.
3. Cashfree checkout returns to the website with both the booking recovery
   reference and payment order reference, so the booking/payment screen reopens.
4. A redirect alone never marks a booking paid; the Worker independently checks
   Cashfree and signed webhooks are validated against the raw request body.
5. Duplicate, delayed, failed, cancelled, expired and out-of-order events do
   not create duplicate settlement or incorrect booking confirmation.
6. Firestore rules deny browser reads/writes to gateway orders, payment
   evidence, webhook events and quotas.
7. Receipts are issued only after verified settlement; a sleeping Render
   instance may delay PDF delivery but must not reverse or hide the payment
   verdict.

## Production is a separate release

Do not enable Cashfree production credentials on the test site. Production
requires the production domain, a production Worker configuration and secrets,
Cashfree merchant onboarding/domain approval, production webhook registration,
and a separate end-to-end release verification. The sandbox configuration
must never be promoted by merely changing one environment variable.

Manual UPI reconciliation remains available as a separately verified fallback.
A client-submitted UTR or screenshot is never proof of payment.
