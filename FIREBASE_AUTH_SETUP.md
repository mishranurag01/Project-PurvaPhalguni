# Firebase Authentication Setup

This branch uses Firebase Authentication for browser sign-in and registration. Passwords are handled by Firebase Authentication and must not be stored in Firestore or in this repository.

## 1. Firebase Console

1. Open the Firebase project `purvaphalguni092`.
2. Under **Authentication → Sign-in method**, enable **Email/Password**.
3. Confirm the default Firestore database exists.
4. Open **Firestore Database → Rules** and publish the rules from this branch's `firestore.rules` file. Editing the file in GitHub does not publish rules to Firebase automatically.

## 2. Provision the first administrator

The first admin must be created by a trusted Firebase project owner because an admin cannot securely grant themselves admin access.

1. Create the administrator's account under **Authentication → Users** (or register through the app).
2. Copy that account's exact Firebase **UID**.
3. In Firestore, create a document at `admins/{UID}` where `{UID}` is the copied UID. For example, the document ID must be the UID itself, not the email address.
4. Add fields such as:
   - `email`: the same email as the Firebase Auth account
   - `name`: the administrator's display name
   - `activeStatus`: `active`
5. If a matching `users/{UID}` document exists with `role: admin`, the `admins/{UID}` document must also exist. Do not create an admin record for an account you do not control.

Use the Firebase Console as the trusted project owner for this initial setup. Client SDK writes to `admins/{UID}` are denied by the Firestore rules, including writes from an existing administrator. For subsequent administrator delegation, use the Console as a project owner or a separately protected server-side Admin SDK provisioning operation after verifying the exact Auth UID. Do not expose an admin-provisioning endpoint to ordinary app sessions. Never add service-account credentials or private keys to GitHub.

## 3. Provision affiliate accounts

An affiliate must first have a Firebase Authentication account. A trusted administrator then creates or updates `users/{UID}` with the account's exact UID, email, name, `role: affiliate`, and `activeStatus: active`. Do not let public registration choose the affiliate or admin role; public registration always creates a client profile.

## 4. Configure the Node.js backend

The Firebase browser SDK config is not a server credential. The Node API now verifies Firebase ID tokens with the Firebase Admin SDK.

Configure these environment variables on the **Node.js hosting provider only**:

- `FIREBASE_PROJECT_ID=purvaphalguni092`
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the service-account JSON supplied as a protected host secret; alternatively use supported Google Cloud Application Default Credentials.

Never commit the JSON secret, a private key, or a service-account file. Do not put `FIREBASE_SERVICE_ACCOUNT_JSON` in a `VITE_*` variable or expose it to the browser.

The GitHub Pages workflow in this repository builds and serves a **static frontend only**. It does not run `server.ts`. To use the Node API in production, deploy the Node server separately to a Node-capable host and configure the frontend API URL to that backend.

The old PracticeStore-based login and registration endpoints return `410` in production; the app's login and registration flows must use Firebase Authentication.

## 5. Safe verification checklist

- A new client can register with email/password and consent.
- The profile document ID equals the Firebase Auth UID and its role is `client`.
- Signing in restores the correct portal after a page refresh.
- An account without an authorized profile is signed out and cannot enter a portal.
- A client cannot change their own role to `affiliate` or `admin`.
- An admin account without a matching `admins/{UID}` record is denied admin access.
- Pending, suspended, and deactivated accounts cannot access a protected portal.
- Server API requests include a Firebase ID token and the Node server verifies it using server-only credentials.
- The Firestore rules are published in Firebase Console and tested there; a green GitHub build alone does not deploy or validate live Firestore rules.

Do not merge this branch into `main` or deploy it until the Firebase Console setup, server credentials, and live authentication tests are complete.
