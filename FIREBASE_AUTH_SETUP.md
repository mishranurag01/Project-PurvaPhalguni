# Firebase Production Setup

The production application uses the dedicated Firebase project `purvaphalguni-production`. The previous project `purvaphalguni092` is not a production dependency and must not be used by production builds or backend services.

Firebase Authentication owns passwords and identity credentials. Firestore stores application profiles and business data; never store passwords or service-account private keys in Firestore or Git.

## 1. Production project

- Firebase project ID: `purvaphalguni-production`
- Firebase Auth domain: `purvaphalguni-production.firebaseapp.com`
- Default Firestore database: `(default)`
- Intended Firestore region: `asia-southeast1`

The tracked `firebase-applet-config.json` contains the public project identifiers. The Web API key is supplied at build time through `VITE_FIREBASE_API_KEY` or a complete public `VITE_FIREBASE_CONFIG`. These are public browser configuration values, not server credentials.

## 2. Initialize the clean Firestore configuration

The production bootstrap is generated from the application's canonical settings, service presentation metadata and `INITIAL_SERVICE_PRICES`. It does not import old Firestore documents or demo users.

It creates only:

- `administration/settings` and `administration/services` as authoritative admin resources.
- `publicCatalog/vision` as the single published service catalogue used by booking and pricing.
- `publicSettings/contact` and `publicAdministration/settings` as public-safe settings projections.
- `publicAdministration/reviews` as an empty projection (no fabricated reviews).
- `administrationSignals/current` for Studio change subscriptions.

It deliberately creates no users, admins, bookings, payment records, notifications, or historical audit events. It does not create the legacy `publicAdministration/services` path.

Run from the repository root after authenticating Google Application Default Credentials for an account that has permission to create Firestore documents in the production project:

```bash
gcloud auth application-default login
FIREBASE_PROJECT_ID=purvaphalguni-production npm run firebase:bootstrap:production
```

The command above is a dry run. Review the seven document paths. To apply the clean configuration:

```bash
FIREBASE_PROJECT_ID=purvaphalguni-production npm run firebase:bootstrap:production -- --apply
```

The script refuses any project ID other than `purvaphalguni-production`, refuses a Firestore database that already has top-level collections, and uses transactional create-only writes so it cannot overwrite existing bootstrap documents. It uses ADC; no service-account JSON key needs to be created or pasted into a terminal command.

Run its data-contract tests with:

```bash
npm run test:firebase-bootstrap
```

## 3. Publish Firestore security rules and indexes

The repository's canonical configuration is:

- `firestore.rules`
- `firestore.indexes.json`
- `firebase.json`

After confirming the active Firebase project, publish rules and indexes:

```bash
npx --yes firebase-tools@15.34.1 use purvaphalguni-production
npx --yes firebase-tools@15.34.1 deploy --only firestore:rules,firestore:indexes --project purvaphalguni-production
```

This deploys security rules and indexes only. It does not deploy the website, backend or payment Worker.

## 4. Authentication and first administrator

In Firebase Console for `purvaphalguni-production`:

1. Open **Authentication → Sign-in method** and enable **Email/Password**.
2. Create the intended administrator account under **Authentication → Users** (or register through the application).
3. Copy that account's exact Firebase UID.
4. Create `admins/{UID}` in Firestore with the matching `email`, `name`, and `activeStatus: active`.
5. If the application requires a matching profile, create `users/{UID}` with the same UID, `role: admin`, and the required profile fields.

Admin membership is trusted data. Client SDK writes to `admins/{UID}` are denied by the rules. Never seed a demo administrator or transfer an old project's UID.

## 5. Backend and frontend environment

On the trusted backend host, configure:

- `FIREBASE_PROJECT_ID=purvaphalguni-production`
- `FIREBASE_SERVICE_ACCOUNT_JSON`: a protected service-account credential for the production project, or supported Google Application Default Credentials/workload identity.

On the frontend build environment, configure:

- `VITE_FIREBASE_API_KEY`: the Web API key for `purvaphalguni-production`.
- `VITE_FIREBASE_PROJECT_ID=purvaphalguni-production` only when overriding the tracked public config.
- Any other `VITE_FIREBASE_*` values only from the same production Firebase Web app.

Never put a service-account JSON, private key, Cashfree secret, or other server credential in a `VITE_*` variable or GitHub source. The browser Firebase Web API key is public; the Admin SDK credential is private.

## 6. Verification

- Production frontend resolves to `purvaphalguni-production`, not `purvaphalguni092`.
- Public catalogue loads all six configured services and their current price tiers.
- Public settings load without requiring an old database document.
- Email/password registration creates a new client identity in the new project.
- The administrator can sign in only after the matching `admins/{UID}` membership is provisioned.
- Unauthenticated clients cannot read private administration, user, booking, payment or notification records.
- The Node backend verifies Firebase ID tokens against the same production project.
- The Firestore rules and indexes are deployed to the production project.

A successful GitHub build does not publish Firebase rules or initialize Firestore documents. The bootstrap, Firestore deployment and application deployment are separate operations.


## 7. Custom verification and password-reset email delivery

The public website uses the custom handler at `https://purvaphalguni.com/auth/action`. The trusted Node backend generates one-time links with the Firebase Admin SDK using the project's default `https://purvaphalguni-production.firebaseapp.com/` domain as the Firebase `continueUrl` (this default project domain is provisioned with Firebase Authentication). It then retargets only the generated `mode`, `oobCode`, `apiKey`, `continueUrl`, and `lang` parameters to the branded custom handler and sends the email through Resend. This avoids `auth/invalid-continue-uri` when the custom apex domain has not been added to Firebase Authentication's Authorized domains, and avoids dependence on the Firebase Console's Customize action URL setting. The custom action page validates the continuation target and safely returns to the public homepage.

Configure these variables on the existing Render backend service:

- `RESEND_API_KEY`: the private Resend API key.
- `RESEND_FROM_EMAIL=notifications@notify.purvaphalguni.com`: the verified sender address (or another verified sender on the configured Resend domain).

The backend already requires `FIREBASE_PROJECT_ID=purvaphalguni-production` and its existing Firebase Admin credential. Never expose either secret to the browser or commit them to Git. The verification endpoint requires a valid Firebase ID token; password-reset responses do not reveal whether an account exists. Both endpoints are rate-limited.

The Firebase Console action URL may remain unchanged. Existing client-side Firebase email dispatch has been replaced with the backend endpoints, while the deployed `/auth/action` page continues to apply the Firebase action code.
