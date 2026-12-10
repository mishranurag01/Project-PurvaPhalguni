# Production Node API and Pages routing

This prepares the production branch for a separately owned Render service and business Cloudflare Pages project. It does not deploy resources, activate payments, or change DNS.

## Render web service

Create a separate service from repository mishranurag01/Project-PurvaPhalguni:
- Branch: production
- Runtime: Node
- Build command: npm ci --include=dev && npm run build
- Start command: npm start
- Health check path: /healthz
- Region: Singapore
- Auto-deploy: disabled until the production environment review is complete.

Use a paid always-on instance for production API availability. A sleeping free service is not an acceptable production booking/payment dependency because browser API calls have bounded deadlines.

## Render environment

Set these in the Render dashboard only; never commit service-account JSON or private keys. The build command runs the Vite production build, so also configure the public Firebase Web API key as the Render build environment variable VITE_FIREBASE_API_KEY. It is a browser-visible project identifier, not a server credential.

Required:
- NODE_ENV=production
- FIREBASE_PROJECT_ID — set this explicitly only after confirming the intended production Firebase project and its data classification. Do not assume a staging/development project is production-approved.
- FIREBASE_SERVICE_ACCOUNT_JSON — store service-account JSON as a secret and use a dedicated least-privilege service identity. Alternatively, configure GOOGLE_APPLICATION_CREDENTIALS to a protected credential file path supported by the host.
- ALLOWED_ORIGINS=https://purvaphalguni-production.pages.dev plus any additional production origins only after approval.

Keep these feature gates disabled until separately tested and approved:
- STUDIO_BACKEND_ENABLED=false
- NOTIFICATION_DELIVERY_ENABLED=false
- NOTIFICATION_RECOVERY_ENABLED=false
- RECEIPT_SIGNING_ENABLED=false

Do not configure production Cashfree credentials here. The payment gateway remains a separate Cloudflare Worker with independent secrets and activation gate.

## Business Cloudflare Pages

The Pages Functions for /api/*, including the more-specific Studio and wake routes, all forward same-origin requests to the same fixed Render service. The former staging-only proxy is not used by the production branch. Set this Pages Production environment variable after the Render service exists:
- PRODUCTION_API_ORIGIN=https://<actual-production-service>.onrender.com

Use the exact Render hostname without a path or trailing slash. The function rejects non-HTTPS, non-Render, credential-bearing, path-bearing and query-bearing upstream values. Leave this variable unset in Preview so previews cannot call the production backend.

Deploy with Wrangler from the repository root so the functions/ directory is included. Do not replace this with dashboard drag-and-drop upload. Do not set VITE_API_BASE_URL for the production website; same-origin /api/* requests should pass through the Pages Function.

## Readiness gates before enabling deployment

1. Complete Render account ownership setup and create the service without auto-deploy.
2. Set production-only Render secrets and the exact origin allowlist.
3. Set PRODUCTION_API_ORIGIN in the business Pages Production environment only.
4. Confirm /healthz returns {"status":"process-ready"}. This proves process liveness only, not Firebase permissions or booking/payment readiness.
5. Run authenticated booking, owner/admin, receipt and data-isolation acceptance tests using designated test accounts and non-live payment paths.
6. Verify Firebase Auth authorized domains, Firestore rules/indexes, least-privilege IAM, backup restore, logging redaction, rate limits and rollback.
7. Only after separate owner approval, enable the GitHub Pages deployment guard. DNS cutover and live payment activation remain separate approvals.

A successful website build or /healthz response is not production certification.
