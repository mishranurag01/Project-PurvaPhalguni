/** Node-only, fail-closed validation. Never return or log credential contents. */
import { readFileSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';
export function validateStagingCredentialFile(env: NodeJS.ProcessEnv,
  read: (path: string) => Buffer = path => readFileSync(path)) {
  if (env.STAGING_CREDENTIAL_MODE !== 'render-secret-file') return;
  try {
    if (env.RENDER !== 'true' || env.GOOGLE_APPLICATION_CREDENTIALS !== '/etc/secrets/firebase-staging.json') throw new Error();
    const bytes = read(env.GOOGLE_APPLICATION_CREDENTIALS);
    if (bytes.byteLength > 65536) throw new Error();
    const data = JSON.parse(bytes.toString('utf8'));
    const project = env.STAGING_FIREBASE_PROJECT_ID;
    if (!project || data.type !== 'service_account' || data.project_id !== project ||
      data.client_email !== `render-staging@${project}.iam.gserviceaccount.com` ||
      data.token_uri !== 'https://oauth2.googleapis.com/token' ||
      (data.quota_project_id !== undefined && data.quota_project_id !== project) ||
      (data.universe_domain !== undefined && data.universe_domain !== 'googleapis.com') ||
      typeof data.private_key !== 'string' || typeof data.private_key_id !== 'string' ||
      !data.private_key_id || data.private_key_id.length > 256) throw new Error();
    const key = createPrivateKey(data.private_key);
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength || 0) < 2048) throw new Error();
  } catch {
    throw new Error('Invalid Render staging credential file: verify dedicated account, matching project, Google endpoint and RSA key.');
  }
}
