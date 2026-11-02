# Render development backend — manual setup

Target: `feature/phase7-4-hybrid-staging`. Owner confirmed Auto-Deploy **OFF**, no service deployment yet, and `purvaphalguni092` is **development/testing only**, with no production app/data. This supersedes the former inferred production classification for this narrow Render backend mode. No Firebase data, rules, indexes, IAM, DNS or cloud configuration was changed by the agent.

## Exact service settings

- Node runtime, Free Web Service; Root Directory **blank**.
- Build: `npm ci --include=dev`
- Start: `node --import tsx scripts/startStagingApi.ts`
- Health check: `/healthz` (process liveness, not proof of Firebase permissions).
- Keep Auto-Deploy **OFF**. Render supplies `RENDER=true` and `PORT`; the launcher binds `0.0.0.0:$PORT` only on Render.

## 1. Dedicated development credentials — owner action

In Google Cloud Console, select **purvaphalguni092**, IAM & Admin → Service Accounts. Create/select account ID **render-staging**, with only `roles/datastore.user` and `roles/firebaseauth.viewer` for this development project. Do not use an Owner/Editor account, production key or shared Firebase SDK administrator account. Do not enable billing or upgrade services. If organizational policy prohibits keys, stop rather than bypassing it.

Create a JSON key for `render-staging@purvaphalguni092.iam.gserviceaccount.com`. Keep the downloaded file outside the checkout. In Render, prepare a **Secret File** named **firebase-staging.json**, using the complete JSON contents. Never paste it into chat, Git, VITE variables, a frontend/Worker binding or `FIREBASE_SERVICE_ACCOUNT_JSON`. The code validates its exact mounted path, matching project, dedicated account, RSA strength and Google OAuth endpoint before starting.

Render exposes the file at `/etc/secrets/firebase-staging.json`. Managed keyless GCP OIDC requires a Pro workspace, so that paid alternative is **not** selected. Service-account keys are a controlled development-only compromise: restrict IAM/Render access, retain the key ID privately and revoke/rotate it after the pilot or immediately if exposed.

## 2. Proxy token — owner action

Run **locally in your own terminal**, without sharing the output:

```bash
openssl rand -hex 32
```

Copy its 64 hexadecimal characters, without whitespace/quotes, into Render environment variable **STAGING_PROXY_TOKEN**. Keep that value in your private secret store; later configure the same value as the Cloudflare ingress secret. Do not generate a second unrelated value for Cloudflare. No token value is recorded by these instructions or the agent.

## 3. Non-secret Render environment variables

```text
NODE_VERSION=24.21.0
NODE_ENV=production
STAGING_FIREBASE_PROJECT_ID=purvaphalguni092
FIREBASE_PROJECT_ID=purvaphalguni092
STAGING_FIREBASE_CLASSIFICATION=development-only
STAGING_CREDENTIAL_MODE=render-secret-file
GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-staging.json
STAGING_FRONTEND_ORIGINS=https://test.purvaphalguni.com
STUDIO_BACKEND_ENABLED=false
NOTIFICATION_DELIVERY_ENABLED=false
NOTIFICATION_RECOVERY_ENABLED=false
```

Leave `STUDIO_UPI_ACCOUNT_IDS`, `FIREBASE_SERVICE_ACCOUNT_JSON` and emulator variables unset. Credentials remain Node-only. The approved website hostname is an exact exception; root/www/other protected subdomains and the merely planned Studio hostname remain denied. One origin is accepted **only** for a disabled Render health-only backend; enabling APIs still requires two approved origins. Generic frontend candidate packaging retains its separate-project restriction and is not authorized by this backend-only setup.

## 4. When to click Deploy

**Manual health-only deployment is ready only after** the tested preparation commit is on this branch, all service settings/variables above and the dedicated Secret File are configured, IAM is restricted as specified, Auto-Deploy remains OFF, and there is no production/shared-data uncertainty. Use **Save only** for environment edits where offered. Render documents that saving Secret Files can itself start deployment: do not save a file prematurely if the UI will deploy; complete the other settings first and treat that action as the final manual deployment step.

Then use **Manual Deploy → Deploy latest commit** (or the initial Deploy action). This instruction is for the owner; the agent does not trigger it. Keep `STUDIO_BACKEND_ENABLED=false`. Expect `/healthz` → 200; direct API access without the ingress secret → 403; ingress-authenticated API access → 503 while disabled. Actual Google IAM/key acceptance is **not** established by this liveness response. Do not enable backend APIs, notifications or payment processing yet. Studio origin, Worker routing, read models/rules and synthetic authenticated E2E still need separate completion before full staging/Phase 7.5 readiness.

## Local evidence

TypeScript, 15 Render/staging/migration tests, actual Render-mode startup (`PORT`, `0.0.0.0`, liveness and denied APIs), browser-only dependency checks and 10 native workerd/Node boundary checks passed. Sixteen security tests passed in isolated demo emulators. An initial security invocation without emulator environment failed its required precondition; its correctly configured rerun passed. Credential tests use generated synthetic RSA material; no real key or project data was accessed. No real Render credential/IAM verification or remote deployment is claimed.

References: [Render Secret Files](https://render.com/docs/configure-environment-variables#secret-files), [Render OIDC plan requirement](https://render.com/docs/oidc), [Firebase Auth Viewer permissions](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaseauth).
