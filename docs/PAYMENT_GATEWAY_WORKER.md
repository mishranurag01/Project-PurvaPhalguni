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

Vars (non-secret): `PAYMENT_GATEWAY_MODE` (`sandbox` or `production`),
`PAYMENT_GATEWAY_API_ORIGIN`, `PAYMENT_GATEWAY_KEY_ID`,
`PAYMENT_GATEWAY_RETURN_URL`, `PAYMENT_GATEWAY_ALLOWED_ORIGINS` (exact https
origins), `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, plus the limit vars.

Secrets (set with `wrangler secret put`, never committed):
`PAYMENT_GATEWAY_KEY_SECRET`, `PAYMENT_GATEWAY_WEBHOOK_SECRET`,
`FIREBASE_PRIVATE_KEY`.

Fail-closed rules: the config is rejected (503) when the mode is missing,
origins are not exact https origins, production is used without
`PAYMENT_GATEWAY_LIVE_ACK=enabled`, or a sandbox points at the live provider
host.

## Deploy (owner approval required)

```bash
npm run build:payment-gateway      # writes build/payment-gateway, no routes
cd build/payment-gateway
npx wrangler deploy                 # only after owner approval and secrets set
```

The generated `wrangler.json` has `routes: []`, `workers_dev: false` and
`preview_urls: false`. Attaching a hostname and enabling production is an owner
decision.

## Worker runtime limits

The Worker targets the Workers free-plan 10 ms CPU ceiling by caching the
service-account token and JWK set in isolate memory, doing one RSA verification
per request and one HMAC verification per webhook.

Local Node measurements of those two steps (`npx tsx scripts/measurePaymentWorker.ts`,
2026-11-29):

```
Firebase ID token verify (JWK cached): cpu 756.4 µs/op, wall 1707.3 µs/op
Webhook HMAC verify + parse: cpu 54.3 µs/op, wall 93.8 µs/op
Service-account JWT sign (token cached after first): cpu 0.9 µs/op, wall 0.9 µs/op
```

Node CPU time is only a proxy: real Workerd CPU and subrequest counts require a
deploy in the owner's account, and are not yet measured.

## Tests

```bash
npm run test:payment-gateway
```

Covers: missing/foreign/expired tokens, forged audience, ownership, tampered
amount fields, duplicate and concurrent initiation, redirect-without-verify,
independent verification, forged/duplicate/out-of-order webhooks, webhook amount
substitution, manual-payment protection, quotas, route hardening and Firestore
transaction preconditions/retries.
