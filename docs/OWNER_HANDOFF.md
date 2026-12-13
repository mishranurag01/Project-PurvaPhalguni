# Owner handoff — what remains outside the repository

Written 2026-12-13 on `pre-production`. Everything below needs an account,
credential, billing decision or legal answer that only the owner can provide.
Nothing here has been configured automatically, and no production deployment
has been performed.

## 1. Production Firebase project (launch blocker)

1. Create the production Firebase project (suggested ID:
   `purvaphalguni-production`). Enable Authentication, Firestore and Storage.
2. Register the production web app and copy its **public** config.
3. Add the production hosting domain to Authentication → Settings → Authorized
   domains.
4. Save the complete public config as the GitHub repository variable
   `VITE_FIREBASE_CONFIG` (JSON with `apiKey`, `authDomain`, `projectId`,
   `storageBucket`, `messagingSenderId`, `appId`). Also set
   `VITE_FIREBASE_API_KEY`.
5. Keep `firebase-applet-config.json` as the development project. A production
   build now fails if that project is still resolved.

The production project ID must differ from the development/staging IDs; release
builds refuse the development project.

## 2. GitHub repository configuration

Variables:

- `VITE_FIREBASE_CONFIG`, `VITE_FIREBASE_API_KEY`
- `STUDIO_FIREBASE_CONFIG_JSON`, `VITE_STUDIO_VAPID_KEY` (only for the
  coordinated Studio verification)
- `ENABLE_CLOUDFLARE_PAGES_PRODUCTION_DEPLOYMENT=true` (arms the manual deploy)

Secrets:

- `CLOUDFLARE_API_TOKEN_PRODUCTION`, `CLOUDFLARE_ACCOUNT_ID_PRODUCTION`
- Any variables referenced by `verify-coordinated-admin.yml` for your accounts

Branch protection: require `Validate PurvaPhalguni` and `Verify coordinated
administration` on PRs into `pre-production` and `production`.

## 3. Website hosting (Cloudflare Pages)

1. Create the Pages project and connect the repository.
2. Set the build variables from section 2.
3. Keep production deployment manual (`workflow_dispatch`); merges to
   `production` must not deploy by themselves.
4. Confirm the deployed `_headers` contains the production auth hostname in CSP.

## 4. Node backend (Render)

1. Create the service from `docs/PRODUCTION_RENDER_SETUP.md`.
2. Set `NODE_ENV=production`, `FIREBASE_PROJECT_ID`,
   `FIREBASE_SERVICE_ACCOUNT_JSON` (secret), `ALLOWED_ORIGINS` and, only when
   intentional, `STUDIO_BACKEND_ENABLED=true`.
3. Health check path: `/healthz`. Readiness is process-level only; Firebase and
   payment availability are checked on the first real request and fail closed.
4. Confirm the service refuses to start without required production values.

## 5. Payment gateway Worker (`deploy/payments`)

1. Create the Cashfree production account and API keys.
2. Store them as Worker secrets (`npx wrangler secret put …`), never in the
   repository or `VITE_` variables.
3. Deploy the Worker and run its health check from
   `docs/PAYMENT_GATEWAY_WORKER.md`.
4. Set `VITE_PAYMENT_GATEWAY_URL` on the website build only after the Worker is
   verified.

## 6. Manual UPI and receipts

- `BOOKING_UPI_ID`, `BOOKING_UPI_MERCHANT_NAME`: the real receiving UPI ID and
  merchant name. Without valid values the payment launch stays disabled.
- `RECEIPT_BUSINESS_NAME`, `RECEIPT_BUSINESS_ADDRESS`, `RECEIPT_TAX_DETAILS`:
  truthful business/address/tax information. Official paid receipts stay
  unavailable without them.
- `RECEIPT_FONT_PATH`: a Unicode font for non-ASCII receipt text.
- Receipt signing: provide the key/certificate files and hashes described in
  `docs/RECEIPT_ARCHITECTURE.md`; verification stays disabled until then.

## 7. Encrypted backups (Backblaze B2)

1. Create a private bucket and an application key limited to it.
2. Store `FIRESTORE_BACKUP_ENCRYPTION_KEY` and the B2 credentials as secrets.
3. Schedule `npm run backup:firestore` (see `docs/security/firestore_backup.md`)
   and verify one restore against the emulator.
4. Record the backup retention window; it is a legal/retention input, not a code
   default.

## 8. Legal and retention decisions

`docs/PERSONAL_DATA_RETENTION.md` lists the open questions (jurisdiction,
retention periods, consent withdrawal, backup purge, approver). No automated
deletion exists today; that is intentional until these are answered.

## 9. Live acceptance (not performed)

After the above, run the smoke checklist in
`docs/RELEASE_AND_ROLLBACK.md` against the real production URL: health, page
load, sign-in, catalog, booking draft save/resume, manual booking intake,
payment launch if enabled, receipt verification and rollback rehearsal.
