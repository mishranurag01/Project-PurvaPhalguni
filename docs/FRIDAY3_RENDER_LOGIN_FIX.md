# Friday-3 Render status and Studio login findings

## Findings

- The Render control started in a generic idle state and only rendered “Backend not checked”; it did not show the health-check lifecycle. A failed-looking state could also be presented before any real attempt. The wake request already verifies the Render health endpoint and accepts only `{ "status": "process-ready" }`; the UI now follows that result and reports Online only after that verified response. HTTP 504 is treated as a timeout. Rate limiting remains distinct from errors.
- Studio's sign-in sequence is Firebase email/password authentication followed by the trusted `/api/studio/session` request. That API validates the token and active administrator membership; this behavior is unchanged. Previously, Firebase failures were collapsed into a generic message, and transport/CORS failures were mislabeled as HTTP 503/Render startup. Errors now identify the failing layer without granting access or exposing protected content.
- The local `dev:studio` command previously launched Vite only, while local Studio configuration points Firebase to emulators and routes `/api/studio` to a local API. Since that command did not start either dependency, local sign-in could not complete. It now invokes `studio:local`, which starts the Auth and Firestore emulators, local API and Studio UI and seeds disposable demo administrator credentials.

## Status behavior

The control starts at **Not checked**, then displays **Checking Render health…**, changes to **Waking Render…** after 30 seconds, and shows **Online** only after a healthy JSON response with `process-ready`. A timeout, network/non-JSON response or unhealthy result displays an error after the request ends. HTTP 429 displays a wait state. Checking is user-triggered; initialization does not wake Render or claim failure. The elapsed counter stops with the request, and its numerals are 14px.

## Release configuration still required

Local emulator login was exercised with synthetic accounts. A live Studio login could not be verified without the deployment's approved settings and an authorized account. The release must provide:

1. `STUDIO_FIREBASE_CONFIG_JSON` with the approved public Firebase web configuration for the project shared with Studio; Firebase Authentication must have the exact Studio hostname in Authorized domains and email/password enabled.
2. The same-origin `/api/studio/*` worker route on the approved Studio host, with `STAGING_API_ORIGIN` set to the correct HTTPS backend, `STAGING_STUDIO_ORIGIN=https://studio-purvaphalguni.pages.dev`, and `STAGING_PROXY_TOKEN` configured as a server-side secret. If using a direct API origin instead, its exact-origin CORS allowlist must include the Studio host.
3. A compatible backend release with `STUDIO_BACKEND_ENABLED=true`, Firebase Admin runtime credentials for the same project, and the exact Studio origin in its allowlist.
4. An active `admins/{uid}` membership and, where required, an active `users/{uid}` profile for the signing-in administrator.

No production configuration, credentials, backend, database, payment or authorization rules were changed. Do not use emulator credentials on a live host.
