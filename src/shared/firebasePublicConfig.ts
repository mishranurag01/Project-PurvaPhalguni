/**
 * Build-time resolution of the public Firebase Web configuration.
 *
 * `firebase-applet-config.json` supplies the base public config. Releases may
 * override it through `VITE_FIREBASE_CONFIG` (JSON) or individual
 * `VITE_FIREBASE_*` variables. A production build that still resolves to the
 * development project fails closed.
 */

export const DEVELOPMENT_FIREBASE_PROJECT_ID = 'purvaphalguni092';
export const PRODUCTION_FIREBASE_AUTH_DOMAIN = 'purvaphalguni-production.firebaseapp.com';

export interface PublicFirebaseConfig {
  apiKey?: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
}

export type ReleaseEnvironment = 'local' | 'preview' | 'production';

const PUBLIC_FIELDS = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
  'measurementId',
] as const;

const ENV_FIELDS: ReadonlyArray<[keyof PublicFirebaseConfig, string]> = [
  ['apiKey', 'VITE_FIREBASE_API_KEY'],
  ['authDomain', 'VITE_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'VITE_FIREBASE_PROJECT_ID'],
  ['storageBucket', 'VITE_FIREBASE_STORAGE_BUCKET'],
  ['messagingSenderId', 'VITE_FIREBASE_MESSAGING_SENDER_ID'],
  ['appId', 'VITE_FIREBASE_APP_ID'],
  ['measurementId', 'VITE_FIREBASE_MEASUREMENT_ID'],
];

// Firebase project IDs are 6-30 lowercase alphanumerics or hyphens, start with
// a letter and never end with a hyphen.
const PROJECT_ID_PATTERN = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i;

function pickPublicFields(
  input: unknown,
  source: string,
  options: { strict?: boolean } = {},
): Partial<PublicFirebaseConfig> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error(`${source} must be a public Firebase Web config object.`);
  const config: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!(PUBLIC_FIELDS as readonly string[]).includes(key)) {
      // The tracked dev file carries harmless extras; explicit release input
      // must not smuggle in non-public fields.
      if (options.strict) throw new Error(`${source} contains a non-public field: ${key}`);
      continue;
    }
    if (
      typeof value !== 'string' ||
      value.length > 500 ||
      /BEGIN .*PRIVATE KEY|service_account/i.test(value)
    )
      throw new Error(`${source}.${key} must be a short, non-secret string.`);
    if (!value.trim()) {
      if (key === 'projectId' || key === 'authDomain')
        throw new Error(`${source}.${key} is required.`);
      continue;
    }
    config[key] = value;
  }
  return config as Partial<PublicFirebaseConfig>;
}

function validated(config: Partial<PublicFirebaseConfig>): PublicFirebaseConfig {
  const { projectId, authDomain } = config;
  if (!projectId || !PROJECT_ID_PATTERN.test(projectId))
    throw new Error('A valid public Firebase projectId is required.');
  if (
    !authDomain ||
    !HOSTNAME_PATTERN.test(authDomain) ||
    !authDomain.includes('.') ||
    authDomain.includes('..')
  )
    throw new Error('A valid Firebase authDomain hostname is required.');
  return { ...config, projectId, authDomain };
}

/**
 * Resolve the public Firebase Web config for a build.
 *
 * Precedence: `VITE_FIREBASE_CONFIG` (complete replacement) over the tracked
 * base config, then any individual `VITE_FIREBASE_*` override. Production
 * builds reject the development project unless the caller explicitly opts in
 * for a non-release smoke build.
 */
export function resolvePublicFirebaseConfig(
  base: Record<string, unknown>,
  env: Record<string, string | undefined>,
  options: {
    releaseEnvironment?: ReleaseEnvironment;
    allowDevelopmentProject?: boolean;
  } = {},
): PublicFirebaseConfig {
  let resolved: Partial<PublicFirebaseConfig> = pickPublicFields(
    base,
    'firebase-applet-config.json',
  );

  if (env.VITE_FIREBASE_CONFIG) {
    let override: unknown;
    try {
      override = JSON.parse(env.VITE_FIREBASE_CONFIG);
    } catch {
      throw new Error('VITE_FIREBASE_CONFIG must be valid JSON.');
    }
    resolved = pickPublicFields(override, 'VITE_FIREBASE_CONFIG', { strict: true });
  }

  for (const [field, envName] of ENV_FIELDS) {
    const value = env[envName];
    if (value) resolved[field] = value.trim();
  }

  const config = validated(resolved);
  if (
    options.releaseEnvironment === 'production' &&
    config.authDomain !== PRODUCTION_FIREBASE_AUTH_DOMAIN
  ) {
    throw new Error(
      `Production builds must use the Firebase-hosted auth domain (${PRODUCTION_FIREBASE_AUTH_DOMAIN}).`,
    );
  }
  if (
    options.releaseEnvironment === 'production' &&
    config.projectId === DEVELOPMENT_FIREBASE_PROJECT_ID &&
    !options.allowDevelopmentProject
  ) {
    throw new Error(
      'Production builds must not use the development Firebase project ' +
        `(${DEVELOPMENT_FIREBASE_PROJECT_ID}). Set VITE_FIREBASE_CONFIG or ` +
        'the individual VITE_FIREBASE_* values for the production project.',
    );
  }
  return config;
}
