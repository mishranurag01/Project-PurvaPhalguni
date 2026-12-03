import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deliverFeedback } from '../server/feedbackDelivery';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import express from 'express';
import { feedbackRouter } from '../server/feedback';

test('durable receipts deduplicate concurrent requests, replay success, reject changed payloads and fence expired uncertainty',async()=>{
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST,'Run with Firestore emulator');process.env.FIREBASE_PROJECT_ID='demo-purvaphalguni';
  const id=randomUUID();let sends=0;let release!:()=>void;const waiting=new Promise<void>(r=>{release=r;});let started!:()=>void;const ready=new Promise<void>(r=>{started=r;});
  const first=deliverFeedback(id,{comment:'synthetic'},async key=>{assert.equal(key,'feedback/'+id);sends++;started();await waiting;});await ready;
  assert.equal(await deliverFeedback(id,{comment:'synthetic'},async()=>{sends++;}),'busy');release();assert.equal(await first,'delivered');
  assert.equal(await deliverFeedback(id,{comment:'synthetic'},async()=>{sends++;}),'delivered');assert.equal(sends,1);
  assert.equal(await deliverFeedback(id,{comment:'different'},async()=>assert.fail()),'conflict');
  const uncertain=randomUUID();await assert.rejects(deliverFeedback(uncertain,{comment:'synthetic'},async()=>{throw Error('ambiguous timeout');}));
  const db=getFirebaseAdminServices().db;await db.doc('feedbackDeliveryReceipts/'+uncertain).update({started:Date.now()-24*3600000});
  assert.equal(await deliverFeedback(uncertain,{comment:'synthetic'},async()=>assert.fail()),'uncertain');
  const snapshot=await db.doc('feedbackDeliveryReceipts/'+id).get();assert.equal(snapshot.get('comment'),undefined);
});
test('ambiguous retries reuse provider key and receipt persists across caller instances',async()=>{
 const id=randomUUID();const keys:string[]=[];await assert.rejects(deliverFeedback(id,{comment:'synthetic'},async key=>{keys.push(key);throw Error('lost response');}));
 assert.equal(await deliverFeedback(id,{comment:'synthetic'},async key=>{keys.push(key);}),'delivered');assert.deepEqual(keys,['feedback/'+id,'feedback/'+id]);
});
test('feedback endpoint keeps validation and sends one Resend email with stable idempotency header',async()=>{
 const old=process.env.RESEND_API_KEY;process.env.RESEND_API_KEY='synthetic-only';const original=globalThis.fetch;let sends=0;
 globalThis.fetch=async(input,init)=>{if(String(input)==='https://api.resend.com/emails'){sends++;assert.match(new Headers(init?.headers).get('Idempotency-Key')!,/^feedback\//);return Response.json({id:'synthetic-provider-id'});}return original(input,init);};
 const app=express();app.use(express.json());app.use('/feedback',feedbackRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+(server.address() as any).port+'/feedback';const submissionId=randomUUID();const payload={submissionId,rating:'good',category:'Other',comment:'Synthetic feedback only'};
 try {
 for(let i=0;i<2;i++){const response=await original(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});assert.equal(response.status,201);assert.equal((await response.json()).success,true);}
 assert.equal(sends,1);
 assert.equal((await original(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,comment:'Changed synthetic feedback'})})).status,409);
 assert.equal((await original(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,comment:'short'})})).status,400);
 }finally{globalThis.fetch=original;if(old===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=old;await new Promise<void>(r=>server.close(()=>r()));}
});
