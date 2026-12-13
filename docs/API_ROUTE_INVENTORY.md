# API route inventory — PurvaPhalguni

Generated from `src/server/app.ts` and the mounted routers on 2026-12-13
(`pre-production`, baseline `d9c584f`). Request/response models are in
`docs/API_SPEC.md`; authentication details are in
`docs/API_AUTHENTICATION_CONTRACT.md`.

All API responses use the `{ success, data | error, timestamp }` envelope.
Unmatched `/api/*` paths return `404 ENDPOINT_NOT_FOUND`. Rate budgets are
applied per socket peer before body parsing and Firebase reads.

| Mount | Router | Purpose | Access model |
| --- | --- | --- | --- |
| `GET /api/wake` | inline | Process liveness for the website status control; no Firebase or payment calls | Public, rate-limited |
| `/api/public/founder-wishlist` | `founderWishlist` | Public founder wishlist submission | Validated server-side, public budget |
| `/api/feedback` | `feedback` | Feedback submission and delivery queue | Validated server-side, public budget |
| `/api/client-profile` | `clientProfile` | Client profile read/update | Firebase bearer token; UID-scoped |
| `/api/messages` | `messages` | Client/practitioner messaging | Firebase bearer token; participant-scoped |
| `/api/administration-public` | `adminPublic` | Public administration read model (settings, reviews) | Public read-only projection |
| `/api/settings`, `/api/services` | `api` (legacy) | Public settings and service catalog | Public budget |
| `/api/studio` | `studio` | Studio administration, booking intake, manual UPI, editorial | Firebase bearer + owner/practitioner authorization; additionally gated by `STUDIO_BACKEND_ENABLED` |
| `/api/affiliate` | `affiliatePortal` | Affiliate-scoped read models | Firebase bearer; affiliate scope |
| `/api/bookings` | `bookingRequests` | Consultation requests, booking documents, receipt attachment | Firebase bearer + owner-scoped booking; intake fails closed unless Studio backend is enabled |
| `/api/receipt` | `receiptServices` | Public receipt verification | Signed/opaque tokens; fails closed without configured signing material |
| `/api` (remaining) | `api` | Legacy endpoints (auth bootstrap, settings, services, health, legacy booking POST) | Mixed; see below |

## Legacy and fail-closed routes

- `POST /api/bookings` deliberately returns `503 SECURE_CHECKOUT_NOT_CONFIGURED`
  in production and live-backend mode. The modern checkout path is the
  dedicated payment Worker; this route is not a completed booking checkout.
- Trusted Studio endpoints remain disabled unless `STUDIO_BACKEND_ENABLED=true`
  on a backend with the required Firebase credentials.
- Receipt, payment and reconciliation routes return `503` when their required
  configuration or provider is unavailable rather than degrading silently.
- Health surfaces (`/healthz` on the Node and staging servers, `/api/wake`) report
  only `{ status: "process-ready" }` and never deployment metadata or secrets.

## Security controls at the edge of every `/api` request

1. `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`,
   `Permissions-Policy` and `Cache-Control: no-store`.
2. CORS allowlist from `ALLOWED_ORIGINS`; wildcard origins are never reflected
   with credentials. Unknown preflight origins get `403`.
3. Body size limits: JSON 1 MB, URL-encoded 1 MB / 100 parameters.
4. Per-IP and per-authenticated-identity request budgets.
5. Centralized error handler that does not echo credentials or stack traces.

## Related documentation

- `docs/API_SPEC.md` — payload contracts.
- `docs/API_AUTHENTICATION_CONTRACT.md` — token and authorization rules.
- `docs/SECURITY.md` and `docs/security_spec.md` — threat model and controls.
- `firestore.rules` — client read/write policy (booking and payment records are
  server-write only).
