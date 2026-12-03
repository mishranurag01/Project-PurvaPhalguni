import { servicePriceAcknowledgement } from '../shared/publicServiceCatalog';
import { PUBLISHED_CONSENT_VERSION } from '../shared/consentPolicy';
import { Timestamp } from 'firebase-admin/firestore';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app';
import {getFirebaseAdminServices} from '../server/firebaseAdmin';
import {bookingRequestLimit} from '../server/bookingRequestPolicy';

test('booking quota configuration fails closed',()=>{
  assert.equal(bookingRequestLimit(undefined),3);
  for(const value of ['0','-1','garbage','3.5','101',''])assert.throws(()=>bookingRequestLimit(value));
  assert.equal(bookingRequestLimit('2'),2);
});
test('Epsilon: atomic intake protection and authoritative legacy contracts',{timeout:60000},async t=>{
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&process.env.FIREBASE_AUTH_EMULATOR_HOST&&process.env.GCLOUD_PROJECT?.startsWith('demo-'));
  process.env.FIREBASE_PROJECT_ID='demo-purvaphalguni';const oldEnabled=process.env.STUDIO_BACKEND_ENABLED;process.env.STUDIO_BACKEND_ENABLED='true';
  const {auth,db}=getFirebaseAdminServices();const users={'epsilon-client':'client','user-client-1':'client','user-affiliate-1':'affiliate','epsilon-admin':'admin','epsilon-other':'client'};
  const tokens:Record<string,string>={};
  for(const [uid,role] of Object.entries(users)){
    try{await auth.deleteUser(uid);}catch{}
    await auth.createUser({uid,email:`${uid}@example.test`,password:'SyntheticEpsilon2026!',emailVerified:true});
    await db.doc('users/'+uid).set({id:uid,name:uid,email:`${uid}@example.test`,role,activeStatus:'active',assignedAffiliateId:'user-affiliate-1',consentGiven:true,consentWithdrawn:false});
    const response:Response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:`${uid}@example.test`,password:'SyntheticEpsilon2026!',returnSecureToken:true})});
    assert.equal(response.status,200);tokens[uid]=(await response.json()).idToken;
  }
  await db.doc('admins/epsilon-admin').set({enabled:true});
  await db.doc('publicCatalog/vision').set({services:['service-a','service-c'].map((id,i)=>({id,code:id==='service-a'?'A':'C',name:id==='service-a'?'Astrology':'Cartomancy',isActive:true,durationMinutes:id==='service-a'?40:30,currency:'INR',price:i?0:499,visionPricing:{original:i?0:799,discounted:i?0:499,festive:0,serviceEnabled:true}}))});
  const server=createApp().listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${(server.address() as any).port}/api`;
  const request=async(path:string,uid:string,method='GET',body?:unknown)=>{
    const response=await fetch(base+path,{method,headers:{Authorization:`Bearer ${tokens[uid]}`,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,data:await response.json()};
  };
  const freeAcknowledgement=servicePriceAcknowledgement((await db.doc('publicCatalog/vision').get()).get('services')[1]);
  const input={workflow:'unpaid_request',priceAcknowledgement:servicePriceAcknowledgement((await db.doc('publicCatalog/vision').get()).get('services')[0]),idempotencyKey:'epsilon-request-000001',serviceId:'service-a',clientName:'Synthetic Client',clientPhone:'+919876543210',whatsappConsent:true,date:'2099-01-01',time:'14:00',timezone:'Etc/UTC',consentVersion:PUBLISHED_CONSENT_VERSION,consentAccepted:true,nonMedicalConfirmed:true,clientIntention:'Synthetic',birthDetails:{date:'2000-01-01',time:'12:00',city:'Synthetic',latitude:0,longitude:0}};
  let firstId='';
  try{
    await t.test('different-key concurrent equivalents reuse one pending receipt and notification',async()=>{
      const results=await Promise.all(Array.from({length:5},(_,i)=>request('/bookings','epsilon-client','POST',{...input,idempotencyKey:`epsilon-equivalent-000${i}`})));
      assert.equal(results.filter(r=>r.status===201).length,1);assert.equal(results.filter(r=>r.status===200).length,4);
      firstId=results[0].data.id;assert.ok(results.every(r=>r.data.id===firstId));
      const stored=await db.doc('bookings/'+firstId).get();assert.equal(stored.get('status'),'pending_verification');assert.equal(stored.get('paymentStatus'),'pending');
      assert.equal((await db.collection('adminNotifications').where('bookingId','==',firstId).get()).size,1);
      assert.equal((await db.collection('bookingEvents').where('bookingId','==',firstId).get()).size,1);
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-equivalent-0000',clientName:'Conflict'})).status,409);
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-other-conflict',clientName:'Conflict'})).status,409);
    });
    await t.test('failed requests do not consume quota; concurrency admits only three rolling creations',async()=>{
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-invalid-00001',consentAccepted:false})).status,400);
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-unavailable01',serviceId:'service-m',date:'2099-03-01'})).status,409);
      const results=await Promise.all(Array.from({length:4},(_,i)=>request('/bookings','epsilon-client','POST',{...input,idempotencyKey:`epsilon-distinct-000${i}`,date:`2099-01-0${i+2}`})));
      assert.equal(results.filter(r=>r.status===201).length,2);assert.equal(results.filter(r=>r.status===429).length,2);
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-replay-quota01'})).status,200);
      const history=await db.collection('bookings').where('clientId','==','epsilon-client').get();assert.equal(history.size,3);
      for(const doc of history.docs)await doc.ref.update({createdAt:new Date(Date.now()-86400001).toISOString()});
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,date:'2099-02-01',idempotencyKey:'epsilon-new-window001',serviceId:'service-c',priceAcknowledgement:freeAcknowledgement})).status,201);
    });
    await t.test('active equivalents persist beyond quota window; terminal bookings permit new intake',async()=>{
      assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-old-active001'})).data.id,firstId);
      await db.doc('bookings/'+firstId).update({status:'cancelled'});
      const replacement=await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-replacement01'});assert.equal(replacement.status,201);assert.notEqual(replacement.data.id,firstId);
      await db.doc('users/epsilon-client').update({consentWithdrawn:true});assert.equal((await request('/bookings','epsilon-client','POST',{...input,idempotencyKey:'epsilon-no-consent001'})).status,403);
      await db.doc('users/epsilon-client').update({consentWithdrawn:false});
    });
    await t.test('service types and admin-managed records remain independent; safe cancellation is idempotent',async()=>{
      for(let i=0;i<4;i++)await db.doc('bookings/epsilon-admin-managed-'+i).set({clientId:'epsilon-other',serviceId:'service-a',status:'confirmed',createdAt:new Date().toISOString()});
      const paid=await request('/bookings','epsilon-other','POST',{...input,idempotencyKey:'epsilon-other-paid001',date:'2099-10-01'});assert.equal(paid.status,201);
      const free=await request('/bookings','epsilon-other','POST',{...input,idempotencyKey:'epsilon-other-free001',date:'2099-10-01',serviceId:'service-c',priceAcknowledgement:freeAcknowledgement});assert.equal(free.status,201);assert.equal(free.data.amount,0);assert.equal(free.data.paymentStatus,'pending');
      const path='/bookings/'+paid.data.id+'/status';
      assert.equal((await request(path,'epsilon-other','PATCH',{status:'confirmed'})).status,409);
      const cancelled=await Promise.all([request(path,'epsilon-other','PATCH',{status:'cancelled'}),request(path,'epsilon-other','PATCH',{status:'cancelled'})]);assert.ok(cancelled.every(r=>r.status===200));
      assert.equal((await db.collection('adminNotifications').where('bookingId','==',paid.data.id).get()).size,2);
      assert.equal((await request(path,'epsilon-client','PATCH',{status:'cancelled'})).status,403);
    });
    await t.test('notes deny stale memory assignment, withdrawn consent, cross-client and foreign authors',async()=>{
      const target=db.doc('users/user-client-1');await target.update({assignedAffiliateId:'someone-else',consentGiven:false});
      assert.equal((await request('/clients/user-client-1/notes','user-affiliate-1')).status,403);
      assert.equal((await request('/clients/user%2Dclient-1/notes','user-affiliate-1')).status,403);
      assert.equal((await request('/CLIENTS/user-client-1/NOTES','user-affiliate-1')).status,403);
      await target.update({assignedAffiliateId:'user-affiliate-1',consentGiven:true});
      await db.doc('practitionerNotes/epsilon-foreign-note').set({clientId:'user-client-1',authorId:'someone-else',text:'Confidential'});
      const saved=await request('/clients/user-client-1/notes','user-affiliate-1','POST',{note:'Synthetic trusted note',id:'epsilon-foreign-note'});assert.equal(saved.status,201);assert.notEqual(saved.data.data.id,'epsilon-foreign-note');
      const read=await request('/clients/user-client-1/notes','user-affiliate-1');assert.equal(read.status,200);assert.ok(read.data.data.every((n:any)=>n.authorId==='user-affiliate-1'));
      assert.equal((await request('/clients/user-client-1/notes','epsilon-other')).status,403);
      assert.equal((await request('/clients/user-client-1/notes','user-client-1')).status,403);
      assert.equal((await request('/clients/user-client-1/notes','epsilon-admin')).status,200);
      await target.update({consentWithdrawn:true});assert.equal((await request('/clients/user-client-1/notes','user-affiliate-1')).status,403);
      await target.update({consentWithdrawn:false,activeStatus:'suspended'});assert.equal((await request('/clients/user-client-1/notes','user-affiliate-1')).status,403);
      await target.update({activeStatus:'active'});
    });
    await t.test('profile and consent aliases persist safely and booking reads enforce ownership',async()=>{
      await db.doc('users/user-client-1').update({createdAt:Timestamp.now()});
      assert.equal((await request('/clients/user-client-1','epsilon-other')).status,403);
      const update=await request('/clients/user-client-1','user-client-1','PATCH',{name:'Updated',role:'admin',assignedAffiliateId:'someone-else'});assert.equal(update.status,200);assert.equal(update.data.data.role,'client');
      const profile=await request('/client/profile','user-client-1');assert.equal(profile.data.data.name,'Updated');assert.equal(typeof profile.data.data.createdAt,'string');
      assert.equal((await request('/clients/user-client-1/consent/withdraw','user-client-1','POST',{})).status,200);
      const withdrawn=await db.doc('users/user-client-1').get();assert.equal(withdrawn.get('consentGiven'),false);assert.ok(withdrawn.get('lastConsentWithdrawalAt').toMillis());
      assert.equal((await request('/clients/user-client-1/consent','user-client-1','POST',{version:PUBLISHED_CONSENT_VERSION})).status,200);
      assert.equal((await request('/clients/user-client-1/consent','user-client-1')).data.data.consentGiven,true);
      assert.equal((await request('/bookings/'+firstId,'epsilon-other')).status,403);
      assert.equal((await request('/bookings/'+firstId,'epsilon-client')).status,200);
      assert.equal((await request('/client/bookings','epsilon-client')).status,200);
    });
  }finally{
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(oldEnabled===undefined)delete process.env.STUDIO_BACKEND_ENABLED;else process.env.STUDIO_BACKEND_ENABLED=oldEnabled;
    for(const uid of Object.keys(users))await auth.deleteUser(uid);
  }
});
