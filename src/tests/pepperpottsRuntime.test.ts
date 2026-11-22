import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createPepperpottsRuntime } from '../server/pepperpottsRuntime';

test('runtime fails closed by default and accepts complete temporary test configuration', async () => {
  assert.throws(() => createPepperpottsRuntime({} as any, {} as NodeJS.ProcessEnv), /disabled/);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pp-runtime-')); const key=path.join(dir,'key.pem'), cert=path.join(dir,'cert.pem');
  const app=initializeApp({projectId:'demo-purvaphalguni'},'pp-runtime-test');
  try {
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','2','-subj','/CN=Runtime Test']);
    await fs.chmod(key,0o600);
    const fingerprint=execFileSync('openssl',['x509','-in',cert,'-noout','-fingerprint','-sha256'],{encoding:'utf8'}).trim().split('=').at(-1)!;
    const env={PEPPERPOTTS_ISSUANCE_ENABLED:'true',PEPPERPOTTS_VERIFICATION_ORIGIN:'https://example.invalid',PEPPERPOTTS_TOKEN_KEY_ACTIVE:'v1',PEPPERPOTTS_TOKEN_KEYS_JSON:JSON.stringify({v1:crypto.randomBytes(32).toString('base64url')}),PEPPERPOTTS_SIGNING_KEY_FILE:key,PEPPERPOTTS_SIGNING_CERT_FILE:cert,PEPPERPOTTS_SIGNING_CERT_SHA256:fingerprint} as NodeJS.ProcessEnv;
    const runtime=createPepperpottsRuntime(getFirestore(app),env);
    assert.equal(typeof runtime.issue,'function'); assert.equal(typeof runtime.adapter.getOrCreateIssuance,'function');
    await assert.rejects(runtime.issue('missing-booking-ref'), /Authoritative booking not found/);
  } finally { await deleteApp(app); await fs.rm(dir,{recursive:true,force:true}); }
});
