import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createReceiptTokenProtector } from '../../packages/receipts/receipt-token-protection.mjs';
const key=()=>crypto.randomBytes(32).toString('base64url');
test('AES-GCM protects token, rejects tampering, and recovers old versions during rotation',()=>{
 const oldKey=key(), active=key(), token='verification-token-value-long-enough-for-test';
 const old=createReceiptTokenProtector({activeVersion:'v1',keys:{v1:oldKey}}); const envelope=old.protect(token);
 const rotated=createReceiptTokenProtector({activeVersion:'v2',keys:{v1:oldKey,v2:active}});
 assert.equal(rotated.recover(envelope),token); const current=rotated.protect(token); assert.equal(current.split('.')[1],'v2');
 assert.equal(rotated.recover(current),token); assert.notEqual(envelope,token);
 const parts=envelope.split('.'); parts[3]=`${parts[3].slice(0,-1)}A`;
 assert.throws(()=>rotated.recover(parts.join('.')),/recovery failed/);
 assert.throws(()=>createReceiptTokenProtector({activeVersion:'v2',keys:{v2:'weak'}}),/configuration is invalid/);
});
