import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductionBootstrapDocuments, PRODUCTION_FIREBASE_PROJECT_ID } from './productionFirebaseBootstrapData';
import { parsePublicServiceCatalog } from '../src/shared/publicServiceCatalog';
import { SERVICE_PRESENTATION } from '../src/services/serviceCatalog';

test('production bootstrap builds only clean business configuration', () => {
  const documents = buildProductionBootstrapDocuments('2026-12-18T00:00:00.000Z');
  const byPath = new Map<string, any>(documents.map((document) => [document.path, document.data]));

  assert.equal(PRODUCTION_FIREBASE_PROJECT_ID, 'purvaphalguni-production');
  assert.deepEqual([...byPath.keys()], [
    'administration/settings',
    'administration/services',
    'publicCatalog/vision',
    'publicSettings/contact',
    'publicAdministration/settings',
    'publicAdministration/reviews',
    'administrationSignals/current',
  ]);

  const settings = byPath.get('administration/settings')!.value;
  assert.equal(settings.brandName, 'PURVAPHALGUNI');
  assert.equal(settings.contactEmail, '');

  const services = byPath.get('administration/services')!.value;
  assert.equal(services.length, 6);
  assert.deepEqual(services.map((service: any) => service.id), SERVICE_PRESENTATION.map((service) => service.id));
  assert.deepEqual(services.map((service: any) => service.price), [399, 499, 799, 1199, 999, 1499]);
  assert.deepEqual(services.map((service: any) => service.isActive), [true, true, false, false, false, false]);

  const catalog = parsePublicServiceCatalog(byPath.get('publicCatalog/vision'), SERVICE_PRESENTATION);
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.revision, 1);
  assert.equal(catalog.services.length, 6);

  assert.deepEqual(byPath.get('publicAdministration/reviews')!.value, []);
  assert.equal(byPath.get('administrationSignals/current')!.profileFeedReady, true);

  const serialized = JSON.stringify(documents);
  for (const forbidden of ['users/', 'admins/', 'bookings/', 'bookingEvents', 'payment', 'adminNotifications']) {
    assert.equal(serialized.includes(forbidden), false, `unexpected seeded data: ${forbidden}`);
  }
});

test('production bootstrap rejects an invalid publication timestamp', () => {
  assert.throws(() => buildProductionBootstrapDocuments('not-a-date'), /valid publication timestamp/);
});
