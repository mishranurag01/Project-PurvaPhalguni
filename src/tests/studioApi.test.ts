import { servicePriceAcknowledgement } from '../shared/publicServiceCatalog';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { importBankStatement } from '../server/bankStatementImport';
import { evidenceId, rupeesToPaise } from '../server/manualReconciliation';
import { validTemplateUpdate } from '../server/studio';
import { INITIAL_SETTINGS } from '../services/releaseStoreDefaults';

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
    await auth.createUser({ uid, email: uid + '@example.test', emailVerified: true });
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
  const options = { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) };
  // These APIs explicitly return 503 for an uncertain transaction and require
  // a retry of the SAME operation ID. Emulators can time out competing locks.
  const retryable = method === 'POST' && /^\/bookings\/[a-zA-Z0-9_-]+\/(manual-upi|confirm)$/.test(path) && typeof (body as any)?.operationId === 'string';
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(base + path, options);
    if (!retryable || response.status !== 503 || attempt >= 2) return response;
    await response.arrayBuffer();
    await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
  }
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
  await db.doc('publicCatalog/vision').set({ services: [{ id: 'service-a', code: 'A', name: 'Astrology', currency: 'INR', isActive: true, durationMinutes: 40, price: 499,
    visionPricing: { original: 799, discounted: 499, festive: 9, serviceEnabled: true } }] });
  const input = { workflow: 'unpaid_request', priceAcknowledgement: servicePriceAcknowledgement((await db.doc('publicCatalog/vision').get()).get('services')[0]), idempotencyKey: 'test-request-000001', consultationMode: 'in_person', communicationChannel: '', serviceId: 'service-a',
    clientName: 'Private Client', clientPhone: '+919876543210', whatsappConsent: true,
    date: '2099-01-01', time: '14:00', timezone: 'Etc/UTC', consentVersion: 'v2.4', consentAccepted: true, nonMedicalConfirmed: true,
    clientIntention: 'Private intention', birthDetails: { date: '2000-01-01', time: '12:00', city: 'Private City', latitude: 0, longitude: 0 } };
  const intake = async (token?: string, body: unknown = input) => {
    for(let attempt=0;;attempt++) {
      const response=await fetch(base.replace('/studio', '') + '/bookings', {
        method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),
      });
      // An uncertain transaction must be retried with the exact original key/body.
      if(response.status!==503 || attempt>=2) return response;
      await response.arrayBuffer();
      await new Promise(resolve=>setTimeout(resolve,100*(attempt+1)));
    }
  };
  assert.equal((await intake()).status, 401);
  // Account lookup must defeat an older token that still claims verified email.
  await getFirebaseAdminServices().auth.updateUser('studio-client', { emailVerified: false });
  assert.equal((await intake(clientToken)).status, 403);
  await getFirebaseAdminServices().auth.updateUser('studio-client', { emailVerified: true });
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
  // A changed catalog cannot silently increase a new quote, or reprice a valid replay.
  const originalCatalog=(await db.doc('publicCatalog/vision').get()).data()!;
  const increased=structuredClone(originalCatalog);
  increased.services[0].price=699;increased.services[0].visionPricing.discounted=699;
  await db.doc('publicCatalog/vision').set(increased);
  try {
    const changed=await intake(clientToken,{...input,idempotencyKey:'stale-price-quote-0001',date:'2099-01-18'});
    assert.equal(changed.status,409);assert.equal((await changed.json()).code,'catalog_changed');
    const withoutAck:any={...input,idempotencyKey:'missing-price-quote-001',date:'2099-01-19'};delete withoutAck.priceAcknowledgement;
    assert.equal((await intake(clientToken,withoutAck)).status,409);
    const replay=await intake(clientToken);assert.equal(replay.status,200);assert.equal((await replay.json()).amount,499);
    const legacyReplay:any={...input};delete legacyReplay.priceAcknowledgement;
    const legacy=await intake(clientToken,legacyReplay);assert.equal(legacy.status,200);assert.equal((await legacy.json()).amount,499);
  } finally {await db.doc('publicCatalog/vision').set(originalCatalog);}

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
  // This test publishes availability, so it must own the service catalogue it validates
  // rather than inheriting whichever duration a preceding test left in the emulator.
  const { DEMO_SERVICES } = await import('../services/demoData');
  const testServices = structuredClone(DEMO_SERVICES);
  await db.doc('administration/services').set({ value: testServices });
  await db.doc('publicCatalog/vision').set({ services: testServices });
  const configuredMinutes = testServices.find((service:any) => service.id === 'service-a')?.durationMinutes;
  if (typeof configuredMinutes !== 'number' || !Number.isInteger(configuredMinutes) || configuredMinutes < 1) {
    throw new Error('The deterministic service fixture must define a positive whole-minute duration.');
  }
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
  const row = {reference:record.reference,amount:'499.00',paymentDate:record.paymentDate,ledgerDate:'2026-11-21',sourceRecordId:'bank-row-001',direction:'credit',status:'settled'};
  const statementHash = 'a'.repeat(64);
  assert.deepEqual(await importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[row]),{imported:1,replayed:0});
  assert.deepEqual(await importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[row]),{imported:0,replayed:1});
  await assert.rejects(importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[{...row,amount:'1.00'}]));
  await assert.rejects(importBankStatement(db,'trusted-operator','studio-receiving-account',statementHash,[{...row,reference:'ALTERED-ROW-REFERENCE'}]));
  const bankRef=db.doc('bankTransactions/'+evidenceId(record.reference));
  assert.equal((await bankRef.get()).get('ledgerDate'), '2026-11-21');
  await assert.rejects(importBankStatement(db,'trusted-operator','studio-receiving-account','d'.repeat(64),[{...row,ledgerDate:'2026-02-30',sourceRecordId:'bad-ledger-date'}]));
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
  process.env.RECEIPT_BUSINESS_NAME='Fictional QA Business';
  process.env.RECEIPT_BUSINESS_ADDRESS='Test address';
  process.env.RECEIPT_TAX_DETAILS='QA only';
  const receiptUrl=base.replace('/studio','')+'/bookings/recon-book-1/payment-receipt';
  assert.equal((await fetch(receiptUrl)).status,401);
  assert.equal((await fetch(receiptUrl,{headers:{Authorization:`Bearer ${affiliateToken}`}})).status,404);
  const receiptResponse=await fetch(receiptUrl+'?format=pdf',{headers:{Authorization:`Bearer ${clientToken}`}});
  assert.equal(receiptResponse.status,200);
  assert.equal(receiptResponse.headers.get('content-type'),'application/pdf');
  assert.equal(Buffer.from(await receiptResponse.arrayBuffer()).subarray(0,4).toString(),'%PDF');
  const receiptHtml=await fetch(receiptUrl+'?format=html',{headers:{Authorization:`Bearer ${clientToken}`}});
  assert.match(await receiptHtml.text(),/UPI-REFERENCE-001/);
  const unpaidUrl=base.replace('/studio','')+'/bookings/recon-book-2/payment-receipt';
  assert.equal((await fetch(unpaidUrl,{headers:{Authorization:`Bearer ${clientToken}`}})).status,409);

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
  const slotStart = Date.parse('2099-06-01T10:00:00.000Z');
  const overlapOffsetMinutes = Math.max(1, Math.floor(configuredMinutes / 2));
  const availability={practitionerId:'studio-affiliate',serviceId:'service-a',startAt:new Date(slotStart).toISOString(),endAt:new Date(slotStart + configuredMinutes * 60000).toISOString(),timezone:'Etc/UTC'};
  assert.equal((await request('/slots',clientToken,'POST',{...availability,operationId:'slot-operation-00001'})).status,403);
  const slot1=await request('/slots',adminToken,'POST',{...availability,operationId:'slot-operation-00001'});
  const slot2=await request('/slots',adminToken,'POST',{...availability,startAt:new Date(slotStart + overlapOffsetMinutes * 60000).toISOString(),endAt:new Date(slotStart + (overlapOffsetMinutes + configuredMinutes) * 60000).toISOString(),operationId:'slot-operation-00002'});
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
  await db.doc('users/studio-client').update({consentWithdrawn:false,lastConsentWithdrawalAt:new Date()});
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',confirmation)).status,409);
  await db.doc('users/studio-client').set({id:'studio-client',role:'client',consentGiven:true,consentWithdrawn:false});
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',{...confirmation,version:2})).status,409);
  assert.equal((await request('/bookings/recon-book-1/confirm',adminToken,'POST',{...confirmation,slotConfirmed:true})).status,400);
  const shortResponse=await request('/slots',adminToken,'POST',{...availability,startAt:'2099-06-01T12:00:00.000Z',endAt:'2099-06-01T12:10:00.000Z',operationId:'slot-operation-short'});
  assert.equal(shortResponse.status,400,'short slots are rejected at publication using the configured service duration');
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
  const notices = await db.collection('adminNotifications').where('bookingId','==',winner).get();
  assert.deepEqual(notices.docs.map(doc=>doc.get('kind')).sort(), ['booking_confirmed','payment_review','payment_verified']);
  const loser=winner==='recon-book-1'?'recon-book-3':'recon-book-1';
  const adjacentStart = Date.parse('2099-06-01T11:30:00.000Z');
  const adjacent=await request('/slots',adminToken,'POST',{...availability,startAt:new Date(adjacentStart).toISOString(),endAt:new Date(adjacentStart + configuredMinutes * 60000).toISOString(),operationId:'slot-operation-adjacent'});
  assert.equal(adjacent.status,200,'adjacent availability must match the configured service duration');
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

