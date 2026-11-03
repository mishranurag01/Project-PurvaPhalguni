# Staging health ingress — approval required

Local preparation only. Do not push, deploy, change DNS or publish Firebase resources without renewed approval. Keep Render Auto-Deploy OFF and all booking, payment, notification and receiving-account controls disabled.

## Artifact and exact configuration

Run `npm run build:staging:ingress`. Review `build/staging-ingress/manifest.json` and `wrangler.json`. This standalone Worker does not contain or replace Pages assets.

| Setting | Value |
| --- | --- |
| Worker name | `purvaphalguni-staging-health-ingress` |
| Entry | `build/staging-ingress/worker.mjs` |
| Compatibility date | `2026-11-02` |
| `STAGING_API_ORIGIN` | `https://purvaphalguni-api-staging-v2.onrender.com` |
| `STAGING_FRONTEND_ORIGINS` | `https://test.purvaphalguni.com` |
| `MIGRATION_MODE` | `health-only` |
| `MIGRATION_ENABLED` | `false` until approved activation; then `true` |
| Encrypted secret | `STAGING_PROXY_TOKEN`: privately copy the existing Render value unchanged |
| workers.dev / preview URLs | Disabled |
| Initial routes | Empty |
| Approved future route | `https://test.purvaphalguni.com/api*` on its existing zone |

Do not put the token in files, plain-text variables, command arguments, logs, chat or frontend builds. No Firebase credentials, ASSETS binding or other bindings belong on this Worker. Never substitute the unrelated Platinum environment. Keep the existing Pages project `purvaphalguni` and its domain intact.

## Deployment gates and checklist

1. Obtain explicit approval to push this branch and separately deploy the staging artifact. Record previous Render deployment/start command, Worker version and routes for rollback.
2. Confirm the intended Cloudflare account, existing active zone and already proxied DNS record for the exact test hostname. Active Pages custom-domain SSL alone does not establish route eligibility. If missing, stop; do not change DNS or create paid resources. [Official route prerequisites and wildcard behavior](https://developers.cloudflare.com/workers/configuration/routing/routes/).
3. Verify Render remains health-only, configured for development project `purvaphalguni092`, validated secret-file identity, disabled features and no notification delivery. On an approved Render revision run `npm run staging:permissions` using that service's credentials. It performs a synthetic missing-user lookup, one reserved diagnostic document read and read-only IAM permission metadata request. It creates no records and prints only booleans/permission names. Do not use owner CLI credentials as a substitute. If Free-plan shell is unavailable, an explicitly approved temporary Start Command can be `npm run staging:permissions && node --import tsx scripts/startStagingApi.ts`; retain the original command and revert after validation. Do not activate APIs if the probe fails.
4. After approval, upload the standalone Worker artifact with the table's variables and encrypted existing token; retain gate OFF and no public preview. Attach only the exact staging route above and activate the gate after configuration review. The terminal wildcard includes query strings; the handler denies paths outside `/api/`. Never attach production/root/wildcard-host routes or replace Pages with this artifact.
5. Verify website navigation/assets unchanged. GET `/api/staging/health` must return JSON 200 `process-ready`; GET `/api/studio/session` must return the Node disabled-backend JSON 503. A 403 indicates ingress mismatch; a 401 indicates the backend was enabled unexpectedly: stop. Booking/payment/notification requests and administration routes must return Worker 404 without upstream dispatch. Do not create real transactions.
6. Record actual Worker runtime/CPU observations and cold-start behavior. Only public liveness gets a 60-second deadline; sessions retain 15 seconds. No automatic retries. Initial direct Render health took approximately 36 seconds; Free hosting availability and zero monthly cost are not guaranteed.

## Rollback

Set the Worker gate OFF (API 503), remove only the newly added staging route or restore its previous Worker version/routes. Keep Render backend and business features disabled; restore its previous deployment/start command if changed. No Firebase publication/backfill/data restoration is part of this checkpoint. Full authenticated Studio, Firebase rules/read models, bookings and offline PWA staging validation remain later gates.
