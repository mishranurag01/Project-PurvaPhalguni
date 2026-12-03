# Payment gateway Worker

Dedicated Cloudflare Worker owning the complete payment-critical path, so a
sleeping application server can never interrupt a customer's payment. The
application server keeps only the manual UPI reconciliation flow.

## Why a separate Worker

- The provider checkout, independent verification, signed webhooks, receipts
  and booking confirmation no longer depend on the main API being awake.
- The Worker has its own route, its own secrets and a small CPU budget, so a
  dropped main-server request cannot strand a payment.

## Routes

| Route | Method | Purpose |
| --- | --- | --- |
| `/v1/payment-sessions` | POST | Create (or reuse) one payment attempt for the signed-in owner. Body: `{bookingId}`. Requires `Authorization: Bearer <Firebase ID token>` and `Idempotency-Key`. |
| `/v1/payment-sessions/{orderId}` | GET | Read the stored attempt for its owner. Never confirms anything. |
| `/v1/payment-sessions/{orderId}/verify` | POST | Independently fetch the provider state and settle atomically. Empty JSON body only. |
| `/v1/payment-webhooks` | POST | Signed provider webhook. Raw body signature checked before parsing. |
| `/healthz` | GET | Liveness and configured environment/protocol name. |

## Trust boundaries

- The browser supplies only a booking id and an idempotency key. Amount,
  currency, status, provider references and verification results are always
  server-derived.
- Amounts come from `bookings/{id}.amount` after re-checking
  `publicCatalog/vision` through `requestPrice` (same rule as booking intake).
- Settlement happens in one Firestore transaction: order, booking, payment
  evidence and webhook event commit together, guarded by update-time
  preconditions and existence preconditions.
- Booking confirmation (`src/server/bookingConfirmation.ts`) re-reads the paid
  order document before confirming an appointment. A redirect alone can never
  confirm a booking.
- Receipts project the Worker-written order document; they are never built from
  browser claims.
- Receipt responsibility split: the Payment Gateway Worker owns online payment
  initiation, independent verification and settlement. Signed PDF receipt
  rendering and ordinary receipt delivery stay on the Render backend
  (`src/server/paymentReceipt.ts`). If Render is sleeping, PDF delivery can be
  delayed; the payment itself is already settled securely in Firestore and must
  never be treated as unpaid merely because the PDF is not available yet.

## Firestore access

The Worker uses the Firestore REST API with a service-account JWT signed by Web
Crypto (`deploy/payments/firestore.ts`). The access token is cached in Worker
memory until shortly before expiry. Updates use field masks, so a payment write
cannot replace unrelated booking fields.

Transactional reads go through `documents:batchGet` with the transaction id.
The REST `documents.get` accepts a `transaction` query parameter on paper, but
the Firestore emulator (1.22.0) never answers such a request, which stalled
every transaction in the integration tests; `:batchGet` is the documented
transactional read and behaves identically against the real service.

Collections (rules deny all client access):

- `paymentGatewayOrders/{orderId}`
- `paymentGatewayPayments/{providerReference}`
- `paymentGatewayEvents/{eventId}`
- `paymentQuota/{user|ip}_{date}`

## Limits and quotas

Per UTC day, per user and per client IP, plus a short cooldown between new
attempts. Defaults are conservative and configurable by var:

| Var | Default | Meaning |
| --- | --- | --- |
| `PAYMENT_GATEWAY_USER_DAILY_LIMIT` | 5 | New attempts per user per day |
| `PAYMENT_GATEWAY_IP_DAILY_LIMIT` | 20 | New attempts per IP per day (secondary control) |
| `PAYMENT_GATEWAY_COOLDOWN_SECONDS` | 15 | Minimum gap between new attempts |
| `PAYMENT_GATEWAY_ORDER_TTL_MINUTES` | 30 | Local attempt lifetime |
| `PAYMENT_GATEWAY_MAX_AMOUNT_PAISE` | 10000000 | Above this, admin assistance is required |

Quotas are enforced inside the same reservation transaction that creates the
order, so parallel requests cannot exceed them.

## Configuration

The gateway talks to Cashfree ([`deploy/payments/provider/cashfree.ts`](../deploy/payments/provider/cashfree.ts)):
`PAYMENT_GATEWAY_API_ORIGIN` is the bare host (`https://sandbox.cashfree.com`
or `https://api.cashfree.com`) and the provider appends Cashfree's `/pg` base
path itself. Any other host is rejected. The `x-api-version` header defaults to
`2025-01-01` (Cashfree still serves it alongside `2026-01-01`).

Vars (non-secret): `PAYMENT_GATEWAY_MODE` (`sandbox` or `production`),
`PAYMENT_GATEWAY_API_ORIGIN`, `PAYMENT_GATEWAY_PUBLIC_ORIGIN` (this Worker's
own https origin, used for the checkout hand-off page),
`PAYMENT_GATEWAY_API_VERSION` (optional, `YYYY-MM-DD`, defaults to
`2025-01-01`), `PAYMENT_GATEWAY_KEY_ID`, `PAYMENT_GATEWAY_RETURN_URL`,
`PAYMENT_GATEWAY_ALLOWED_ORIGINS` (exact https origins), `FIREBASE_PROJECT_ID`,
`FIREBASE_CLIENT_EMAIL`, plus the limit vars.

