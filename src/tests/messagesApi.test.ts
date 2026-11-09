import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { createMessagesRouter } from '../server/messages';
import { ApiRequestBudget } from '../server/apiRateLimit';
import { stagingRoute } from '../../deploy/staging/policy';

test('messaging ingress allows exact, bounded conversations only', () => {
  assert.equal(stagingRoute('/api/messages','GET'),true);
  assert.equal(stagingRoute('/api/messages','POST'),false);
  for (const method of ['GET','POST']) assert.equal(stagingRoute('/api/messages/peer',''+method),true);
  for (const path of ['/api/messages/peer/forged','/api/messages/../users','/api/messages/'+'a'.repeat(129)]) assert.equal(stagingRoute(path,'POST'),false);
  assert.equal(stagingRoute('/api/messages/peer','DELETE'),false);
});
test('isolated Firebase messaging persists, deduplicates, and rejects unauthorized conversations', async t => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST && /^demo-/.test(process.env.GCLOUD_PROJECT || ''), 'Emulators and a demo project are required');
  process.env.FIREBASE_PROJECT_ID='demo-purvaphalguni';
  const previous=process.env.STUDIO_BACKEND_ENABLED;process.env.STUDIO_BACKEND_ENABLED='true';
  const services=getFirebaseAdminServices(), {auth,db}=services;
  const client='audit2-client', peer='audit2-practitioner', other='audit2-other-client', stranger='audit2-other-practitioner', unassigned='audit2-unassigned';
  const users=[client,peer,other,stranger,unassigned], password='SyntheticAudit2026!';
  const tokens=new Map<string,string>();
  for(const uid of users){
    try{await auth.deleteUser(uid);}catch{}
    await auth.createUser({uid,email:`${uid}@example.test`,password});
    await db.doc('users/'+uid).set({id:uid,name:uid,email:`${uid}@example.test`,role:uid.includes('practitioner')?'affiliate':'client',activeStatus:'active',permissions:{canDirectMessageClients:true},consentGiven:true,consentWithdrawn:false,...(uid===unassigned?{}:{assignedAffiliateId:peer})});
    const r: Response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:`${uid}@example.test`,password,returnSecureToken:true})});assert.equal(r.status,200);tokens.set(uid,(await r.json()).idToken);
  }
  const app=express();app.locals.apiRequestBudget=new ApiRequestBudget();app.use(express.json());app.use('/api/messages',createMessagesRouter(()=>services));
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const origin=`http://127.0.0.1:${(server.address() as any).port}`;
  const request=(uid:string,path='',body?:unknown)=>fetch(origin+'/api/messages'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:`Bearer ${tokens.get(uid)||uid}`},...(body?{body:JSON.stringify(body)}:{})});
  const id='audit2-message-'+crypto.randomUUID(), text='Persisted isolated message';
  try{
    await t.test('authentication and role boundaries',async()=>{
      assert.equal((await request('forged')).status,401);
      assert.equal((await fetch(origin+'/api/messages')).status,401);
      assert.equal((await request(client,'/'+peer,{id,text,senderId:other})).status,400);
      assert.equal((await request(client,'/'+stranger,{id,text})).status,403);
      assert.equal((await request(stranger,'/'+client)).status,403);
      assert.equal((await request(other,'/'+client)).status,403);
    });
    await t.test('unassigned clients have no contacts and cannot send',async()=>{
      assert.deepEqual((await (await request(unassigned)).json()).contacts,[]);
      assert.equal((await request(unassigned,'/'+peer,{id,text})).status,403);
    });
    await t.test('confirmed commit and idempotent retries persist one message',async()=>{
      const results=await Promise.all([request(client,'/'+peer,{id,text}),request(client,'/'+peer,{id,text})]);
      for(const result of results){assert.equal(result.status,200);assert.equal((await result.json()).message.senderId,client);}
      const record=await db.doc('messages/'+id).get();assert.equal(record.get('recipientId'),peer);assert.equal(record.get('text'),text);assert.ok(record.get('conversationId'));assert.ok(record.get('createdAt').toMillis()>0);
      assert.equal((await db.collection('messages').where('conversationId','==',record.get('conversationId')).get()).size,1);
      assert.equal((await request(client,'/'+peer,{id,text:'changed'})).status,409);
    });
    await t.test('fresh requests and practitioner replies read persisted data only',async()=>{
      const records=(await (await request(client,'/'+peer)).json()).messages;assert.equal(records[0].text,text);
      assert.deepEqual((await (await request(other,'/'+peer)).json()).messages,[]);
      const reply=await request(peer,'/'+client,{id:'audit2-reply-'+crypto.randomUUID(),text:'Persisted reply'});assert.equal(reply.status,200);
      assert.equal((await (await request(client,'/'+peer)).json()).messages.length,2);
      assert.equal((await (await request(peer)).json()).contacts.some((item:any)=>item.id===client),true);
    });
    await t.test('assignment, consent and account changes revoke reads and writes',async()=>{
      for(const patch of [{assignedAffiliateId:stranger},{consentWithdrawn:true},{activeStatus:'suspended'}]){
        await db.doc('users/'+client).update(patch);
        assert.equal((await request(client,'/'+peer)).status,403);assert.equal((await request(client,'/'+peer,{id,text})).status,403);
        await db.doc('users/'+client).update({assignedAffiliateId:peer,consentWithdrawn:false,activeStatus:'active'});
      }
      await auth.updateUser(peer,{disabled:true});assert.equal((await request(client,'/'+peer)).status,403);assert.deepEqual((await (await request(client)).json()).contacts,[]);await auth.updateUser(peer,{disabled:false});
      await auth.updateUser(client,{disabled:true});assert.equal((await request(client,'/'+peer)).status,401);await auth.updateUser(client,{disabled:false});
    });
    await t.test('explicit permission changes revoke contacts, reads and ingestion in both directions',async()=>{
      for (const permissions of [{}, {canDirectMessageClients:'true'}, {canDirectMessageClients:false}]) {
        await db.doc('users/'+peer).update({permissions});
        for (const [from,to] of [[client,peer],[peer,client]]) {
          assert.equal((await request(from)).status,403);
          assert.equal((await request(from,'/'+to)).status,403);
          assert.equal((await request(from,'/'+to,{id:crypto.randomUUID(),text:'Denied'})).status,403);
        }
      }
      await db.doc('users/'+peer).update({permissions:{canDirectMessageClients:true}});
      assert.equal((await request(client,'/'+peer)).status,200);
    });
    await t.test('disabled backend fails closed',async()=>{process.env.STUDIO_BACKEND_ENABLED='false';assert.equal((await request(client)).status,503);});
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));for(const uid of users){await auth.deleteUser(uid);await db.doc('users/'+uid).delete();}if(previous===undefined)delete process.env.STUDIO_BACKEND_ENABLED;else process.env.STUDIO_BACKEND_ENABLED=previous;}
});