test('legitimate free confirmations never fabricate payments and recheck live catalog and consent',async()=>{
 const {db}=getFirebaseAdminServices();
 await db.doc('users/studio-client').set({id:'studio-client',role:'client',consentGiven:true,consentWithdrawn:false});
 await db.doc('users/studio-affiliate').set({id:'studio-affiliate',role:'affiliate',name:'Test practitioner'});
 const catalog={services:[{id:'service-c',code:'C',name:'Cartomancy',currency:'INR',isActive:true,durationMinutes:30,price:0,visionPricing:{original:499,discounted:399,festive:0,activeTier:'festive',serviceEnabled:true}}]};
 await db.doc('publicCatalog/vision').set(catalog);
 const body={workflow:'unpaid_request',priceAcknowledgement:servicePriceAcknowledgement(catalog.services[0] as any),idempotencyKey:'free-request-key-0001',serviceId:'service-c',clientName:'Free client',clientPhone:'',whatsappConsent:false,date:'2099-08-01',time:'14:00',timezone:'Etc/UTC',consentVersion:'v2.4',consentAccepted:true,nonMedicalConfirmed:true,clientIntention:'',birthDetails:{date:'2000-01-01',time:'12:00',city:'City',latitude:0,longitude:0}};
 const intake=async(payload:unknown)=>fetch(base.replace('/studio','')+'/bookings',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${clientToken}`},body:JSON.stringify(payload)});
 const created=await intake(body);assert.equal(created.status,201);
 const receipt=await created.json() as any;const id=receipt.id;
 assert.equal(receipt.paymentStatus,'pending');assert.equal(receipt.amount,0);
 const fakePayment=await request(`/bookings/${id}/manual-upi`,adminToken,'POST',{action:'record',version:1,operationId:'free-no-fake-payment-01',reference:'NOT-A-PAYMENT',amount:'1.00',paymentDate:'2026-01-01',notes:'Must not create a payment claim for free service'});assert.equal(fakePayment.status,409);
 assert.equal((await intake({...body,pricingSnapshot:{amount:0}})).status,400);
 const slotResponse=await request('/slots',adminToken,'POST',{practitionerId:'studio-affiliate',serviceId:'service-c',startAt:'2099-08-01T14:00:00.000Z',endAt:'2099-08-01T14:30:00.000Z',timezone:'Etc/UTC',operationId:'free-slot-operation-01'});
 assert.equal(slotResponse.status,200);const slotId=(await slotResponse.json() as any).id;
 const confirm={version:1,slotId,operationId:'free-confirm-operation-01',notes:'Free catalog eligibility and agreed availability reviewed'};
 const confirmation=(bookingId=id,payload=confirm)=>request(`/bookings/${bookingId}/confirm`,adminToken,'POST',payload);
 assert.equal((await request(`/bookings/${id}/confirm`,clientToken,'POST',confirm)).status,403);
 await db.doc('publicCatalog/vision').set({services:[{...catalog.services[0],price:399,visionPricing:{...catalog.services[0].visionPricing,activeTier:'discounted'}}]});
 assert.equal((await confirmation()).status,409);
 await db.doc('publicCatalog/vision').set({services:[{...catalog.services[0],isActive:false}]});assert.equal((await confirmation()).status,409);
 await db.doc('publicCatalog/vision').set(catalog);
 await db.doc('users/studio-client').update({consentWithdrawn:true});assert.equal((await confirmation()).status,409);
 const booked=(await db.doc('bookings/'+id).get()).data()!;
 await db.doc('users/studio-client').update({consentGiven:true,consentWithdrawn:false,lastConsentWithdrawalAt:new Date()});
 assert.equal((await confirmation()).status,409); // restoration does not revive old consent
 await db.doc('users/studio-client').set({id:'studio-client',role:'client',consentGiven:true,consentWithdrawn:false});
 const {requestDigest: _intakeDigest, ...paymentFixture} = booked;
 await db.doc('bookings/free-legacy').set({...paymentFixture,id:'free-legacy',pricingSnapshot:null});assert.equal((await confirmation('free-legacy')).status,409);
 await db.doc('bookings/paid-cannot-be-free').set({...paymentFixture,id:'paid-cannot-be-free',amount:399,pricingSnapshot:{...booked.pricingSnapshot,amount:399}});
 assert.equal((await confirmation('paid-cannot-be-free')).status,409); // current free catalog cannot waive paid quote
 await db.doc('manualPaymentClaims/'+id).set({amountPaise:100,status:'pending'});assert.equal((await confirmation()).status,409);await db.doc('manualPaymentClaims/'+id).delete();
 const [a,b]=await Promise.all([confirmation(),confirmation()]);assert.deepEqual([a.status,b.status],[200,200]);
 const confirmed=await db.doc('bookings/'+id).get();assert.equal(confirmed.get('status'),'confirmed');assert.equal(confirmed.get('paymentStatus'),'not_required');
 assert.equal(confirmed.get('paymentVerification'),undefined);assert.equal(confirmed.get('paymentMethod'),undefined);assert.equal(confirmed.get('confirmationBasis.kind'),'free_enabled_service');
 assert.equal((await db.doc('manualPaymentClaims/'+id).get()).exists,false);
 const notifications=await db.collection('adminNotifications').where('bookingId','==',id).get();assert.equal(notifications.size,2);assert.equal(notifications.docs.some(n=>n.get('kind')==='payment_verified'),false);
 assert.equal((await db.collection('bookingEvents').where('bookingId','==',id).get()).size,2);
 const secondResponse=await intake({...body,idempotencyKey:'free-request-key-0002',time:'14:15'});assert.equal(secondResponse.status,201);const secondId=(await secondResponse.json() as any).id;
 const overlapResponse=await request('/slots',adminToken,'POST',{practitionerId:'studio-affiliate',serviceId:'service-c',startAt:'2099-08-01T14:15:00.000Z',endAt:'2099-08-01T14:45:00.000Z',timezone:'Etc/UTC',operationId:'free-overlap-operation-01'});assert.equal(overlapResponse.status,200);const overlapId=(await overlapResponse.json() as any).id;
 assert.equal((await confirmation(secondId,{...confirm,slotId:overlapId,operationId:'free-overlap-confirm-01'})).status,409);
 assert.equal((await db.doc('bookings/'+secondId).get()).get('paymentStatus'),'pending');assert.equal((await db.doc('bookingSlots/'+overlapId).get()).get('bookingId'),null);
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

 test('Studio session independently verifies membership, denies client roles and revoked membership', async () => {
  await getFirebaseAdminServices().db.doc('admins/studio-admin').set({});
  for (const token of [undefined, clientToken, affiliateToken]) assert.equal((await request('/session', token)).status, token ? 403 : 401);
  const response = await request('/session', adminToken);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {uid:'studio-admin',authorized:true,adminContract:1});
  const {db}=getFirebaseAdminServices();
  try {
   await db.doc('admins/studio-admin').set({activeStatus:'suspended'});
   assert.equal((await request('/session',adminToken)).status,403);
   await db.doc('admins/studio-admin').delete();
   assert.equal((await request('/session',adminToken)).status,403);
   await db.doc('admins/studio-admin').set({});
   await db.doc('users/studio-admin').set({activeStatus:'deactivated'});
   assert.equal((await request('/session',adminToken)).status,403);
  } finally { await db.doc('admins/studio-admin').set({}); await db.doc('users/studio-admin').delete(); }
 });

test('unified administration uses shared persistent records, guarded saves and public projections', async () => {
  const { db } = getFirebaseAdminServices();
  const { DEMO_SERVICES } = await import('../services/demoData');
  await db.doc('publicCatalog/vision').set({services:DEMO_SERVICES.map(s=>({id:s.id,code:s.code,name:s.name,price:s.price,currency:s.currency,isActive:s.isActive,durationMinutes:s.durationMinutes,visionPricing:s.visionPricing}))});
  await db.doc('admins/studio-admin').set({});
  for (const token of [undefined,clientToken,affiliateToken]) {
    assert.equal((await request('/administration',token)).status,token ? 403 : 401);
    assert.equal((await request('/administration/settings',token,'PUT',{})).status,token ? 403 : 401);
  }
  const load = async () => {
    const response = await request('/administration',adminToken);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    return response.json() as Promise<any>;
  };
  const initial = await load();
  const settings = {...initial.settings.value, aboutStory:'Shared website and Studio content'};
  const saves = await Promise.all(['A','B'].map(brandName => request('/administration/settings',adminToken,'PUT',{version:initial.settings.version,value:{...settings,brandName}})));
  assert.deepEqual(saves.map(r=>r.status).sort(),[200,409]);
  const website = await load();
  const studio = await load();
  assert.deepEqual(website.settings,studio.settings);
  assert.equal(studio.settings.value.aboutStory,settings.aboutStory);
  assert.equal((await request('/administration/settings',adminToken,'PUT',{version:studio.settings.version,value:{passwordHash:'forged'}})).status,400);
  assert.equal((await request('/administration/audit_logs',adminToken,'PUT',{version:'x',value:[]})).status,403);
  assert.equal((await request('/administration/bookings',adminToken,'PUT',{version:'x',value:[]})).status,404);
  const publicResponse = await fetch(base.replace('/studio','/administration-public'));
  assert.equal(publicResponse.status,200,await publicResponse.clone().text());
  assert.equal(publicResponse.headers.get('cache-control'),'no-store');
  const projected = await publicResponse.json() as any;
  assert.equal(projected.settings.aboutStory,settings.aboutStory);
  assert.deepEqual(Object.keys(projected).sort(),['reviews','services','settings']);
  const events = await db.collection('administrationEvents').where('resource','==','settings').get();
  assert.ok(events.docs.some(event=>event.get('actorId')==='studio-admin'));
  await db.doc('admins/studio-admin').set({activeStatus:'suspended'});
  assert.equal((await request('/administration',adminToken)).status,403);
  await db.doc('admins/studio-admin').set({});
});

test('shared service configuration persists price tiers, strike-through, locks and duration together', async () => {
  const { db } = getFirebaseAdminServices();
  const { DEMO_SERVICES } = await import('../services/demoData');
  await db.doc('publicCatalog/vision').set({services:DEMO_SERVICES.map(s=>({id:s.id,code:s.code,name:s.name,price:s.price,currency:s.currency,isActive:s.isActive,durationMinutes:s.durationMinutes,visionPricing:s.visionPricing}))});
  const state = await (await request('/administration',adminToken)).json() as any;
  const values = structuredClone(state.services.value);
  const service = values.find((s:any)=>s.id==='service-a');
  service.durationMinutes = 45; service.duration = '45 min';
  service.visionPricing = {...service.visionPricing,original:900,discounted:600,festive:300,showOriginal:true,showDiscounted:true,activeTier:'festive',buttonLabel:'Reserve',serviceEnabled:false};
  service.price = 300; service.isActive = false;
  const response = await request('/administration/services',adminToken,'PUT',{value:values,version:state.services.version});
  assert.equal(response.status,200,await response.text());
  const refreshed = await (await request('/administration',adminToken)).json() as any;
  assert.deepEqual(refreshed.services.value.find((s:any)=>s.id==='service-a'),service);
  const catalog = await db.doc('publicCatalog/vision').get();
  const record = catalog.get('services').find((s:any)=>s.id==='service-a');
  assert.equal(record.price,300); assert.equal(record.isActive,false); assert.equal(record.visionPricing.showOriginal,true);
  for (const id of ['service-m','service-ma','service-mca','service-mac']) {
    const before = DEMO_SERVICES.find(s=>s.id===id);
    const after = refreshed.services.value.find((s:any)=>s.id===id);
    if (before) {
      assert.equal(after.price,before.price);
      assert.equal(after.isActive,before.isActive);
      assert.equal(after.durationMinutes,before.durationMinutes);
      assert.equal(after.visionPricing.original,before.visionPricing?.original);
      assert.equal(after.visionPricing.discounted,before.visionPricing?.discounted);
      assert.equal(after.visionPricing.festive,before.visionPricing?.festive);
      assert.equal(after.visionPricing.serviceEnabled,before.visionPricing?.serviceEnabled);
    }
  }
});

test('availability publication follows administrator service switches and configured duration', async () => {
  const { db } = getFirebaseAdminServices();
  const service = { id: 'service-a', isActive: true, durationMinutes: 20, visionPricing: { serviceEnabled: true } };
  await db.doc('publicCatalog/vision').set({ services: [service] });
  await db.doc('users/slot-publication-practitioner').set({
    id: 'slot-publication-practitioner', role: 'affiliate', activeStatus: 'active',
  });
  const publish = (operationId: string, endAt: string) => request('/slots', adminToken, 'POST', {
    operationId, practitionerId: 'slot-publication-practitioner', serviceId: 'service-a',
    startAt: '2099-01-01T10:00:00.000Z', endAt, timezone: 'Etc/UTC',
  });
  assert.equal((await publish('slot-publish-long-0001', '2099-01-01T10:30:00.000Z')).status, 400, '30-minute availability must be rejected when the administrator configured 20 minutes');
  assert.equal((await publish('slot-publish-overlong-0001', '2099-01-01T10:45:00.000Z')).status, 400, '45-minute availability must be rejected when the administrator configured 20 minutes');
  const saved = await publish('slot-publish-valid-0001', '2099-01-01T10:20:00.000Z');
  assert.equal(saved.status, 200, await saved.text());
  await db.doc('publicCatalog/vision').set({ services: [{ ...service, isActive: false, visionPricing: { serviceEnabled: false } }] });
  assert.equal((await publish('slot-publish-disabled-01', '2099-01-01T10:20:00.000Z')).status, 409);
});

test('practitioner removal atomically reassigns clients and appointments and rejects schedule conflicts', async () => {
  const { db } = getFirebaseAdminServices();
  const source = 'unified-source', target = 'unified-target';
  await db.doc('users/'+source).set({id:source,role:'affiliate',name:'Source',activeStatus:'active'});
  await db.doc('users/'+target).set({id:target,role:'affiliate',name:'Target',activeStatus:'active'});
  await db.doc('users/unified-assigned').set({id:'unified-assigned',role:'client',assignedAffiliateId:source});
  const booking = {affiliateId:source,affiliateName:'Source',status:'confirmed',paymentStatus:'paid',paymentVerification:{method:'manual_upi_reconciled',bankTransactionId:'bank-original'},appointmentStartAt:'2099-12-01T10:00:00.000Z',appointmentEndAt:'2099-12-01T10:40:00.000Z',slotId:'unified-slot',version:3};
  await db.doc('bookings/unified-transfer').set(booking);
  await db.doc('bookingSlots/unified-slot').set({practitionerId:source,bookingId:'unified-transfer'});
  await db.doc('bookings/unified-overlap').set({...booking,affiliateId:target});
  const remove = () => request(`/administration/affiliates/${source}/remove`,adminToken,'POST',{targetId:target,reason:'Transfer reviewed'});
  assert.equal((await remove()).status,409);
  assert.equal((await db.doc('users/'+source).get()).get('activeStatus'),'active');
  await db.doc('bookings/unified-overlap').delete();
  assert.equal((await remove()).status,200);
  const updated = await db.doc('bookings/unified-transfer').get();
  assert.equal(updated.get('affiliateId'),target); assert.equal(updated.get('version'),4);
  assert.equal(updated.get('paymentStatus'),'paid'); assert.deepEqual(updated.get('paymentVerification'),booking.paymentVerification);
  assert.equal((await db.doc('bookingSlots/unified-slot').get()).get('practitionerId'),target);
  assert.equal((await db.doc('users/unified-assigned').get()).get('assignedAffiliateId'),target);
  assert.equal((await db.doc('users/'+source).get()).get('activeStatus'),'deactivated');
});

test('unified profile edits use actual users and preserve native consent evidence and administrator membership', async () => {
  const { db } = getFirebaseAdminServices();
  const { Timestamp } = await import('firebase-admin/firestore');
  const originalTime = Timestamp.now();
  const id = 'unified-profile-client';
  await db.doc('users/'+id).set({id,role:'client',name:'Before',email:'profile@example.test',consentGiven:true,createdAt:originalTime,consentUpdatedAt:originalTime});
  const load = async () => (await (await request('/administration',adminToken)).json() as any).users;
  const initial = await load();
  const update = structuredClone(initial.value);
  update.find((u:any)=>u.id===id).name = 'After';
  const save = await request('/administration/users',adminToken,'PUT',{version:initial.version,value:update});
  assert.equal(save.status,200,await save.text());
  const record = await db.doc('users/'+id).get();
  assert.equal(record.get('name'),'After');
  assert.ok(record.get('createdAt').isEqual(originalTime));
  assert.ok(record.get('consentUpdatedAt').isEqual(originalTime));
  const current = await load();
  for (const patch of [{role:'admin'},{consentGiven:false},{consentUpdatedAt:null}]) {
    const forged = structuredClone(current.value); Object.assign(forged.find((u:any)=>u.id===id),patch);
    assert.equal((await request('/administration/users',adminToken,'PUT',{version:current.version,value:forged})).status,400);
  }
  assert.equal((await db.doc('admins/'+id).get()).exists,false);
});

test('administrator-reported exports are centrally logged with server identity; ledger records cannot forge their author', async () => {
  assert.equal((await request('/administration/events',adminToken,'POST',{action:'DATA_EXPORT',details:'Exported deidentified research',isSensitive:true,actorId:'forged'})).status,400);
  const response = await request('/administration/events',adminToken,'POST',{action:'DATA_EXPORT',details:'Exported deidentified research',isSensitive:true});
  assert.equal(response.status,200);
  const audit = await response.json() as any;
  const entry = audit.value.find((v:any)=>v.action==='DATA_EXPORT' && v.details.includes('Exported deidentified research'));
  assert.equal(entry.actorId,'studio-admin'); assert.match(entry.details,/Administrator-reported/);
  const state = await (await request('/administration',adminToken)).json() as any;
  const row = {id:'unified-ledger-row',affiliateId:'unified-target',affiliateName:'Target',amount:100,currency:'INR',method:'wise',methodDetails:'Manual transfer',referenceId:'bank-transfer-001',status:'completed',createdAt:'2020-01-01',processedBy:'forged'};
  const saved = await request('/administration/payouts',adminToken,'PUT',{version:state.payouts.version,value:[...state.payouts.value,row]});
  assert.equal(saved.status,200);
  const ledger = await saved.json() as any;
  assert.equal(ledger.value.find((v:any)=>v.id===row.id).processedBy,'studio-admin');
  assert.equal((await request('/administration/payouts',adminToken,'PUT',{version:ledger.version,value:[]})).status,400);
});

test('legacy administrative APIs cannot provide a second live authority; public compatibility reads share records', async () => {
  const { db } = getFirebaseAdminServices();
  const { DEMO_SERVICES } = await import('../services/demoData');
  await db.doc('administration/settings').set({ value: { ...INITIAL_SETTINGS, contactEmail: '', contactPhone: '', officeLocation: '' } });
  await db.doc('administration/services').set({ value: structuredClone(DEMO_SERVICES) });
  await db.doc('administration/reviews').set({ value: [] });
  await db.doc('publicCatalog/vision').set({ services: structuredClone(DEMO_SERVICES) });
  const old = await fetch(base.replace('/studio','/admin/users'),{headers:{Authorization:`Bearer ${adminToken}`}});
  assert.equal(old.status,410);
  const central = await (await request('/administration',adminToken)).json() as any;
  for (const key of ['settings','services']) {
    const response = await fetch(base.replace('/studio','/'+key));
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(response.status,200,await response.clone().text());
    const result = await response.json() as any;
    assert.deepEqual(result.data,central[key].value);
  }
  const publicUrl=base.replace('/studio','/administration-public');
  const selected=await fetch(publicUrl+'?resources=settings,reviews');
  assert.equal(selected.status,200);assert.deepEqual(Object.keys(await selected.json()).sort(),['reviews','settings']);
  for(const query of ['users','settings,settings','settings&resources=reviews'])
    assert.equal((await fetch(publicUrl+'?resources='+query)).status,400);
});

test('confirmation enforces the administrator-configured session duration exactly', async () => {
  const { db } = getFirebaseAdminServices();
  const { DEMO_SERVICES } = await import('../services/demoData');
  await db.doc('administration/services').set({ value: structuredClone(DEMO_SERVICES) });
  await db.doc('publicCatalog/vision').set({ services: structuredClone(DEMO_SERVICES) });
  const state = await (await request('/administration',adminToken)).json() as any;
  const services = structuredClone(state.services.value);
  const cartomancy = services.find((s:any)=>s.id==='service-c');
  cartomancy.durationMinutes=45; cartomancy.duration='45 min'; cartomancy.price=0;
  cartomancy.visionPricing={...cartomancy.visionPricing,activeTier:'festive',festive:0,serviceEnabled:true}; cartomancy.isActive=true;
  assert.equal((await request('/administration/services',adminToken,'PUT',{version:state.services.version,value:services})).status,200);
  await db.doc('users/studio-client').set({id:'studio-client',role:'client',consentGiven:true,consentWithdrawn:false});
  // Independent scheduling scenario starts in a fresh rolling intake window.
  for (const record of (await db.collection('bookings').where('clientId','==','studio-client').get()).docs) {
    if (record.get('requestDigest')) await record.ref.update({createdAt:new Date(Date.now()-86400001).toISOString()});
  }
  await db.doc('users/unified-duration-practitioner').set({id:'unified-duration-practitioner',role:'affiliate',name:'Practitioner',activeStatus:'active'});
  const intake = await fetch(base.replace('/studio','/bookings'),{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${clientToken}`},body:JSON.stringify({workflow:'unpaid_request',priceAcknowledgement:servicePriceAcknowledgement(cartomancy),idempotencyKey:'unified-duration-request-001',serviceId:'service-c',clientName:'Duration client',clientPhone:'',whatsappConsent:false,date:'2099-12-03',time:'10:00',timezone:'Etc/UTC',consentVersion:'v2.4',consentAccepted:true,nonMedicalConfirmed:true,clientIntention:'',birthDetails:{date:'2000-01-01',time:'12:00',city:'City',latitude:0,longitude:0}})});
  assert.equal(intake.status,201); const booking = await intake.json() as any;
  const slot = async (minutes:number) => {
    const response = await request('/slots',adminToken,'POST',{practitionerId:'unified-duration-practitioner',serviceId:'service-c',startAt:'2099-12-03T10:00:00.000Z',endAt:`2099-12-03T10:${minutes}:00.000Z`,timezone:'Etc/UTC',operationId:'unified-duration-slot-'+minutes});
    assert.equal(response.status,200); return (await response.json() as any).id;
  };
  const confirm = (slotId:string,operationId:string) => request(`/bookings/${booking.id}/confirm`,adminToken,'POST',{version:1,slotId,operationId,notes:'Shared duration and availability reviewed'});
  const tooShort = await request('/slots',adminToken,'POST',{practitionerId:'unified-duration-practitioner',serviceId:'service-c',startAt:'2099-12-03T10:00:00.000Z',endAt:'2099-12-03T10:30:00.000Z',timezone:'Etc/UTC',operationId:'unified-duration-slot-too-short'});
  assert.equal(tooShort.status,400,'30-minute availability must be rejected when the administrator configured 45 minutes');
  const tooLong = await request('/slots',adminToken,'POST',{practitionerId:'unified-duration-practitioner',serviceId:'service-c',startAt:'2099-12-03T10:00:00.000Z',endAt:'2099-12-03T11:00:00.000Z',timezone:'Etc/UTC',operationId:'unified-duration-slot-too-long'});
  assert.equal(tooLong.status,400,'60-minute availability must be rejected when the administrator configured 45 minutes');
  for (const [slotId, minutes] of [['unified-duration-manual-short',30],['unified-duration-manual-long',60]] as const) {
    await db.doc('bookingSlots/'+slotId).set({practitionerId:'unified-duration-practitioner',serviceId:'service-c',startAt:'2099-12-03T10:00:00.000Z',endAt:new Date(Date.parse('2099-12-03T10:00:00.000Z')+minutes*60000).toISOString(),timezone:'Etc/UTC',enabled:true,bookingId:null});
    assert.equal((await confirm(slotId,'unified-duration-confirm-invalid-'+minutes)).status,409,'confirmation must reject a slot that does not exactly match administrator duration');
  }
  assert.equal((await confirm(await slot(45),'unified-duration-confirm-valid')).status,200);
  assert.equal((await db.doc('bookings/'+booking.id).get()).get('paymentStatus'),'not_required');
});

