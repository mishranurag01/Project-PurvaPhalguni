import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { requireStagingRuntime } from '../../deploy/staging/config';
import { productionOrigin, stagingOrigins } from '../../deploy/staging/policy';
import { validateStagingCredentialFile } from '../server/stagingCredentials';
const env = { NODE_ENV: 'production', RENDER: 'true', STAGING_FIREBASE_PROJECT_ID: 'purvaphalguni092',
  FIREBASE_PROJECT_ID: 'purvaphalguni092', STAGING_FIREBASE_CLASSIFICATION: 'development-only',
  STAGING_FRONTEND_ORIGINS: 'https://test.purvaphalguni.com', STAGING_PROXY_TOKEN: 'x'.repeat(48),
  STUDIO_BACKEND_ENABLED: 'false', NOTIFICATION_DELIVERY_ENABLED: 'false', NOTIFICATION_RECOVERY_ENABLED: 'false' };
test('owner-confirmed development project requires explicit Render acknowledgement; health-only single origin cannot enable APIs', () => {
  assert.deepEqual(requireStagingRuntime(env), [env.STAGING_FRONTEND_ORIGINS]);
  for (const change of [{ STAGING_FIREBASE_CLASSIFICATION: '' }, { RENDER: '' },
    { STUDIO_BACKEND_ENABLED: 'true' }, { FIREBASE_PROJECT_ID: 'wrong-project' },
    { STUDIO_UPI_ACCOUNT_IDS: 'not-enabled' }, { NOTIFICATION_DELIVERY_ENABLED: 'true' },
    { GOOGLE_CLOUD_QUOTA_PROJECT: 'other-project' }])
    assert.throws(() => requireStagingRuntime({ ...env, ...change }));
  assert.throws(() => stagingOrigins(env.STAGING_FRONTEND_ORIGINS));
});
test('owner-approved test and Studio hostnames are excepted; production remains protected', () => {
  assert.equal(productionOrigin('https://test.purvaphalguni.com'), false);
  assert.equal(productionOrigin('https://studio.purvaphalguni.com'), false);
  for (const origin of ['https://purvaphalguni.com', 'https://www.purvaphalguni.com',
    'https://purvaphalguni-test.pages.dev'])
    assert.equal(productionOrigin(origin), true);
});
const fileEnv = { ...env, STAGING_CREDENTIAL_MODE: 'render-secret-file',
  GOOGLE_APPLICATION_CREDENTIALS: '/etc/secrets/firebase-staging.json' };
test('credential environment allows only the explicit Render secret path and still forbids raw JSON/emulators', () => {
  requireStagingRuntime(fileEnv);
  for (const change of [{ GOOGLE_APPLICATION_CREDENTIALS: '/tmp/key.json' },
    { STAGING_CREDENTIAL_MODE: '' }, { FIREBASE_SERVICE_ACCOUNT_JSON: '{}' },
    { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }, { STAGING_CREDENTIAL_MODE: 'unknown' }])
    assert.throws(() => requireStagingRuntime({ ...fileEnv, ...change }));
});
test('secret-file validator accepts a dedicated matching RSA account; rejects credential confusion without disclosing keys', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const data = { type: 'service_account', project_id: env.FIREBASE_PROJECT_ID,
    client_email: `render-staging@${env.FIREBASE_PROJECT_ID}.iam.gserviceaccount.com`,
    token_uri: 'https://oauth2.googleapis.com/token', private_key_id: 'synthetic',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };
  const read = (value: unknown) => (path: string) => {
    assert.equal(path, fileEnv.GOOGLE_APPLICATION_CREDENTIALS); return Buffer.from(JSON.stringify(value));
  };
  validateStagingCredentialFile(fileEnv, read(data));
  for (const patch of [{ project_id: 'other-project' }, { client_email: 'other@example.com' },
    { token_uri: 'https://unapproved.example.com/token' }, { universe_domain: 'unapproved.example.com' },
    { type: 'external_account' }, { private_key: 'INVALID_SYNTHETIC_KEY' },
    { quota_project_id: 'other-project' }, { private_key_id: {} }]) {
    assert.throws(() => validateStagingCredentialFile(fileEnv, read({ ...data, ...patch })), error => {
      assert.equal((error as Error).message.includes('INVALID_SYNTHETIC_KEY'), false);
      return /Invalid Render staging credential file/.test((error as Error).message);
    });
  }
  assert.throws(() => validateStagingCredentialFile(fileEnv, () => { throw new Error('PRIVATE_CANARY'); }), /Invalid Render staging credential file/);
  assert.throws(() => validateStagingCredentialFile(fileEnv, () => Buffer.alloc(65537)), /Invalid Render staging credential file/);
});
