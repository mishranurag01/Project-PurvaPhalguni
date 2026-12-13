# Environment variable matrix — PurvaPhalguni

Last reviewed: 2026-12-13 on `pre-production` (baseline `d9c584f`).

Variables are grouped by where they are read. A value marked **secret** must live
in the host's secret store (Render secrets, Cloudflare Worker secrets, GitHub
secrets/Vault) and must never be committed or sent to the browser.

## Browser build (public, bundled)

| Variable | Required | Behaviour when missing |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Production build | Build fails with `VITE_FIREBASE_API_KEY is required…` |
| `VITE_FIREBASE_CONFIG` | Production release | Production build fails if the resolved project is the development project `purvaphalguni092` |
| `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID` | Optional per-field overrides | Falls back to `firebase-applet-config.json` (development project) |
| `VITE_API_BASE_URL` | When API is on another origin | Same-origin `/api` |
| `VITE_PAYMENT_GATEWAY_URL` | Online checkout | Empty disables online checkout; manual UPI flow stays available |
| `VITE_DEMO_MODE` | No | Must be `false` in production |
| `VITE_ALLOW_DEVELOPMENT_FIREBASE_PROJECT` | No | Escape hatch for non-release smoke builds only; never set in production |

`VITE_FIREBASE_CONFIG` accepts exactly the public fields above. Unknown fields
or credential-shaped values (`service_account`, private key headers) are
rejected at build time. See `src/shared/firebasePublicConfig.ts`.

## Node backend (Render / self-hosted)

| Variable | Required | Behaviour when missing |
| --- | --- | --- |
| `NODE_ENV=production` | Yes on the production host | `npm start` sets it; dev mode exposes local-only access guard |
| `FIREBASE_PROJECT_ID` | Yes | Firebase Admin falls back to the development project outside production; production requests fail closed |
| `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` | Yes (**secret**) | Firebase Admin operations fail; API returns service-unavailable responses |
| `ALLOWED_ORIGINS` | Yes | CORS rejects browser calls with credentials |
| `STUDIO_BACKEND_ENABLED=false` | Yes unless Studio is intentionally on | Trusted Studio/booking-intake routes stay disabled |
| `PORT` | No | 3000 |
| `APP_URL` | No | Used for self-referential links |
| `GEMINI_API_KEY` | Only for AI features (**secret**) | AI calls fail; the rest of the site works |

## Booking, manual UPI and receipts (backend)

| Variable | Purpose | Fail-closed behaviour |
| --- | --- | --- |
| `BOOKING_UPI_ID`, `BOOKING_UPI_MERCHANT_NAME` | Manual UPI destination shown with an owner-scoped booking | Missing/invalid values disable payment launch |
| `STUDIO_UPI_ACCOUNT_IDS` | Private receiving aliases for reconciliation | Empty disables reconciliation |
| `RECEIPT_BUSINESS_NAME`, `RECEIPT_BUSINESS_ADDRESS`, `RECEIPT_TAX_DETAILS` | Official paid receipts | Official receipts are not issued without truthful values |
| `RECEIPT_FONT_PATH` | Unicode PDF font | Non-ASCII receipt text is restricted |
| `RECEIPT_SIGNING_ENABLED` | Signed acknowledgements | Disabled by default |
| `RECEIPT_SIGNING_KEY_FILE`, `RECEIPT_SIGNING_CERT_FILE`, `RECEIPT_SIGNING_CERT_SHA256`, `RECEIPT_TOKEN_KEY_ACTIVE`, `RECEIPT_TOKEN_KEYS_JSON`, `RECEIPT_RATE_LIMIT_HMAC_KEY` | Receipt verification/signing (**secret**) | Verification fails closed |
| `RECEIPT_TRUSTED_PROXY_HOPS`, `RECEIPT_TRUSTED_PROXY_PEERS` | Proxy-aware rate limiting | Defaults to direct-peer handling |

## Payment gateway Worker (`deploy/payments`)

Cashfree credentials and Firebase service-account material are **Worker
secrets**, never `VITE_` variables and never repository files. Refer to
`docs/PAYMENT_GATEWAY_WORKER.md` for the exact secret names and health checks.

## Backups (`scripts/firestore-backup`)

| Variable | Behaviour |
| --- | --- |
| `FIREBASE_PROJECT_ID` | Must be set; backup refuses an ambiguous project |
| `FIRESTORE_BACKUP_ENCRYPTION_KEY` (**secret**) | Backup encryption; missing key fails closed |
| Backblaze B2 endpoint/bucket/key values | Required for off-host upload; missing values fail the run |
| `ALLOW_EMULATOR_RESTORE=YES` | The only supported restore path today, and only against the emulator |

## Separation rules

1. `VITE_*` values are public and end up in the browser bundle. Never put a
   server secret, bank credential, service-account key or private key there.
2. Development (`purvaphalguni092`), staging and production use separate
   Firebase projects and separate host environments. A release build refuses to
   silently inherit the development project.
3. Missing or invalid production credentials fail closed: the affected feature
   is unavailable rather than silently degraded to a development default.