test('Phase 5 device registration is admin-only, owner-bound, removable and preferences shared', async()=>{
  const {db}=getFirebaseAdminServices();
  await db.doc('admins/studio-admin').set({});
  const device={token:'phase5-synthetic-device-token-0001',enabled:true};
  assert.equal((await request('/notification-devices',clientToken,'PUT',device)).status,403);
  assert.equal((await request('/notification-devices',adminToken,'PUT',{...device,uid:'forged'})).status,400);
  assert.equal((await request('/notification-devices',adminToken,'PUT',device)).status,200);
  assert.equal((await request('/notification-devices/preferences',adminToken,'PUT',{emailEnabled:true})).status,200);
  assert.equal((await (await request('/notification-devices/preferences',adminToken)).json() as any).emailEnabled,true);
  assert.equal((await request('/notification-devices',adminToken,'PUT',{...device,enabled:false})).status,200);
  const devices=await db.collection('notificationDevices').where('uid','==','studio-admin').get();
  assert.equal(devices.docs.some(d=>d.get('token')===device.token),false);
});

test('Phase 5 stable-device renewal replaces tokens, tombstones disable and rejects foreign ownership',async()=>{
  const {db}=getFirebaseAdminServices();await db.doc('admins/studio-admin').set({});
  const deviceId='11111111-1111-4111-8111-111111111111';
  const token='phase5-renewal-synthetic-token-0001';
  assert.equal((await request('/notification-devices',adminToken,'PUT',{deviceId,token,enabled:true})).status,200);
  assert.equal((await request('/notification-devices',adminToken,'PUT',{deviceId,token:token+'-renewed',enabled:true})).status,200);
  const devices=await db.collection('notificationDevices').where('uid','==','studio-admin').get();
  assert.equal(devices.docs.filter(d=>String(d.get('token')).startsWith(token)).length,1);
  assert.equal((await (await request('/notification-devices/status?deviceId='+deviceId,adminToken)).json() as any).enabled,true);
  const diagnostics=await request('/notification-devices/diagnostics',adminToken);assert.equal(diagnostics.status,200);assert.equal((await diagnostics.json() as any).displayConfirmed,false);
  assert.equal((await request('/notification-devices/diagnostics',clientToken)).status,403);
  assert.equal((await request('/notification-devices',adminToken,'PUT',{deviceId,enabled:false})).status,200);
  const disabled=await (await request('/notification-devices/status?deviceId='+deviceId,adminToken)).json() as any;
  assert.equal(disabled.enabled,false);assert.equal(disabled.renewable,false);
  assert.equal((await request('/notification-devices',adminToken,'PUT',{deviceId,token,enabled:true,renewal:true})).status,409);
  assert.equal((await request('/notification-devices',adminToken,'PUT',{deviceId,token,enabled:true})).status,200);
  const {createHash}=await import('node:crypto');const ownerId=createHash('sha256').update(token+'-foreign').digest('hex');
  await db.doc('notificationTokenOwners/'+ownerId).set({uid:'different-admin',deviceId:'unrelated'});
  assert.equal((await request('/notification-devices',adminToken,'PUT',{deviceId,token:token+'-foreign',enabled:true})).status,403);
});

