/** Local demonstration only. Real staging/production ingestion needs separate approval. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { getFirebaseAdminServices } from '../src/server/firebaseAdmin';
import { importBankStatement } from '../src/server/bankStatementImport';

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_PROJECT_ID !== 'demo-purvaphalguni') throw new Error('This importer runs only against both local demo emulators.');
  const [statementPath, rowsPath, accountId, provenance] = process.argv.slice(2);
  if (!statementPath || !rowsPath || !accountId || provenance !== 'independently-downloaded-bank-statement') throw new Error('Usage: tsx scripts/importStudioBankStatement.ts <original-bank-export> <normalized-credit-rows.json> <account-alias> independently-downloaded-bank-statement');
  const token = process.env.STUDIO_BANK_IMPORT_ID_TOKEN;
  if (!token) throw new Error('An authenticated operator token is required.');
  const services = getFirebaseAdminServices();
  const identity = await services.auth.verifyIdToken(token, true);
  const [admin, profile] = await Promise.all([services.db.doc('admins/' + identity.uid).get(), services.db.doc('users/' + identity.uid).get()]);
  if (!admin.exists || (profile.exists && ['pending','suspended','deactivated'].includes(profile.get('activeStatus')))) throw new Error('Authorized operator required.');
  const [statement, rows] = await Promise.all([readFile(statementPath), readFile(rowsPath, 'utf8')]);
  const result = await importBankStatement(services.db, identity.uid, accountId, createHash('sha256').update(statement).digest('hex'), JSON.parse(rows));
  console.log(`Imported ${result.imported} credits; ${result.replayed} identical credits already present.`);
}
main().catch(() => { console.error('Bank statement import refused. Check demo emulator routing, account allowlist, bank-export provenance and normalized row schema. No transaction details are logged.'); process.exitCode=1; });
