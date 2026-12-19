import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { pathToFileURL } from 'node:url';
import {
  buildProductionBootstrapDocuments,
  PRODUCTION_FIREBASE_PROJECT_ID,
} from './productionFirebaseBootstrapData';

const PRESERVED_ADMIN_DOCUMENT_ID = 'nwCtZHnVY5b0jYy48jA6DDl43Em2';

async function main() {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (projectId !== PRODUCTION_FIREBASE_PROJECT_ID) {
    throw new Error(
      `Refusing to bootstrap Firebase project "${projectId || '(unset)'}". Set FIREBASE_PROJECT_ID=${PRODUCTION_FIREBASE_PROJECT_ID}.`,
    );
  }

  const app = initializeApp({
    credential: applicationDefault(),
    projectId: PRODUCTION_FIREBASE_PROJECT_ID,
  }, 'purvaphalguni-production-bootstrap');

  try {
    const db = getFirestore(app);
    const documents = buildProductionBootstrapDocuments(new Date().toISOString());
    const collections = await db.listCollections();
    const collectionIds = collections.map((collection) => collection.id).sort();
    const unexpectedCollections = collectionIds.filter((id) => id !== 'admins');

    if (unexpectedCollections.length) {
      throw new Error(
        'Refusing to write: unexpected top-level collections exist: ' +
        unexpectedCollections.join(', '),
      );
    }

    if (!collectionIds.includes('admins')) {
      throw new Error(
        'Refusing to write: the expected pre-created production admin record is missing.',
      );
    }

    const adminSnapshot = await db.collection('admins').get();
    const adminIds = adminSnapshot.docs.map((document) => document.id);
    if (
      adminIds.length !== 1 ||
      adminIds[0] !== PRESERVED_ADMIN_DOCUMENT_ID
    ) {
      throw new Error(
        'Refusing to write: admins must contain exactly the pre-created production admin document ' +
        PRESERVED_ADMIN_DOCUMENT_ID + '. Found: ' + (adminIds.join(', ') || '(none)'),
      );
    }

    console.log('Target Firebase project:', PRODUCTION_FIREBASE_PROJECT_ID);
    console.log('Preserving existing admin document: admins/' + PRESERVED_ADMIN_DOCUMENT_ID);
    console.log('Fresh configuration documents:');
    for (const document of documents) console.log(' -', document.path);
    console.log('Customer, Auth profile, booking, payment and historical records: 0');

    if (!process.argv.includes('--apply')) {
      console.log('DRY RUN ONLY. Re-run with --apply to create these documents.');
      return;
    }

    await db.runTransaction(async (transaction) => {
      const refs = documents.map(({ path }) => db.doc(path));
      const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
      const occupied = snapshots
        .map((snapshot, index) => snapshot.exists ? documents[index].path : null)
        .filter((path): path is string => path !== null);
      if (occupied.length) {
        throw new Error(
          'Refusing to overwrite existing bootstrap documents: ' + occupied.join(', '),
        );
      }
      documents.forEach(({ path, data }, index) => transaction.create(refs[index], data));
    });

    console.log('BOOTSTRAP SUCCESS: fresh production configuration created.');
    console.log('Existing production admin document preserved unchanged.');
    console.log('No users, bookings, payments or historical records were created.');
  } finally {
    await app.delete();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('Production Firebase bootstrap failed:', error?.message || error);
    process.exitCode = 1;
  });
}
