import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createReceiptSigningService } from '../server/receiptSigningService';
import { createHash } from 'node:crypto';
import { LEGACY_RECEIPT_ENVIRONMENT, LEGACY_TOKEN_HASH_COLLECTION } from '../../packages/receipts/receipt-legacy-compatibility.mjs';
const bookingId='receipt-runtime-booking'; const reference='PF26-ABCDEFGH';
const bankId=createHash('sha256').update(reference).digest('hex'); const auditId='a'.repeat(64);

async function seedEligible(db:any, overrides:Record<string,unknown>={}) {
  process.env.STUDIO_UPI_ACCOUNT_IDS='test-account';
  await db.doc(`bookingPublicReferences/${reference}`).set({bookingId});
  await db.doc(`bookings/${bookingId}`).set({clientId:'client-uid',publicReference:reference,clientName:'Test Customer',clientEmail:'test@example.invalid',serviceName:'Consultation',serviceCategory:'Test',deliveryMode:'Online',amount:900,currency:'INR',status:'confirmed',paymentStatus:'paid',paymentVerification:{method:'manual_upi_reconciled',bankTransactionId:bankId,verifiedAt:'2026-11-20T10:00:00.000Z'},serviceAcceptance:{status:'accepted',actorUid:'admin-uid',decidedAt:'2026-11-20T10:01:00.000Z',eventId:auditId},...overrides});
  await db.doc(`manualPaymentClaims/${bookingId}`).set({status:'reconciled',bankTransactionId:bankId,reference:'UTR-TEST-ONLY',amountPaise:90000,paymentDate:'2026-11-20'});
  await db.doc(`bankTransactions/${bankId}`).set({source:'bank_statement_import',beneficiaryAccountId:'test-account',direction:'credit',status:'settled',currency:'INR',reference:'UTR-TEST-ONLY',amountPaise:90000,paymentDate:'2026-11-20',statementSha256:'b'.repeat(64),sourceRecordId:'test-row',matchedBookingId:bookingId,ledgerDate:'2026-11-20'});
  await db.doc(`bookingEvents/${auditId}`).set({bookingId,action:'service_acceptance_decided',decision:'accept',actorUid:'admin-uid',createdAt:'2026-11-20T10:01:00.000Z'});
}

test('runtime fails closed by default and accepts complete temporary test configuration', async () => {
  assert.throws(() => createReceiptSigningService({} as any, {} as NodeJS.ProcessEnv), /disabled/);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'receipt-runtime-')); const key=path.join(dir,'key.pem'), cert=path.join(dir,'cert.pem');
  const app=initializeApp({projectId:'demo-purvaphalguni'},'receipt-runtime-test');
  try {
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','2','-subj','/CN=Runtime Test']);
    await fs.chmod(key,0o600);
    const fingerprint=execFileSync('openssl',['x509','-in',cert,'-noout','-fingerprint','-sha256'],{encoding:'utf8'}).trim().split('=').at(-1)!;
    const settings:Record<string,string>={RECEIPT_SIGNING_ENABLED:'true',RECEIPT_VERIFICATION_ORIGIN:'https://example.invalid',RECEIPT_TOKEN_KEY_ACTIVE:'v1',RECEIPT_TOKEN_KEYS_JSON:JSON.stringify({v1:crypto.randomBytes(32).toString('base64url')}),RECEIPT_SIGNING_KEY_FILE:key,RECEIPT_SIGNING_CERT_FILE:cert,RECEIPT_SIGNING_CERT_SHA256:fingerprint};
    const legacy=LEGACY_RECEIPT_ENVIRONMENT as unknown as Record<string,string>;
    const env=Object.fromEntries(Object.entries(settings).map(([name,value])=>[legacy[name]??name,value])) as NodeJS.ProcessEnv;
    const db=getFirestore(app); const runtime=createReceiptSigningService(db,env);
    assert.equal(typeof runtime.issue,'function'); assert.equal(typeof runtime.adapter.getOrCreateIssuance,'function');
    await assert.rejects(runtime.issue('missing-booking-ref'), /Authoritative booking not found/);
    await seedEligible(db);
    const [first,second]=await Promise.all([runtime.issue(reference),runtime.issue(reference)]);
    assert.equal(first.status,'ISSUED'); assert.equal(second.status,'ISSUED');
    assert.equal(first.pdf?.length! > 0,true); assert.equal(second.pdf?.length! > 0,true);
    const saved=await runtime.adapter.getIssuanceForRendering(reference);
    assert.equal(saved?.record.receiptIdentity,reference);
    assert.ok(saved?.verificationToken); assert.equal((await db.collection(LEGACY_TOKEN_HASH_COLLECTION).get()).docs.length,1);
    const migrated = createReceiptSigningService(db, settings as NodeJS.ProcessEnv);
    const existing = await migrated.adapter.getIssuanceForRendering(reference);
    assert.equal(existing?.verificationToken, saved?.verificationToken);
    assert.equal((await migrated.issue(reference)).status, 'ISSUED');
    assert.equal((await db.collection(LEGACY_TOKEN_HASH_COLLECTION).get()).docs.length, 1);
    const badRef='PF26-BCDEFGHI'; await db.doc(`bookingPublicReferences/${badRef}`).set({bookingId:'bad-booking'});
    await db.doc('bookings/bad-booking').set({clientName:'x',clientEmail:'x',serviceName:'x',amount:900,currency:'INR',paymentStatus:'pending'});
    assert.notEqual((await runtime.issue(badRef)).status,'ISSUED');
  } finally { await deleteApp(app); await fs.rm(dir,{recursive:true,force:true}); }
});
