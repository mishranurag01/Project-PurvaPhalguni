/**
 * Trusted Firebase Admin SDK bootstrap for server-side token verification.
 *
 * Credentials must be supplied by the hosting environment. Never commit service
 * account JSON or private keys to the repository or expose them to the browser.
 *
 * Supported credentials:
 * - FIREBASE_SERVICE_ACCOUNT_JSON: JSON service-account secret configured by host.
 * - Application Default Credentials (e.g. GOOGLE_APPLICATION_CREDENTIALS or a
 *   supported Google Cloud runtime identity).
 */
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export interface FirebaseAdminServices {
  app: App;
  auth: Auth;
  db: Firestore;
}

let cachedServices: FirebaseAdminServices | undefined;

export function getFirebaseAdminServices(): FirebaseAdminServices {
  if (cachedServices) return cachedServices;

  const projectId = process.env.FIREBASE_PROJECT_ID || 'purvaphalguni092';
  const appName = 'purvaphalguni-server';
  const existingApp = getApps().find((candidate) => candidate.name === appName);
  let app = existingApp;

  if (!app) {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const credential = serviceAccountJson
      ? cert(JSON.parse(serviceAccountJson))
      : applicationDefault();

    app = initializeApp({ credential, projectId }, appName);
  }

  cachedServices = {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
  };
  return cachedServices;
}