test('selective administration and user deltas remain authenticated, complete and version-compatible', async () => {
  const { db } = getFirebaseAdminServices();
  const { DEMO_SERVICES } = await import('../services/demoData');
  await db.doc('administration/settings').set({ value: { ...INITIAL_SETTINGS, contactEmail: '', contactPhone: '', officeLocation: '' } });
  await db.doc('administration/services').set({ value: structuredClone(DEMO_SERVICES) });
  await db.doc('administration/reviews').set({ value: [] });
  await db.doc('publicCatalog/vision').set({ services: structuredClone(DEMO_SERVICES) });
  const state = await (await request('/administration?resources=services', adminToken)).json() as any;
  assert.deepEqual(Object.keys(state), ['services']);
  const ids = ['studio-client', 'studio-affiliate', 'missing-delta-profile'];
  const response = await request('/administration?resources=users&userIds=' + encodeURIComponent(JSON.stringify(ids)), adminToken);
  assert.equal(response.status, 200);
  const changes = (await response.json() as any).userChanges;
  assert.equal(changes.length, 3);
  assert.equal(changes.find((change: any) => change.id === ids[2]).value, null);
  assert.ok(changes.find((change: any) => change.id === ids[0]).value);
  for (const query of ['resources=unknown', 'resources=users,users', 'resources=users&userIds=bad', 'resources=users&userIds=' + encodeURIComponent(JSON.stringify(Array(51).fill('studio-client')))])
    assert.equal((await request('/administration?' + query, adminToken)).status, 400);
  assert.equal((await request('/administration?resources=users', clientToken)).status, 403);
  const { publishPublicReadModels } = await import('../server/publicReadModels');
  // Make the publication fixture deterministic and independent of emulator seed data.
  await db.doc('administration/settings').set({ value: { ...INITIAL_SETTINGS, contactEmail: '', contactPhone: '', officeLocation: '' } });
  await db.doc('administration/reviews').set({ value: [] });
  await db.doc('users/legacy-credential-canary').set({ passwordHash: 'SYNTHETIC_NOT_A_CREDENTIAL' });
  try {
    await assert.rejects(publishPublicReadModels(db), /Legacy credential fields/);
    assert.equal((await db.doc('administrationSignals/current').get()).get('profileFeedReady'), false);
  }
  finally { await db.doc('users/legacy-credential-canary').delete(); }
  await publishPublicReadModels(db);
  assert.equal((await db.doc('administrationSignals/current').get()).get('profileFeedReady'), true);
  const catalogPublication=(await db.doc('publicCatalog/vision').get()).data()!;
  assert.equal(catalogPublication.schemaVersion,1);assert.equal(catalogPublication.services.length,6);
  for (const key of ['settings', 'reviews']) {
    const publication = (await db.doc('publicAdministration/' + key).get()).data()!;
    assert.deepEqual(Object.keys(publication).sort(), ['schemaVersion', 'value']);
    assert.equal(publication.schemaVersion, 1);
    assert.doesNotMatch(JSON.stringify(publication), /passwordHash|passwordSalt|bankTransaction|birthDetails/);
  }
});

