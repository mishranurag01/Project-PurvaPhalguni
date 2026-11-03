/** Run inside the existing Render service only after approval to run/redeploy.
 * One reserved diagnostic document read + synthetic Auth lookup + read-only IAM
 * testIamPermissions. No record/identity is created, changed, listed or deleted.
 */
import { requireStagingRuntime } from '../deploy/staging/config';
import { validateStagingCredentialFile } from '../src/server/stagingCredentials';
import { stagingPermissionProbe, STAGING_REQUIRED_PERMISSIONS } from '../src/server/stagingPermissionProbe';
requireStagingRuntime(process.env);
if (process.env.RENDER !== 'true' || process.env.STUDIO_BACKEND_ENABLED !== 'false' ||
  process.env.STAGING_CREDENTIAL_MODE !== 'render-secret-file' ||
  process.env.STAGING_FIREBASE_PROJECT_ID !== 'purvaphalguni092')
  throw new Error('Read-only probe requires the disabled, credential-validated Render development service.');
validateStagingCredentialFile(process.env);
const { getFirebaseAdminServices } = await import('../src/server/firebaseAdmin');
const { deleteApp } = await import('firebase-admin/app');
const { randomUUID } = await import('node:crypto');
const services = getFirebaseAdminServices();
try {
  const result = await stagingPermissionProbe({
    lookupSyntheticUser: () => services.auth.getUser('phase74-probe-' + randomUUID()),
    readDiagnosticDocument: () => services.db.doc('stagingDiagnostics/phase74-permission-probe').get(),
    inspectOwnPermissions: async () => {
      const credential = services.app.options.credential;
      if (!credential) throw new Error('Credential unavailable');
      const token = await credential.getAccessToken();
      // Token stays in memory/Authorization only; no URLs/logs/output include it.
      const response = await fetch('https://cloudresourcemanager.googleapis.com/v1/projects/purvaphalguni092:testIamPermissions', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: STAGING_REQUIRED_PERMISSIONS }), signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Permission metadata unavailable');
      const data = await response.json() as { permissions?: string[] };
      if (!Array.isArray(data.permissions)) throw new Error('Permission metadata unavailable');
      return data.permissions;
    },
  });
  console.log(JSON.stringify(result)); // Booleans/permission names only, no private records.
  if (!result.passed) process.exitCode = 1;
} finally { await deleteApp(services.app); }
