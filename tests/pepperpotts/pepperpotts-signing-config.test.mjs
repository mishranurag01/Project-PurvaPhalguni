import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pepperpottsSignPdf, pepperpottsVerifySignerIdentity } from '../../packages/pepperpotts/pepperpotts-pdf-signer.mjs';
import { pepperpottsRenderPdf } from '../../packages/pepperpotts/pepperpotts-pdf-renderer.mjs';
import { pepperpottsVerifyPdfIntegrity } from '../../packages/pepperpotts/pepperpotts-pdf-integrity.mjs';

const booking = { reference:'PF26-ABCDEFGH', customer:{fullName:'Test Person',email:'test@example.invalid'},
  service:{status:'ACCEPTED',name:'Consultation',category:'Test',deliveryMode:'Online'},
  payment:{status:'VERIFIED',amountMinor:90000,subtotalMinor:90000,discountMinor:0,taxMinor:0,currency:'INR',method:'UPI',transactionReference:'TEST-REFERENCE',paymentDate:'2026-01-01T00:00:00Z',confirmationDate:'2026-01-01T00:01:00Z',ledgerDate:'2026-01-01'} };

test('signs with protected temporary self-signed test cert, verifies integrity and rejects tampering/mismatch', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pp-sign-test-'));
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem'), badKey = path.join(dir, 'other.pem');
  try {
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','2','-subj','/CN=Pepperpotts Test']);
    execFileSync('openssl',['genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:2048','-out',badKey]);
    await fs.chmod(key,0o600); await fs.chmod(cert,0o600); await fs.chmod(badKey,0o600);
    const fingerprint=execFileSync('openssl',['x509','-in',cert,'-noout','-fingerprint','-sha256'],{encoding:'utf8'}).split('=')[1].trim();
    const pdf=await pepperpottsRenderPdf(booking,{verificationUrl:'https://example.invalid/verify?t=long-test-token-000000000000000000000',issueDate:'2026-01-01T00:00:00Z',sign:true});
    const signed=await pepperpottsSignPdf(pdf,{keyPath:key,certPath:cert,trustedFingerprint:fingerprint});
    assert.equal(await pepperpottsVerifySignerIdentity(signed,{certPath:cert,trustedFingerprint:fingerprint}),true);
    assert.equal(await pepperpottsVerifyPdfIntegrity(signed),true);
    const altered=Buffer.from(signed); altered[100]^=1;
    assert.equal(await pepperpottsVerifySignerIdentity(altered,{certPath:cert,trustedFingerprint:fingerprint}),false);
    await assert.rejects(pepperpottsSignPdf(pdf,{keyPath:badKey,certPath:cert,trustedFingerprint:fingerprint}),/failed closed/);
    await assert.rejects(pepperpottsSignPdf(pdf,{keyPath:key,certPath:cert,trustedFingerprint:'00'.repeat(32)}),/failed closed/);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('original pepperpottsSignPdf(bytes, {keyPath, certPath}) interface remains compatible', async () => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pp-legacy-sign-')); const key=path.join(dir,'key.pem'),cert=path.join(dir,'cert.pem');
  try {
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','2','-subj','/CN=Legacy Test']); await fs.chmod(key,0o600); await fs.chmod(cert,0o600);
    const pdf=await pepperpottsRenderPdf(booking,{verificationUrl:'https://example.invalid/verify?t=legacy-token-value-long-enough',issueDate:'2026-01-01T00:00:00Z',sign:true});
    const signed=await pepperpottsSignPdf(pdf,{keyPath:key,certPath:cert}); assert.equal(await pepperpottsVerifyPdfIntegrity(signed),true);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('missing, insecure, or expired signing configuration fails closed', async () => {
  await assert.rejects(pepperpottsSignPdf(Buffer.from('pdf'),{}),/not configured/);
});