test('active appointment query retains every conflict candidate including invalid legacy dates', async () => {
  const { db } = getFirebaseAdminServices();
  const practitioner = 'traffic-conflict-fixture';
  const batch = db.batch();
  for (let i = 0; i < 20; i++) batch.set(db.doc('bookings/traffic-old-' + i), { affiliateId: practitioner, status: i % 2 ? 'completed' : 'cancelled' });
  batch.set(db.doc('bookings/traffic-active'), { affiliateId: practitioner, status: 'confirmed', appointmentStartAt: '2099-01-01T12:00:00.000Z' });
  batch.set(db.doc('bookings/traffic-legacy-active'), { affiliateId: practitioner, status: 'rescheduled' });
  await batch.commit();
  const old = await db.collection('bookings').where('affiliateId', '==', practitioner).limit(501).get();
  const optimized = await db.collection('bookings').where('affiliateId', '==', practitioner).where('status', 'in', ['confirmed', 'rescheduled']).limit(501).get();
  assert.equal(old.size, 22); assert.equal(optimized.size, 2);
  assert.deepEqual(optimized.docs.map(record => record.id).sort(), old.docs.filter(record => ['confirmed', 'rescheduled'].includes(record.get('status'))).map(record => record.id).sort());
  assert.ok(optimized.docs.some(record => record.get('appointmentStartAt') === undefined), 'legacy active appointments must reach the fail-closed validator');
});

