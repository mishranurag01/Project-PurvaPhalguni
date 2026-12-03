/** Explicit staging-operator command; never called by app startup or a public API. */
import { requireStagingRuntime } from '../deploy/staging/config';
import { validateStagingCredentialFile } from '../src/server/stagingCredentials';
requireStagingRuntime(process.env);
validateStagingCredentialFile(process.env);
if (process.env.STUDIO_BACKEND_ENABLED !== 'false') throw new Error('Publish staging read models with the backend gate disabled.');
const { getFirebaseAdminServices } = await import('../src/server/firebaseAdmin');
const { publishPublicReadModels } = await import('../src/server/publicReadModels');
const { deleteApp } = await import('firebase-admin/app');
const services = getFirebaseAdminServices();
try { await publishPublicReadModels(services.db); }
finally { await deleteApp(services.app); }
console.log('Published the three sanitized staging public read models. No private records were exported.');
