import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const PROJECT_ID = 'purvaphalguni-production';
const apply = process.argv.includes('--apply');
const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const db = getFirestore(app);
const ids = ['service-c','service-a','service-m','service-ma','service-mca','service-mac'];

function cleanServices(raw: unknown) {
  if (!Array.isArray(raw) || raw.length !== 6) throw new Error('Expected exactly six service records.');
  const seen = new Set<string>();
  return raw.map((entry: any) => {
    if (!entry || typeof entry !== 'object' || !ids.includes(entry.id) || seen.has(entry.id)) throw new Error('Unexpected or duplicate service identity.');
    seen.add(entry.id);
    const { duration: _duration, durationMinutes: _durationMinutes, ...service } = entry;
    const legacyAvailability = service.visionPricing?.serviceEnabled;
    const isActive = typeof service.isActive === 'boolean' ? service.isActive : legacyAvailability === true;
    if (!service.visionPricing || typeof isActive !== 'boolean') throw new Error('Service availability or pricing is missing.');
    const { serviceEnabled: _legacyServiceEnabled, ...visionPricing } = service.visionPricing;
    return { ...service, isActive, visionPricing };
  }).sort((a,b) => ids.indexOf(a.id)-ids.indexOf(b.id));
}

const adminRef = db.doc('administration/services');
const publicRef = db.doc('publicCatalog/vision');
const [adminSnap, publicSnap] = await Promise.all([adminRef.get(), publicRef.get()]);
if (!adminSnap.exists || !publicSnap.exists) throw new Error('Both administration/services and publicCatalog/vision must exist.');
const rawAdminServices = adminSnap.get('value');
const rawPublicServices = publicSnap.get('services');
const legacyDurationFields = [...rawAdminServices, ...rawPublicServices].reduce((n, s: any) =>
  n + Number('duration' in s) + Number('durationMinutes' in s), 0);
const adminServices = cleanServices(rawAdminServices);
const publicServices = cleanServices(rawPublicServices);
if (JSON.stringify(adminServices.map(s=>[s.id,s.isActive,s.price])) !== JSON.stringify(publicServices.map(s=>[s.id,s.isActive,s.price])))
  throw new Error('Private and public service catalogues disagree. Reconcile them before migration.');
const publicData = publicSnap.data()!;
const revision = Number.isSafeInteger(publicData.revision) ? publicData.revision + 1 : 1;
console.log(JSON.stringify({ project: PROJECT_ID, apply, privateServices: adminServices.length, publicServices: publicServices.length,
  enabled: adminServices.filter(s=>s.isActive).map(s=>s.id), disabled: adminServices.filter(s=>!s.isActive).map(s=>s.id),
  legacyDurationFields }, null, 2));
if (apply) {
  await db.runTransaction(async tx => {
    const [a,p] = await Promise.all([tx.get(adminRef),tx.get(publicRef)]);
    if (!a.exists || !p.exists) throw new Error('Catalog disappeared during migration.');
    const currentAdmin = cleanServices(a.get('value'));
    const currentPublic = cleanServices(p.get('services'));
    if (JSON.stringify(a.get('value')) !== JSON.stringify(rawAdminServices) ||
        JSON.stringify(p.data()?.services) !== JSON.stringify(rawPublicServices) ||
        p.get('revision') !== publicData.revision || p.get('publishedAt') !== publicData.publishedAt ||
        JSON.stringify(currentAdmin)!==JSON.stringify(adminServices) || JSON.stringify(currentPublic)!==JSON.stringify(publicServices))
      throw new Error('Catalog changed after preview; rerun migration.');
    tx.update(adminRef, { value: adminServices, updatedAt: new Date().toISOString(), updatedBy: 'service-catalog-duration-removal' });
    tx.set(publicRef, { ...publicData, schemaVersion: 1, revision, publishedAt: new Date().toISOString(), services: publicServices });
    tx.set(db.doc('administrationSignals/current'), { services: FieldValue.increment(1) }, { merge: true });
  });
  console.log('Migration applied. Existing bookings and payment records were not modified.');
} else console.log('Dry run only. Re-run with --apply to write the two service catalog documents.');
