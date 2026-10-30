import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { importBankStatement } from '../server/bankStatementImport';
import { evidenceId, rupeesToPaise } from '../server/manualReconciliation';
import { validTemplateUpdate } from '../server/studio';

let server: Server;
let base: string;
let adminToken: string;
let clientToken: string;
let affiliateToken: string;

before(async () => {
  // Never initialize Admin SDK for this suite without both local emulators.
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = 'demo-purvaphalguni';
  process.env.STUDIO_BACKEND_ENABLED = 'true';
  const { auth, db } = getFirebaseAdminServices();
  async function token(uid: string) {
    await auth.createUser({ uid, email: uid + '@example.test' });
    const customToken = await auth.createCustomToken(uid);
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    });
    const data = await response.json() as { idToken: string };
    assert.ok(data.idToken);
    return data.idToken;
  }
  adminToken = await token('studio-admin');
  clientToken = await token('studio-client');
  affiliateToken = await token('studio-affiliate');
  await db.doc('admins/studio-admin').set({});
  await db.doc('users/studio-client').set({ role: 'admin' }); // forged role is insufficient
  await db.doc('users/studio-affiliate').set({ role: 'affiliate' });
  await db.doc('studioTemplates/request_received').delete();
  await db.doc('adminNotifications/studio-event').set({ title: 'Review needed', readBy: ['other-admin'] });
  await new Promise<void>(resolve => {
    server = createApp().listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as {port: number}).port}/api/studio`;
});
after(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
async function request(path: string, token?: string, method = 'GET', body?: unknown) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
}

test('Studio requires Firebase admin authority; flags fail closed', async () => {
  assert.equal((await request('/templates')).status, 401);
  assert.equal((await request('/templates', 'legacy-session')).status, 401);
  assert.equal((await request('/templates', clientToken)).status, 403);
  assert.equal((await request('/templates', affiliateToken)).status, 403);
  process.env.STUDIO_BACKEND_ENABLED = 'false';
  assert.equal((await request('/templates', adminToken)).status, 503);
  process.env.STUDIO_BACKEND_ENABLED = 'true';
});
test('template saves persist and stale/concurrent versions cannot overwrite', async () => {
  const initial = await request('/templates', adminToken);
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  const templates = await initial.json() as {id: string; version: number}[];
  assert.equal(templates.find(t => t.id === 'request_received')?.version, 0);
  const saves = await Promise.all(['Hello {{name}}', 'Hi {{name}}'].map(body => request('/templates/request_received', adminToken, 'PUT', { body, version: 0 })));
  assert.deepEqual(saves.map(r => r.status).sort(), [200, 409]);
  const { db } = getFirebaseAdminServices();
  const saved = await db.doc('studioTemplates/request_received').get();
  assert.equal(saved.get('version'), 1);
  assert.equal(saved.get('updatedBy'), 'studio-admin');
  assert.ok(saved.get('updatedAt').endsWith('Z'));
  assert.equal((await request('/templates/request_received', adminToken, 'PUT', { body: 'x', version: 1, paymentStatus: 'paid' })).status, 400);
});
test('read receipts are idempotent and preserve other admin receipts', async () => {
  for (let i = 0; i < 2; i++) assert.equal((await request('/notifications/studio-event/read', adminToken, 'PATCH', { read: true })).status, 200);
  const { db } = getFirebaseAdminServices();
  assert.deepEqual((await db.doc('adminNotifications/studio-event').get()).get('readBy'), ['other-admin', 'studio-admin']);
  assert.equal((await request('/notifications/studio-event/read', adminToken, 'PATCH', { read: false })).status, 200);
  assert.deepEqual((await db.doc('adminNotifications/studio-event').get()).get('readBy'), ['other-admin']);
  assert.equal((await request('/notifications/studio-event/read', clientToken, 'PATCH', { read: true })).status, 403);
  assert.equal((await request('/notifications/studio-event/read', adminToken, 'PATCH', { read: true, readBy: ['forged'] })).status, 400);
  assert.equal((await request('/notifications/missing/read', adminToken, 'PATCH', { read: true })).status, 404);
});
test('unpaid request intake is authenticated, atomic and idempotent; management cannot verify payments', async () => {
  const { db } = getFirebaseAdminServices();
  await db.doc('users/studio-client').set({ id: 'studio-client', role: 'client', consentGiven: true });
  await db.doc('publicCatalog/vision').set({ services: [{ id: 'service-a', currency: 'INR', isActive: true, price: 499,
    visionPricing: { original: 799, discounted: 499, festive: 9, serviceEnabled: true } }] });
  const input = { workflow: 'unpaid_request', idempotencyKey: 'test-request-000001', serviceId: 'service-a',
    clientName: 'Private Client', clientPhone: '+919876543210', whatsappConsent: true,
    date: '2099-01-01', time: '14:00', timezone: 'Etc/UTC', consentVersion: 'v2.4', consentAccepted: true, nonMedicalConfirmed: true,
    clientIntention: 'Private intention', birthDetails: { date: '2000-01-01', time: '12:00', city: 'Private City', latitude: 0, longitude: 0 } };
  const intake = (token?: string, body: unknown = input) => fetch(base.replace('/studio', '') + '/bookings', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {}) }, body: JSON.stringify(body),
  });
  assert.equal((await intake()).status, 401);
  assert.equal((await intake(affiliateToken)).status, 403);
  for (const forged of [{paymentStatus:'paid'}, {status:'confirmed'}, {amount:1}, {clientId:'victim'}]) {
    assert.equal((await intake(clientToken, {...input, ...forged})).status, 400);
  }
  assert.equal((await intake(clientToken, {...input, consentAccepted:false})).status, 400);
  assert.equal((await intake(clientToken, {...input, serviceId:'service-m'})).status, 409);
  assert.equal((await intake(clientToken, {...input, date:'2001-01-01'})).status, 400);
  const results = await Promise.all([intake(clientToken), intake(clientToken)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
  const receipt = await results[0].json() as {id: string; status: string; paymentStatus: string};
  assert.equal(receipt.status, 'pending_verification'); assert.equal(receipt.paymentStatus, 'pending');
  const stored = await db.doc('bookings/' + receipt.id).get();
  assert.equal(stored.get('clientId'), 'studio-client'); assert.equal(stored.get('clientEmail'), 'studio-client@example.test');
  assert.equal(stored.get('amount'), 499); assert.equal(stored.get('currency'), 'INR');
  assert.equal(stored.get('requestedStartAt'), '2099-01-01T14:00:00.000Z');
  assert.equal(stored.get('appointmentTimezone'), 'Etc/UTC');
  assert.ok(stored.get('consentSnapshot.agreedAt')); assert.ok(stored.get('whatsappConsentAt'));
  let events = await db.collection('adminNotifications').where('bookingId', '==', receipt.id).get();
  assert.equal(events.size, 1); assert.ok(!JSON.stringify(events.docs[0].data()).includes('Private'));
  assert.equal((await intake(clientToken, {...input, clientName:'Changed'})).status, 409);
  const action = { action: 'review', version: 1, reason: 'Reviewed request', operationId: 'review-operation-001' };
  assert.equal((await request(`/bookings/${receipt.id}/actions`, clientToken, 'POST', action)).status, 403);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', {...action, action:'confirm'})).status, 400);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', {...action, paymentStatus:'paid'})).status, 400);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', action)).status, 200);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', action)).status, 200);
  assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', {...action, operationId:'stale-operation-001'})).status, 409);
  const cancel = { action:'cancel', version:2, reason:'Client no longer needs consultation', operationId:'cancel-operation-001' };
  for (let i=0; i<2; i++) assert.equal((await request(`/bookings/${receipt.id}/actions`, adminToken, 'POST', cancel)).status, 200);
  const cancelled = await db.doc('bookings/' + receipt.id).get();
  assert.equal(cancelled.get('status'), 'cancelled'); assert.equal(cancelled.get('paymentStatus'), 'pending');
  events = await db.collection('adminNotifications').where('bookingId', '==', receipt.id).get();
  assert.equal(events.size, 2);
  assert.equal((await db.collection('bookingEvents').where('bookingId', '==', receipt.id).get()).size, 3);
});

test('manual UPI reconciliation requires independent ledger evidence, preserves audit, and reserves slots safely', async () => {
  const {db} = getFirebaseAdminServices();
  process.env.STUDIO_UPI_ACCOUNT_IDS = 'studio-receiving-account';
  await db.doc('users/studio-client').set({id:'studio-client',role:'client',consentGiven:true});
  await db.doc('users/studio-affiliate').set({id:'studio-affiliate',role:'affiliate',name:'Test Practitioner'});
  const fixture = {clientId:'studio-client',clientName:'Test Client',affiliateId:'unassigned',serviceId:'service-a',serviceName:'Astrology',
    amount:499,currency:'INR',version:1,status:'pending_verification',paymentStatus:'pending',
    consentSnapshot:{version:'v2.4',agreedAt:'2026-01-01T00:00:00.000Z',disclaimerAcknowledged:true}};
  for (const id of ['recon-book-1','recon-book-2','recon-book-3','recon-mismatch']) await db.doc('bookings/'+id).set({...fixture,id});
  const payment = (id:string,body:unknown,token=adminToken) => request(`/bookings/${id}/manual-upi`,token,'POST',body);
  const record = {action:'record',version:1,operationId:'record-operation-0001',reference:'UPI-REFERENCE-001',amount:'499.00',paymentDate:'2026-01-01',notes:'Reference provided; not yet bank verified'};
  assert.equal((await request('/bookings/recon-book-1/manual-upi',undefined,'POST',record)).status,401);
  assert.equal((await payment('recon-book-1',record,clientToken)).status,403);
  assert.equal((await payment('recon-book-1',record,affiliateToken)).status,403);
  assert.equal((await payment('recon-book-1',{...record,paid:true})).status,400);
  assert.equal((await payment('recon-mismatch',{...record,amount:'498.99'})).status,200);
  assert.equal((await db.doc('bookings/recon-mismatch').get()).get('paymentStatus'),'pending');
  assert.equal((await payment('recon-mismatch',{action:'reconcile',version:2,operationId:'mismatch-reconcile-001',notes:'Amount differs from quote'})).status,409);
  assert.equal((await payment('recon-book-1',record)).status,200);
  assert.equal((await payment('recon-book-1',record)).status,200);
  assert.equal((await db.doc('bookings/recon-book-1').get()).get('paymentStatus'),'pending');
  const reconcile = {action:'reconcile',version:2,operationId:'reconcile-operation-001',notes:'Compared with independently obtained bank statement'};
  assert.equal((await payment('recon-book-1',{...reconcile,screenshotVerified:true})).status,400);
  assert.equal((await payment('recon-book-1',reconcile)).status,409); // absent bank record
  const row = {reference:record.reference,amount:'499.00',paymentDate:record.paymentDate,sourceRecordId:'bank-row-001',direction:'credit',status:'settled'};
  const statementHash = 'a'.repeat(64);
  assert.deepEqual(await importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[row]),{imported:1,replayed:0});
  assert.deepEqual(await importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[row]),{imported:0,replayed:1});
  await assert.rejects(importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[{...row,amount:'1.00'}]));
  await assert.rejects(importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[{...row,reference:'ALTERED-ROW-REFERENCE'}]));
  const bankRef=db.doc('bankTransactions/'+evidenceId(record.reference));
  process.env.STUDIO_UPI_ACCOUNT_IDS='';
  assert.equal((await payment('recon-book-1',reconcile)).status,409);
  process.env.STUDIO_UPI_ACCOUNT_IDS='studio-receiving-account';
  await assert.rejects(importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[{...row,direction:'debit'}]));
  for (const change of [{amountPaise:1},{paymentDate:'2026-01-02'},{status:'reversed'},{direction:'debit'},{currency:'USD'},{beneficiaryAccountId:'unknown-account'},{source:'client_screenshot'}]) {
    await bankRef.update(change);
    assert.equal((await payment('recon-book-1',reconcile)).status,409);
    await bankRef.update({amountPaise:49900,paymentDate:record.paymentDate,status:'settled',direction:'credit',currency:'INR',beneficiaryAccountId:'studio-receiving-account',source:'bank_statement_import'});
  }
  const verified = await Promise.all([payment('recon-book-1',reconcile),payment('recon-book-1',reconcile)]);
  assert.deepEqual(verified.map(r=>r.status),[200,200]);
  const paid = await db.doc('bookings/recon-book-1').get();
  assert.equal(paid.get('paymentStatus'),'paid'); assert.equal(paid.get('status'),'pending_verification');
  assert.equal(paid.get('paymentVerification.method'),'manual_upi_reconciled');
  assert.equal((await bankRef.get()).get('matchedBookingId'),'recon-book-1');
  assert.equal((await payment('recon-book-2',{...record,operationId:'record-operation-0002'})).status,200);
  assert.equal((await payment('recon-book-2',{...reconcile,operationId:'reconcile-operation-002'})).status,409); // no reuse
  const review=await request('/bookings/recon-book-1/payment-review',adminToken);
  assert.equal(review.status,200);
  const reviewBody=await review.json() as any;
  assert.equal(reviewBody.claim.status,'reconciled'); assert.equal(reviewBody.events.length,2);
  assert.equal((await request('/bookings/recon-book-1/payment-review',clientToken)).status,403);
  // Prepare a second independently paid request for concurrent scheduling tests.
  const secondRecord={...record,reference:'UPI-REFERENCE-002',operationId:'record-operation-0003'};
  await payment('recon-book-3',secondRecord);
  await importBankStatement(db,'trusted-operator','studio-receiving-account','b'.repeat(64),[{...row,reference:secondRecord.reference,sourceRecordId:'bank-row-002'}]);
  assert.equal((await payment('recon-book-3',{...reconcile,operationId:'reconcile-operation-003'})).status,200);
  const availability={practitionerId:'studio-affiliate',serviceId:'service-a',startAt:'2099-06-01T10:00:00.000Z',endAt:'2099-06-01T11:00:00.000Z',timezone:'Etc/UTC'};
  assert.equal((await request('/slots',clientToken,'POST',{...availability,operationId:'slot-operation-00001'})).status,403);
  const slot1=await request('/slots',adminToken,'POST',{...availability,operationId:'slot-operation-00001'});
  const slot2=await request('/slots',adminToken,'POST',{...availability,startAt:'2099-06-01T10:30:00.000Z',endAt:'2099-06-01T11:30:00.000Z',operationId:'slot-operation-00002'});
  assert.equal(slot1.status,200); assert.equal(slot2.status,200);
  const firstId=(await slot1.json() as any).id; const secondId=(await slot2.json() as any).id;
  const confirmation={version:3,slotId:firstId,operationId:'confirm-operation-001',notes:'Agreed slot; payment independently reconciled'};
  assert.equal((await request('/bookings/recon-book-1/confirm',clientToken,'POST',confirmation)).status,403);
  assert.equal((await request('/bookings/recon-book-2/confirm',adminToken,'POST',{...confirmation,version:2})).status,409);
  await db.doc('bookings/recon-forged').set({...fixture,id:'recon-forged',paymentStatus:'paid',manualPayment:{decision:'approved'},paymentVerification:{method:'manual_upi_reconciled',bankTransactionId:evidenceId(record.reference)}});
  assert.equal((await request('/bookings/recon-forged/confirm',adminToken,'POST',{...confirmation,version:1})).status,409);
  assert.equal((await request('/slots',adminToken,'POST',{...availability,practitionerId:['studio-affiliate'],operationId:'bad-slot-operation-01'})).status,400);
  await bankRef.update({status:'reversed'});
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',confirmation)).status,409);
  await bankRef.update({status:'settled'});
  await db.doc('users/studio-client').update({consentWithdrawn:true});
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',confirmation)).status,409);
  await db.doc('users/studio-client').update({consentWithdrawn:false});
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',{...confirmation,version:2})).status,409);
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',{...confirmation,slotConfirmed:true})).status,400);
  const shortResponse=await request('/slots',adminToken,'POST',{...availability,startAt:'2099-06-01T12:00:00.000Z',endAt:'2099-06-01T12:10:00.000Z',operationId:'slot-operation-short'});
  const shortId=(await shortResponse.json() as any).id;
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',{...confirmation,slotId:shortId})).status,409);
  await db.doc('users/studio-affiliate').update({activeStatus:'suspended'});
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',confirmation)).status,409);
  await db.doc('users/studio-affiliate').update({activeStatus:'active'});
  const confirmations=await Promise.all([
    request('/bookings/recon-book-1/confirm',adminToken,'POST',confirmation),
    request('/bookings/recon-book-3/confirm',adminToken,'POST',{...confirmation,slotId:secondId,operationId:'confirm-operation-003'}),
  ]);
  assert.deepEqual(confirmations.map(r=>r.status).sort(),[200,409]);
  const winner=confirmations[0].status===200?'recon-book-1':'recon-book-3';
  const winnerBody=winner==='recon-book-1'?confirmation:{...confirmation,slotId:secondId,operationId:'confirm-operation-003'};
  assert.equal((await request(`/bookings/${winner}/confirm`,adminToken,'POST',winnerBody)).status,200);
  const confirmed=await db.doc('bookings/'+winner).get();
  assert.equal(confirmed.get('status'),'confirmed'); assert.equal(confirmed.get('affiliateId'),'studio-affiliate');
  assert.ok(confirmed.get('appointmentStartAt')); assert.ok(confirmed.get('appointmentEndAt'));
  assert.equal((await db.collection('bookingEvents').where('bookingId','==',winner).get()).size,3);
  assert.equal((await db.collection('adminNotifications').where('bookingId','==',winner).get()).size,2);
  const loser=winner==='recon-book-1'?'recon-book-3':'recon-book-1';
  const adjacent=await request('/slots',adminToken,'POST',{...availability,startAt:'2099-06-01T11:30:00.000Z',endAt:'2099-06-01T12:30:00.000Z',operationId:'slot-operation-adjacent'});
  const adjacentId=(await adjacent.json() as any).id;
  assert.equal((await request(`/bookings/${loser}/confirm`,adminToken,'POST',{...confirmation,slotId:adjacentId,operationId:'adjacent-confirmation-001'})).status,200);
  for (const id of ['recon-race-1','recon-race-2']) {
    await db.doc('bookings/'+id).set({...fixture,id});
    assert.equal((await payment(id,{...record,reference:'UPI-RACE-REFERENCE'})).status,200);
  }
  await importBankStatement(db,'trusted-operator','studio-receiving-account','c'.repeat(64),[{...row,reference:'UPI-RACE-REFERENCE',sourceRecordId:'bank-row-race'}]);
  const allocations=await Promise.all(['recon-race-1','recon-race-2'].map(id=>payment(id,reconcile)));
  assert.deepEqual(allocations.map(r=>r.status).sort(),[200,409]);
});

test('INR parsing is exact and rejects unsafe monetary inputs',()=>{
  assert.equal(rupeesToPaise('499.01'),49901);
  for (const value of ['1e3','-1','1.001','NaN','0','Infinity',499]) assert.throws(()=>rupeesToPaise(value));
});

test('admin removal takes effect on next request', async () => {
  await getFirebaseAdminServices().db.doc('admins/studio-admin').delete();
  assert.equal((await request('/templates', adminToken)).status, 403);
});
test('template validation bounds content and rejects forged fields', () => {
  assert.equal(validTemplateUpdate('request_received', { body: ' ', version: 0 }), false);
  assert.equal(validTemplateUpdate('request_received', { body: 'a'.repeat(3001), version: 0 }), false);
  assert.equal(validTemplateUpdate('unknown', { body: 'Hi', version: 0 }), false);
  assert.equal(validTemplateUpdate('request_received', { body: 'Hi', version: -1 }), false);
});