test('service acceptance is independent of payment and completion; only assigned practitioner/admin may decide once', async () => {
  const { db } = getFirebaseAdminServices();
  const id = 'acceptance-' + randomUUID().replaceAll('-', '');
  await db.doc('users/studio-admin').set({ id: 'studio-admin', role: 'admin', activeStatus: 'active' });
  await db.doc('users/studio-affiliate').set({ id: 'studio-affiliate', role: 'affiliate', activeStatus: 'active' });
  await db.doc('bookings/' + id).set({ id, clientId: 'studio-client', affiliateId: 'studio-affiliate', status: 'pending_verification', paymentStatus: 'pending', version: 1 });
  const origin = base.replace(/\/api\/studio$/, '');
  const decide = (token: string, decision: 'accept'|'decline', operationId = randomUUID()) => fetch(`${origin}/api/bookings/${id}/service-acceptance`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, version: 1, operationId, reason: 'Explicit authorized service review.' }),
  });

  assert.equal((await decide(clientToken, 'accept')).status, 403);
  const operationId = randomUUID();
  const accepted = await decide(affiliateToken, 'accept', operationId);
  assert.equal(accepted.status, 200);
  assert.equal((await decide(affiliateToken, 'accept', operationId)).status, 200, 'same request replays idempotently');
  await db.doc('users/studio-affiliate').update({ activeStatus: 'disabled' });
  assert.equal((await decide(affiliateToken, 'accept', operationId)).status, 403, 'replay still requires current authorization');
  await db.doc('users/studio-affiliate').update({ activeStatus: 'active' });
  assert.equal((await decide(affiliateToken, 'decline')).status, 409, 'a second transition is rejected');
  const saved = await db.doc('bookings/' + id).get();
  assert.equal(saved.get('serviceAcceptance.status'), 'accepted');
  assert.equal(saved.get('serviceAcceptance.actorUid'), 'studio-affiliate');
  assert.ok(saved.get('serviceAcceptance.decidedAt'));
  assert.equal(saved.get('paymentStatus'), 'pending');
  assert.equal(saved.get('status'), 'pending_verification');
  assert.equal(saved.get('completedAt'), undefined);
  const event = await db.doc('bookingEvents/' + evidenceId(`service-acceptance:${id}:${operationId}`)).get();
  assert.equal(event.get('action'), 'service_acceptance_decided');
  assert.equal(event.get('actorUid'), 'studio-affiliate');
  assert.equal((await db.collection('adminNotifications').where('bookingId', '==', id).get()).size, 1);

  const adminId = id + '-admin';
  await db.doc('bookings/' + adminId).set({ id: adminId, clientId: 'studio-client', affiliateId: 'other-practitioner', status: 'pending_verification', paymentStatus: 'pending', version: 1 });
  const adminResponse = await fetch(`${origin}/api/bookings/${adminId}/service-acceptance`, {
    method: 'POST', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'decline', version: 1, operationId: randomUUID(), reason: 'Explicit Studio decision.' }),
  });
  assert.equal(adminResponse.status, 200);
  assert.equal((await db.doc('bookings/' + adminId).get()).get('serviceAcceptance.status'), 'declined');
  const declined = await request('/bookings/' + adminId + '/confirm', adminToken, 'POST', {
    version: 2, slotId: 'no-slot-needed', operationId: randomUUID(), notes: 'Confirmation must remain blocked after decline.',
  });
  assert.equal(declined.status, 409);
});