Secrets (set with `wrangler secret put`, never committed):
`PAYMENT_GATEWAY_KEY_SECRET`, `PAYMENT_GATEWAY_WEBHOOK_SECRET` (optional; falls
back to the key secret, which is what Cashfree signs with), `FIREBASE_PRIVATE_KEY`.

Fail-closed rules: the config is rejected (503) when the mode is missing,
origins are not exact https origins, a sandbox points at the live provider host,
`PAYMENT_GATEWAY_API_VERSION` is malformed, or production is used without
`PAYMENT_GATEWAY_LIVE_ACK=enabled`. The handler cache key is a SHA-256
fingerprint of the whole config including `FIREBASE_PRIVATE_KEY`, so rotating
any secret builds a fresh client instead of reusing a stale one.

## Deploy sandbox Worker (after secrets are configured)

```bash
npm run build:payment-gateway      # writes build/payment-gateway, no routes
cd build/payment-gateway
npx wrangler deploy                 # only after owner approval and secrets set
```

The test build exposes the Worker on the account's `workers.dev` hostname and
keeps `preview_urls: false`. For the connected account, the test endpoint is
`https://purvaphalguni-payment-gateway.mishranurag01.workers.dev`. The
`purvaphalguni.com` zone is not attached to the currently connected Cloudflare
account, so a branded `payments-test.purvaphalguni.com` custom domain cannot be
created from that account yet. The generated config remains sandbox-only.
Do not set `VITE_PAYMENT_GATEWAY_URL` until the Worker is deployed and its
`/healthz` endpoint reports a configured sandbox environment.

The generated config supplies the safe, non-secret sandbox endpoint, return
origin, exact CORS allowlist, API version and Firebase project ID. Before
deployment, add these values in Wrangler/Cloudflare as appropriate:

- Variable `PAYMENT_GATEWAY_KEY_ID`: Cashfree sandbox App ID.
- Variable `FIREBASE_CLIENT_EMAIL`: service-account client email for the same
  Firebase project used by the test website.
- Encrypted secret `PAYMENT_GATEWAY_KEY_SECRET`: Cashfree sandbox Secret Key.
- Encrypted secret `FIREBASE_PRIVATE_KEY`: matching Firebase service-account
  private key. Store it as a Worker secret, not a Pages variable.
- Optional encrypted secret `PAYMENT_GATEWAY_WEBHOOK_SECRET`: only if Cashfree
  provides a separate webhook signing secret; otherwise it falls back to the
  Cashfree Secret Key.

After setting those values, deploy the generated artifact and confirm
`/healthz` reports a configured sandbox environment. Register three Cashfree
Payment Gateway webhook entries at
`https://purvaphalguni-payment-gateway.mishranurag01.workers.dev/v1/payment-webhooks`:
`SUCCESS_PAYMENT`, `FAILED_PAYMENT` and `USER_DROPPED_PAYMENT`, each using
API version `2025-01-01` and the default retry policy. Then set the website build variable
`VITE_PAYMENT_GATEWAY_URL=https://purvaphalguni-payment-gateway.mishranurag01.workers.dev`.
The browser URL is public and contains no credential material.

## Worker runtime limits

The Worker targets the Workers free-plan 10 ms CPU ceiling by caching the
service-account token and JWK set in isolate memory, doing one RSA verification
per request and one HMAC verification per webhook.

Local Node measurements of those two steps (`npx tsx scripts/measurePaymentWorker.ts`,
2026-11-29):

```
Firebase ID token verify (JWK cached): cpu 221.5 µs/op, wall 156.5 µs/op
Webhook HMAC verify + parse: cpu 77.1 µs/op, wall 53.6 µs/op
Service-account JWT sign (token cached after first): cpu 0.8 µs/op, wall 0.4 µs/op
```

Node CPU time is only a proxy: real Workerd CPU and subrequest counts require a
deploy in the owner's account, and are not yet measured.

## Build prerequisites

Use Node.js 24.12.0 or newer for repository builds. Both Cloudflare Pages
deployment environments for this test project are pinned to Node.js 24.22.3.
The Pages primary deployment serves `test.purvaphalguni.com` from
`fix-and-improvements`; `main`, `VISION` and `J.A.R.V.I.S` remain preview
branches. The apex `purvaphalguni.com` domain is not attached to this project.
This avoids engine mismatches in the current Firebase SDK packages.

The test Pages environment is pinned to Node.js 24.22.3. Before promoting a
payment change, verify the dependency audit, run the payment acceptance suite,
and build the Worker bundle.

The payment-specific CI gate runs `npm run test:payment-gateway` followed by
`npm run build:payment-gateway`. The bundle build is local-only: it does not
deploy a Worker, create routes, or embed credentials.

Keep the root lockfile integrity-pinned. Apply dependency security updates with
`npm audit fix --package-lock-only`, review the resulting lockfile diff, and
commit the generated registry SHA-512 integrity metadata. Do not silence audit
findings or hand-edit package integrity values.

## Tests

```bash
npm run test:payment-gateway           # provider, Worker, REST client, handler cache
npm run test:payment-gateway:emulator  # Firestore emulator: reservations, settlement, concurrency
```

Covers: missing/foreign/expired tokens, forged audience, ownership, tampered
amount fields, duplicate and concurrent initiation, redirect-without-verify,
independent verification, forged/duplicate/out-of-order webhooks, webhook amount
substitution, manual-payment protection, quotas, route hardening and Firestore
transaction preconditions/retries.
