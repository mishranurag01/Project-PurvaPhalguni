import { prepareServicePublication } from './publicServiceCatalog';
import type { Firestore } from 'firebase-admin/firestore';
import { publicAdminProjection } from './adminPublicProjection';
import { readAdminResource } from './adminResources';
/** Operator-controlled backfill; source and projections commit atomically. No seeding. */
export async function publishPublicReadModels(db: Firestore) {
  await db.doc('administrationSignals/current').set({ profileFeedReady: false }, { merge: true });
  // The private change listener receives profile documents, not just IDs. Native
  // Auth profiles cannot contain credential fields. Refuse legacy datasets before
  // enabling this deployment; never print the offending record or credential.
  const profiles = await db.collection('users').limit(1001).get();
  if (profiles.size > 1000) throw new Error('Profile pagination is required before enabling optimized administration.');
  if (profiles.docs.some(profile => /"(?:password|passwordHash|passwordSalt|passwordAlgorithm)"\s*:/.test(JSON.stringify(profile.data()))))
    throw new Error('Legacy credential fields require owner-reviewed removal before enabling profile change subscriptions.');
  await db.runTransaction(async tx => {
    const keys = ['settings', 'services', 'reviews'] as const;
    const source = await Promise.all(keys.map(key => readAdminResource(db, key, tx)));
    const catalog=await prepareServicePublication(db,tx,source[1].value);
    keys.forEach((key, i) => {if(key!=='services')tx.set(db.doc('publicAdministration/' + key), {
      schemaVersion: 1, value: publicAdminProjection(key, source[i].value),
    });});
    if(catalog.publication)tx.set(catalog.ref,catalog.publication);
    tx.set(db.doc('administrationSignals/current'), { profileFeedReady: true }, { merge: true });
  });
}
