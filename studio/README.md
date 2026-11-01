# Unified administration update

Studio now exposes the complete shared administration workspace at `#/admin`; the website `/admin` uses the same workspace and trusted Firebase access gate. See [the feature-parity audit and release report](../docs/UNIFIED_ADMIN_PARITY.md) for central storage, legacy API retirement, tests and coordinated release instructions. Release builds must use the website Firebase project; a staging project requires both frontends to be configured together. The default Studio build remains emulator-only.

# PurvaPhalguni Studio PWA (Phase 3)

Separate administrator frontend, based on reviewed Phase 2 `95f8425`. Public website entry, routes, pricing, service locks and six-service animation remain intact. No deployment or infrastructure provisioning is performed.

## Local commands

Run `npm ci`, then `npm run studio:local`. This starts disposable Auth/Firestore emulators, seeds fictional records, the existing Express application on loopback port 3001 and Studio Vite on port 3100. Open http://127.0.0.1:3100.

Synthetic emulator account: `admin@studio.example.test` / `StudioDemo2026!`. This is a public fixture, never a live credential. Seeding is restricted to the demo project and loopback emulators. Remove service-account credential environment variables before using local tools. Do not point seed tooling at real Firebase.

Separate commands: `npm run dev:studio`, `npm run dev:studio:api`, `npm run studio:seed` (emulators must already run). `npm run build:studio` produces **dist-studio/** with demo configuration; `npm run preview:studio` previews this build. `npm run build` still produces the public website in **dist/**. Never publish the default demo Studio build as a production release.

An explicitly reviewed future release can use `STUDIO_FIREBASE_CONFIG_JSON='<public Firebase Web configuration>' npm run build:studio -- --mode release`. Only public Web config fields are accepted. This builds locally, does not deploy, and does not configure backend hosting. Public Firebase Web configuration is not a service credential. Never include service-account JSON or reconciliation evidence in a frontend build.

## Architecture

```mermaid
flowchart TD
  A[Studio standalone React / Vite entry] --> B[Firebase Auth identity]
  A --> C[Express Studio session verification]
  C --> D[Existing Firebase Admin SDK and admin membership]
  A --> E[Existing Firestore read models / security rules]
  A --> F[Shared Phase 2 management components]
  F --> G[Trusted Phase 2 Studio APIs]
  G --> D
  G --> H[Booking / consent / payment / slot transaction checks]
  A --> I[Manual WhatsApp draft launch]
  J[Scoped service worker] --> K[Public build asset allowlist only]
```

There is one backend and one authoritative Firestore model. Hash routes isolate Studio navigation. No public website route is registered or changed. Dashboard counts cover the latest 100 loaded bookings/alerts and label cached data. Today's count explicitly uses UTC; appointment details retain their recorded timezone.

## Security and privacy

- A current Firebase identity must pass `/api/studio/session`; local role strings cannot authorize entry. API checks revocation and current membership. Suspended/deactivated/pending membership or profile is denied by API and Studio Firestore read-model checks.
- Session checks run on identity/token changes, foreground, connection changes and every minute while visible. Membership listeners invalidate access. API 401/403 responses trigger verification. Backend unavailability and offline state lock the workspace. A successful periodic check preserves in-progress forms.
- Sign-out locks immediately, invalidates pending verification and clears the Firebase session. Successful SDK sign-out reloads the document to discard in-memory Firestore records. Failed sign-out remains locked and offers retry. Firebase SDK local auth persistence is distinct from the service worker: tokens are never copied into CacheStorage or application logs.
- Shared booking operations use existing server validation, versions/idempotency and transactions. Manual UPI claims remain pending until matched to independently imported authoritative evidence. Screenshots do not authorize payment. Free confirmation uses trusted zero-price checks without payment records. Slot overlap, consent withdrawal and paid verification gates remain enforced. Razorpay stays disabled.
- Templates and read receipts persist through existing APIs. WhatsApp consent and current booking state gate draft preparation; launch is manual and the administrator sends in WhatsApp. There are no push notifications or automatic messages.
- Worker caches exact build-generated public JS/CSS/icons/manifest and generic offline page, using omitted credentials at install. It excludes authenticated requests, APIs, Firebase Auth paths, query strings, cross-origin requests and all navigation HTML. No runtime response caching or private offline writes. Offline navigation shows only a generic reconnect page. A signed-in live workspace locks when connection is lost.
- Worker registers only from the Studio entry on loopback, intended Studio origin or explicitly configured staging origins. Serve this output on its **own origin**, never on the public website origin: its scope is `/`. Updates wait for existing app windows to close. Cache cleanup deletes only Studio's own cache prefix.
- No bank statement import authority, Admin SDK or service credentials are bundled in the frontend. Reconciliation UI consumes restricted Phase 2 review endpoints; do not add raw bank exports to frontend assets.

## Validation and manual acceptance

Automated: `npm run lint`, `npm run build`, `npm run build:studio`, `npm run test:all`. The complete suite starts local Auth/Firestore emulators. Regression coverage includes server membership and role denial, payment/consent/schedule checks, session races and sign-out, API failure/offline states, internal routes, credential configuration rejection and cache exclusions.

Manual browser/device acceptance must be completed before release:

1. Run the local stack; sign in with the synthetic admin. Try a client and affiliate account: neither can enter. Delete/suspend admin membership while open; verify workspace locks. Check expired/revoked token, backend unavailable and sign-out/reload/back navigation.
2. At widths 320, 375, 768 and desktop, inspect each screen, horizontal overflow, bottom safe area, keyboard focus, error text, touch targets and reduced motion. Verify long names/notes and accessible labels. Preserve navy/gold visual identity.
3. Exercise search/filter/deep links, review/cancel, stale versions, availability and overlapping slots. Confirm paid requests cannot bypass independent reconciliation. Confirm legitimate zero-price requests without a fake payment. Withdraw consent concurrently and verify server denial.
4. Edit a template, reload, verify persistence; test absent/withdrawn WhatsApp consent, preview substitutions, and manual WhatsApp launch. Toggle read/unread, reload and follow booking link (including records outside latest 100).
5. With a built preview, inspect Application → manifest/service worker/CacheStorage. Only allowlisted public artifacts may appear. Exercise APIs and payment review; ensure responses, bank details, tokens and index HTML never enter CacheStorage. Go offline: reconnect page/locked workspace, no write promises. Close all windows and reopen to test updates.
6. On real Android Chrome over an owner-approved HTTPS staging origin, inspect icon/maskable safe area, menu Install app/Add to Home screen, launch standalone, keyboard and bottom navigation, sign-out/reopen and airplane mode. Desktop localhost tests cannot certify Android installability. No real-device acceptance is claimed by automated tests.

## Future deployment plan — approval required, not executed

Use a separate Cloudflare Pages project/output `dist-studio`, custom hostname `studio.purvaphalguni.com` and a staging hostname first; retain existing public project/output unchanged. Build with explicitly approved staging public Firebase config. Review allowed Auth domains, Firestore indexes/rules and release configuration. No new database or paid service is needed for this frontend.

Reuse the Phase 2 trusted backend deployment plan in `docs/PRACTITIONER_STUDIO_STAGING_PLAN.md`. Firebase Admin requires a trusted Node runtime and must not be moved into the static Pages bundle. Owner must select/approve backend hosting, cost limits, credentials/IAM and regional/data controls before provisioning. Static Pages alone cannot execute this Express backend; do not assume Workers compatibility or enable billing automatically.

Prefer same-origin `/api/studio` reverse proxy to the approved backend with authenticated bearer tokens, TLS, no-store, no cache and appropriate origin policy. Review proxy headers, timeouts, CSP/connect destinations, rate limits, logging redaction and session-revocation behavior. Use staging Firebase/emulators before production. Carry forward Phase 2 authoritative bank import and reconciliation operational controls; do not upload private evidence through static hosting.

Release gates: full suite + manual browser/Android acceptance, rule/security review, secret scan and cost review; separately approve deployment, DNS and backend provisioning. Roll back static artifact only with matching API contract. No production data migration, Razorpay activation or paid infrastructure is authorized here.

Known limitations: existing management actions support review/cancellation of **pending requests**, not cancellation/rescheduling of confirmed appointments. Extending those business rules requires owner approval. Dashboard lists are bounded to the latest 100 and are not financial totals. Real-device install, visual acceptance and operational staging integration remain release gates. Firebase contributes a large initial bundle; optimizing it further is optional and must preserve authentication behavior.
