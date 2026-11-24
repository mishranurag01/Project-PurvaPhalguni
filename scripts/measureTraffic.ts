/** Comparable five-minute synthetic replays, real loopback HTTP + emulator operations.
 * No cloud credentials, real visitors, provider calls, or response contents in output.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Server } from 'node:http';
import { configureStudioEmulators } from './studioEmulatorGuard';
import { instrumentFirestore, type DatabaseCounters } from './trafficInstrumentation';
import { changeRefresh } from '../src/services/changeRefresh';
import { subscribePublicReadModel } from '../src/services/publicSubscription';
configureStudioEmulators();
process.env.GCLOUD_PROJECT = 'demo-purvaphalguni';
const baseline = '6c54e3c';
const baselineRoot = mkdtempSync(path.join(tmpdir(), 'purva-traffic-baseline-'));
const archive = execFileSync('git', ['archive', baseline, 'src', 'package.json', 'tsconfig.json', 'firebase-applet-config.json'], { maxBuffer: 32 * 1024 * 1024 });
execFileSync('tar', ['-x', '-C', baselineRoot], { input: archive });
symlinkSync(path.resolve('node_modules'), path.join(baselineRoot, 'node_modules'), 'dir');
for (const file of ['src/services/adminPublic.ts', 'src/components/admin/UnifiedAdminWorkspace.tsx', 'src/components/admin/StudioManagementPanel.tsx', 'src/components/admin/ManualUpiReconciliationPanel.tsx'])
  assert.match(execFileSync('git', ['show', `${baseline}:${file}`], { encoding: 'utf8' }), /5000/);
const current = await import('../src/server/app');
const currentServices = (await import('../src/server/firebaseAdmin')).getFirebaseAdminServices();
const old = await import(pathToFileURL(path.join(baselineRoot, 'src/server/app.ts')).href);
const oldServices = (await import(pathToFileURL(path.join(baselineRoot, 'src/server/firebaseAdmin.ts')).href)).getFirebaseAdminServices();
const originalDb = currentServices.db;
const { initializeApp } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const { DEMO_SETTINGS, DEMO_SERVICES } = await import('../src/services/demoData');
const { servicePriceAcknowledgement } = await import('../src/shared/publicServiceCatalog');
const serviceAPrice = servicePriceAcknowledgement(DEMO_SERVICES.find(service => service.id === 'service-a') as any);
const { publishPublicReadModels } = await import('../src/server/publicReadModels');
const { ApiRequestBudget, DEFAULT_API_LIMITS } = await import('../src/server/apiRateLimit');
const runId = Date.now().toString(36);
const admin = 'traffic-admin-' + runId, client = 'traffic-client-' + runId;
async function identity(uid: string) {
  await currentServices.auth.createUser({ uid, email: uid + '@example.test', emailVerified: true });
  const token = await currentServices.auth.createCustomToken(uid);
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, returnSecureToken: true }),
  });
  const result = await response.json() as { idToken: string };
  assert.ok(result.idToken); return result.idToken;
}
const adminToken = await identity(admin), clientToken = await identity(client);
const results: any[] = [];
for (const optimized of [false, true]) {
  // Separate disposable demo projects give both cohorts identical starting data.
  // Auth remains the root demo emulator; no browser or live project is involved.
  const cohort = optimized ? 'optimized' : 'baseline';
  const rawDb = getFirestore(initializeApp({ projectId: 'demo-traffic-' + runId + '-' + cohort }, 'traffic-' + runId + '-' + cohort));
  // Synthetic fixtures are equal in both runs; setup is outside the measured window.
  await rawDb.doc('admins/' + admin).set({ enabled: true });
  for (const [index, uid] of [admin, client, ...Array.from({ length: 8 }, (_, i) => 'traffic-profile-' + i)].entries())
    await rawDb.doc('users/' + uid).set({ id: uid, role: index === 0 ? 'admin' : 'client', name: 'Synthetic operator fixture', email: 'fixture@example.test', consentGiven: true, consentWithdrawn: false });
  await rawDb.doc('administration/settings').set({ value: DEMO_SETTINGS });
  await rawDb.doc('administration/services').set({ value: DEMO_SERVICES });
  await rawDb.doc('administration/reviews').set({ value: [] });
  await rawDb.doc('publicCatalog/vision').set({ services: DEMO_SERVICES });
  await rawDb.doc('publicSettings/contact').set({ contactEmail: '', contactPhone: '', officeLocation: '' });
  await rawDb.doc('notificationPreferences/' + admin).set({ emailEnabled: false });
  const seed = rawDb.batch();
  for (let i = 0; i < 150; i++) seed.set(rawDb.doc('administrationEvents/traffic-history-' + i), { actorId: admin, resource: 'fixture', at: '2026-01-01T00:00:00.000Z', action: 'synthetic' });
  for (let i = 0; i < 190; i++) seed.set(rawDb.doc('bookingSlots/traffic-slot-' + i), {
    enabled: true, bookingId: null, practitionerId: 'synthetic-practitioner', serviceId: 'service-a',
    startAt: i < 180 ? '2020-01-01T00:00:00.000Z' : '2099-01-01T14:00:00.000Z',
    endAt: i < 180 ? '2020-01-01T01:00:00.000Z' : '2099-01-01T15:00:00.000Z', timezone: 'Etc/UTC',
  });
  await seed.commit();
  await publishPublicReadModels(rawDb);
  const counters: DatabaseCounters = { reads: 0, writes: 0, transactionAttempts: 0 };
  const services = optimized ? currentServices : oldServices;
  services.db = instrumentFirestore(rawDb, counters);
  const app = (optimized ? current : old).createApp();
  let virtualTime = 0;
  // Same real limits, clock advanced with the replay rather than disabling budgets.
  app.locals.apiRequestBudget = new ApiRequestBudget({ ...DEFAULT_API_LIMITS }, () => virtualTime);
  const server = await new Promise<Server>(resolve => { const listening = app.listen(0, '127.0.0.1', () => resolve(listening)); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  let requests = 0, bytes = 0, durationMs = 0, bookingId = 'traffic-review-fixture';
  const byRoute: Record<string, number> = {};
  const routeWork: Record<string, { requests: number; reads: number; writes: number; bytes: number; durationMs: number }> = {};
  let adminState: any;
  let selectedResources = '';
  async function api(route: string, method = 'GET', body?: unknown, asClient = false) {
    requests++;
    const group = route.split('?')[0].replace(/\/bookings\/[^/]+/, '/bookings/:id');
    byRoute[method + ' ' + group] = (byRoute[method + ' ' + group] || 0) + 1;
    const start = performance.now();
    const readStart = counters.reads, writeStart = counters.writes;
    const response = await fetch(base + route, { method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (asClient ? clientToken : adminToken) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text(); bytes += Buffer.byteLength(text); durationMs += performance.now() - start;
    const sample = routeWork[method + ' ' + group] ||= { requests: 0, reads: 0, writes: 0, bytes: 0, durationMs: 0 };
    sample.requests++; sample.reads += counters.reads - readStart; sample.writes += counters.writes - writeStart;
    sample.bytes += Buffer.byteLength(text); sample.durationMs += performance.now() - start;
    if (!response.ok) {
      let detail = '';
      try { detail = String((JSON.parse(text) as any).error || ''); } catch { /* non-JSON error body */ }
      assert.fail(`Synthetic ${group} ${method} ${route} failed with ${response.status}${detail ? ': ' + detail : ''}`);
    }
    return JSON.parse(text);
  }
  const drain = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
  const readers = [
    async () => { adminState = { ...adminState, ...await api('/api/studio/administration' + selectedResources) }; },
    async () => { await api('/api/studio/templates'); },
    async () => { await api('/api/studio/notification-devices/preferences'); },
    async () => { await api('/api/studio/bookings/' + bookingId + '/payment-review'); const slots = await api('/api/studio/slots'); assert.equal(slots.length, 10, 'both cohorts must return the same ten available slots'); },
  ];
  const controls = readers.map(read => changeRefresh(read, () => true, callback => setTimeout(callback, 0)));
  const pending: Promise<unknown>[] = [];
  const stopPublic = optimized ? subscribePublicReadModel({
    listen: (key, next) => { pending.push(services.db.doc('publicAdministration/' + key).get().then((snapshot: any) => next(snapshot.get('value')))); return () => {}; },
    apply: () => {}, fallback: () => api('/api/administration-public'),
  }) : () => {};
  try {
    await Promise.all(pending);
    await services.db.doc('admins/' + admin).get();
    await services.db.doc('users/' + admin).get();
    await services.db.collection('bookings').orderBy('createdAt', 'desc').limit(100).get();
    await services.db.collection('adminNotifications').orderBy('createdAt', 'desc').limit(100).get();
    if (!optimized) {
      await services.db.doc('publicCatalog/vision').get();
      await services.db.doc('publicSettings/contact').get();
    }
    if (optimized) {
      // Read costs of initial signal/profile subscriptions, emulated with identical gets.
      await Promise.all(['administrationSignals/current', 'studioSignals/templates', 'studioSignals/slots', 'studioPreferenceSignals/' + admin].map(ref => services.db.doc(ref).get()));
      const roster = await services.db.collection('users').limit(1001).get();
      // Same read callbacks as change-driven consumers; logical-time replay controls events.
      for (const control of controls) { control.trigger(); await control.idle(); }
      // The users subscription invalidates once on its first server snapshot.
      const patch = await api('/api/studio/administration?resources=users&userIds=' + encodeURIComponent(JSON.stringify(roster.docs.map((record: any) => record.id))));
      assert.equal(patch.userChanges.length, 10);
    }
    for (let frame = 0; frame < 60; frame++) {
      virtualTime = frame * 5000;
      if (!optimized) {
        await api('/api/administration-public');
        await readers[0](); await readers[1](); await readers[3]();
        if (frame % 6 === 0) await readers[2]();
      }
      if (frame % 12 === 0) await api('/api/studio/session');
      if (frame === 12) {
        // The baseline cohort must not receive fields its older validator rejects.
        const input = { workflow: 'unpaid_request', idempotencyKey: 'traffic-request-' + runId + '-' + optimized, serviceId: 'service-a', clientName: 'Synthetic client', clientPhone: '', whatsappConsent: false, date: '2099-01-01', time: '14:00', timezone: 'Etc/UTC', consentVersion: 'v2.4', consentAccepted: true, nonMedicalConfirmed: true, clientIntention: '', birthDetails: { date: '2000-01-01', time: '12:00', city: 'Example', latitude: 12, longitude: 77 }, ...(optimized ? { priceAcknowledgement: serviceAPrice } : {}) };
        bookingId = (await api('/api/bookings', 'POST', input, true)).id;
        await api('/api/studio/bookings/' + bookingId + '/actions', 'POST', { action: 'review', version: 1, reason: 'Synthetic review', operationId: 'traffic-review-operation-' + runId });
        await api('/api/studio/bookings/' + bookingId + '/actions', 'POST', { action: 'cancel', version: 2, reason: 'Synthetic cancellation', operationId: 'traffic-cancel-operation-' + runId });
        await api('/api/bookings', 'POST', input, true); // Same idempotency key retry.
        if (optimized) { controls[3].trigger(); await controls[3].idle(); }
      }
      if (frame === 24) {
        const value = structuredClone(adminState.services.value);
        value[0].visionPricing.showOriginal = !value[0].visionPricing.showOriginal;
        await api('/api/studio/administration/services', 'PUT', { value, version: adminState.services.version });
        if (optimized) {
          await services.db.doc('publicAdministration/services').get();
          await services.db.doc('administrationSignals/current').get();
          selectedResources = '?resources=services';
          controls[0].trigger(); await controls[0].idle();
        }
      }
      if (frame === 36) {
        await api('/api/studio/notification-devices/preferences', 'PUT', { emailEnabled: true });
        if (optimized) { await services.db.doc('studioPreferenceSignals/' + admin).get(); controls[2].trigger(); await controls[2].idle(); }
      }
      if (frame === 48) {
        // Rule-permitted client name edit, represented by the equivalent emulator write.
        await services.db.doc('users/' + client).update({ name: 'Updated synthetic name' });
        if (optimized) {
          await services.db.doc('users/' + client).get();
          const patch = await api('/api/studio/administration?resources=users&userIds=' + encodeURIComponent(JSON.stringify([client])));
          assert.equal(patch.userChanges.length, 1);
          assert.equal(patch.userChanges[0].value.name, 'Updated synthetic name');
        }
      }
    }
    await drain();
    results.push({ mode: optimized ? 'optimized' : 'baseline', virtualMinutes: 5, apiRequests: requests, responseBytes: bytes,
      totalHttpDurationMs: +durationMs.toFixed(2), meanHttpDurationMs: +(durationMs / requests).toFixed(2),
      repeatedReadRequests: Object.entries(byRoute).filter(([route]) => route.startsWith('GET ')).reduce((sum, [, count]) => sum + Math.max(0, count - 1), 0),
      byRoute, routeWork, emulatorDocumentReads: counters.reads, committedWrites: counters.writes, transactionAttempts: counters.transactionAttempts,
      externalJHoraCalls: 0, externalJHoraNote: 'Not exercised: unchanged direct provider integration; no synthetic birth data sent externally',
      measurement: 'Real loopback HTTP/emulator operations; virtual workflow cadence; initial client-listener read equivalents included, Security Rules dependent-read billing excluded' });
  } finally {
    stopPublic(); controls.forEach(control => control.stop());
    services.db = originalDb;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rawDb.terminate();
  }
}
const before = results[0], after = results[1];
const reduction = (a: number, b: number) => +(100 * (1 - b / a)).toFixed(2);
const report = { baselineCommit: baseline, generatedAt: new Date().toISOString(), results,
  reductions: { apiPercent: reduction(before.apiRequests, after.apiRequests), readsPercent: reduction(before.emulatorDocumentReads, after.emulatorDocumentReads), bytesPercent: reduction(before.responseBytes, after.responseBytes) },
};
assert.ok(report.reductions.apiPercent >= 75, 'Comparable workload must reduce API invocations by at least 75%');
assert.ok(report.reductions.readsPercent >= 75, 'Comparable workload must reduce observed document reads by at least 75%');
const output = process.env.TRAFFIC_ARTIFACT_DIR || '/tmp/purva-traffic-artifacts';
mkdirSync(output, { recursive: true });
writeFileSync(path.join(output, 'measurement.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
