import { loopbackEmulatorHost } from '../shared/emulatorHosts';
/**
 * Firebase Client SDK Initialization & Error Handling
 * Prefers the build-time public Firebase config when Vite supplies one (release
 * builds), then the Studio config, then the tracked development project.
 */

import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Emulator routing is enabled only when the Firebase CLI explicitly supplies its
// emulator environment variables. Production/browser initialization is unchanged.
const hasNodeProcess = typeof process !== 'undefined';
// A bundled `process` shim (from server-side imports) must not make a browser
// build read Node-only emulator settings: in the browser only the Vite defines
// apply, outside it only the CLI environment.
const inBrowser = typeof window !== 'undefined';
// Studio builds may opt into loopback-only demo emulators. Public builds leave
// these defines absent and retain their existing configuration/behavior.
// Node-side imports (tsx, tests, the server) have no `import.meta.env`, so it
// must stay optional: only Vite replaces it with a defined object.
const studioEmulators = import.meta.env?.VITE_STUDIO_LOCAL_EMULATORS === 'true';
if (studioEmulators && inBrowser && !['localhost','127.0.0.1','[::1]'].includes(window.location.hostname)) {
  throw new Error('The local Studio build can run only on a loopback host.');
}
const studioConfig = import.meta.env?.VITE_STUDIO_FIREBASE_CONFIG;
// Vite resolves the release public config at build time. It carries the public
// Web API key and, for a production build, the production project ID.
const buildConfig = import.meta.env?.VITE_FIREBASE_PUBLIC_CONFIG_JSON;
// The web API key is a public client identifier, but it is still kept out of
// version control: builds receive it as VITE_FIREBASE_API_KEY (see .env.example).
const configuredApiKey = import.meta.env?.VITE_FIREBASE_API_KEY
  || (!inBrowser && hasNodeProcess ? process.env.VITE_FIREBASE_API_KEY : undefined);
const selectedConfig = studioConfig
  ? JSON.parse(studioConfig)
  : buildConfig
    ? JSON.parse(buildConfig)
    : { ...firebaseConfig, apiKey: configuredApiKey };
const authEmulatorHost = inBrowser
  ? (studioEmulators ? (import.meta.env?.VITE_STUDIO_AUTH_EMULATOR_HOST || '127.0.0.1:9099') : undefined)
  : (hasNodeProcess ? process.env.FIREBASE_AUTH_EMULATOR_HOST : undefined);
const firestoreEmulatorHost = inBrowser
  ? (studioEmulators ? (import.meta.env?.VITE_STUDIO_FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080') : undefined)
  : (hasNodeProcess ? process.env.FIRESTORE_EMULATOR_HOST : undefined);
const emulatorProjectId = authEmulatorHost || firestoreEmulatorHost
  ? (!inBrowser && hasNodeProcess ? process.env.GCLOUD_PROJECT : selectedConfig.projectId)
  : undefined;

if (authEmulatorHost) loopbackEmulatorHost(authEmulatorHost);
if (firestoreEmulatorHost) loopbackEmulatorHost(firestoreEmulatorHost);

if (!selectedConfig.apiKey) {
  // Emulators and Node-side tests accept any key, so they get a demo value.
  // A real browser build without VITE_FIREBASE_API_KEY must fail loudly instead
  // of shipping a site whose sign-in is silently broken.
  if (emulatorProjectId || hasNodeProcess) {
    selectedConfig.apiKey = 'demo-emulator-key';
  } else {
    throw new Error('Firebase Web API key is not configured: set VITE_FIREBASE_API_KEY for this build (see .env.example).');
  }
}

// The CLI's demo project ID keeps local tests isolated from the configured live project.
export const app = initializeApp(
  emulatorProjectId
    ? { ...selectedConfig, projectId: emulatorProjectId }
    : selectedConfig
);

// Use the default Firestore database for this Firebase project.
// Loopback browser emulators use long polling to avoid streamed WebChannel stalls
// in the acceptance harness. Production and Node clients keep SDK defaults.
export const db = typeof window !== 'undefined' && firestoreEmulatorHost
  ? initializeFirestore(app, { experimentalForceLongPolling: true })
  : getFirestore(app);

// Initialize Firebase Auth with Firebase-managed browser-local persistence.
// Firebase owns its token storage; the application never reads or writes auth tokens.
export const auth = getAuth(app);
export const authPersistenceReady = typeof window !== 'undefined'
  ? setPersistence(auth, browserLocalPersistence)
  : Promise.resolve();
// Attach a handler immediately to avoid an unhandled rejection before the first
// auth operation awaits this promise. Callers still receive the original failure.
void authPersistenceReady.catch(() => undefined);

if (authEmulatorHost) {
  connectAuthEmulator(auth, `http://${authEmulatorHost}`, { disableWarnings: true });
}

if (firestoreEmulatorHost) {
  const separator = firestoreEmulatorHost.lastIndexOf(':');
  const host = firestoreEmulatorHost.slice(0, separator);
  const port = Number(firestoreEmulatorHost.slice(separator + 1));
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid FIRESTORE_EMULATOR_HOST. Expected host:port.');
  }
  connectFirestoreEmulator(db, host, port);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // A missing document or a permission-denied response still confirms that
    // the client reached Firestore; security rules may intentionally deny it.
    return true;
  }
}
