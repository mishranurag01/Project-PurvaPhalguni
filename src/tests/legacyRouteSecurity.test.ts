import { FieldValue } from 'firebase-admin/firestore';
import { PUBLISHED_CONSENT_VERSION } from '../shared/consentPolicy';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';
import { matchLegacyRoute, denyLegacyAuthorityFallback } from '../server/legacyRoutePolicy';

const chartPaths = ['/charts/generate', '/charts/generate/', '/CHARTS/GENERATE/', '/ch%61rts/%67enerate/', '/charts/generate%2f'];
const variants = (path: string) => [path, path + '/', path.replace(/^(\/[a-z]+)/, value => value.toUpperCase()) + '/', path.replace('user-client-1', 'user%2Dclient-1')];

test('legacy route policy normalizes case, one trailing slash and encoded paths centrally', () => {
  for (const path of chartPaths) assert.ok(matchLegacyRoute(path)?.chartRoute, path);
  for (const path of ['/clients/User-1','/clients/User-1/notes','/clients/User-1/consent','/clients/User-1/consent/withdraw',
    '/client/profile','/client/bookings','/bookings','/bookings/Booking-1','/bookings/Booking-1/status','/affiliate/clients','/affiliate/bookings']) {
    for (const value of [path,path+'/',path.replace(/\/([a-z]+)(?=\/|$)/g,part=>part.toUpperCase()),path.replace(/clients/,'cl%69ents')]) assert.ok(matchLegacyRoute(value),value);
  }
  assert.equal(matchLegacyRoute('/CLIENTS/User-1/NOTES/')?.clientRoute?.[1],'User-1');
  for (const path of ['/charts/generate-evil','/charts/generate/extra','/clients/User-1/notes/withdraw','/clients/User-1/unknown','/client/profile/extra','/bookings/Booking-1/status/extra']) assert.equal(matchLegacyRoute(path),undefined,path);
  assert.throws(()=>matchLegacyRoute('/charts/%'),{status:400,code:'VALIDATION_ERROR'});
});

test('live fallback barrier cannot expose a prototype even if authoritative dispatch is omitted', {timeout:10000}, async () => {
  const old=process.env.STUDIO_BACKEND_ENABLED; process.env.STUDIO_BACKEND_ENABLED='true';
  let hits=0;
  const app=express();app.use(denyLegacyAuthorityFallback);app.use((_req,res)=>{hits++;res.json({prototype:true});});
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  try {
    const base=`http://127.0.0.1:${(server.address() as any).port}`;
    for (const path of [...chartPaths,'/CLIENTS/user-client-1/NOTES/','/client/profile/','/bookings/example/status/','/affiliate/clients/']) {
      const response=await fetch(base+path,{method:'POST',signal:AbortSignal.timeout(5000)});
      assert.equal(response.status,503,path);assert.equal((await response.json()).error.code,'AUTHORITATIVE_ROUTE_REQUIRED');
    }
    assert.equal(hits,0);
    // The existing checkout gate, unrelated routes and isolated prototype mode remain reachable.
    assert.equal((await fetch(base+'/bookings',{method:'POST'})).status,200);
    assert.equal((await fetch(base+'/unrelated')).status,200);
    process.env.STUDIO_BACKEND_ENABLED='false';
    assert.equal((await fetch(base+'/charts/generate/',{method:'POST'})).status,200);
  } finally {
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(old===undefined)delete process.env.STUDIO_BACKEND_ENABLED;else process.env.STUDIO_BACKEND_ENABLED=old;
  }
});

test('Kappa: route variants retain authoritative identity, assignment, consent and response contracts', {timeout:90000}, async t => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&process.env.FIREBASE_AUTH_EMULATOR_HOST&&process.env.GCLOUD_PROJECT?.startsWith('demo-'));
  process.env.FIREBASE_PROJECT_ID='demo-purvaphalguni';const old=process.env.STUDIO_BACKEND_ENABLED;process.env.STUDIO_BACKEND_ENABLED='true';
  const {auth,db}=getFirebaseAdminServices();
  const roles={'user-affiliate-1':'affiliate','user-client-1':'client','kappa-other-client':'client','kappa-admin':'admin'};
  const tokens:Record<string,string>={};
  const profile=db.doc('users/user-client-1');
  const priorProfiles=new Map(await Promise.all(Object.keys(roles).map(async uid=>[uid,(await db.doc('users/'+uid).get()).data()] as const)));
  const priorMembership=(await db.doc('admins/kappa-admin').get()).data();
  const priorBooking=(await db.doc('bookings/kappa-owned').get()).data();
  for(const [uid,role] of Object.entries(roles)){
    try{await auth.deleteUser(uid);}catch{}
    await auth.createUser({uid,email:uid+'@example.test'});
    await db.doc('users/'+uid).set({id:uid,role,activeStatus:'active',assignedAffiliateId:'user-affiliate-1',consentGiven:true,consentWithdrawn:false,
      birthDate:'2000-01-01',birthTime:'12:00',birthCity:'Synthetic City',latitude:0,longitude:0,timezone:'UTC',permissions:{canAccessJHoraEngine:true}});
    const token=await auth.createCustomToken(uid);
    const response: Response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,returnSecureToken:true}),signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,200);tokens[uid]=(await response.json()).idToken;
  }
  await db.doc('admins/kappa-admin').set({enabled:true});
  await db.doc('bookings/kappa-owned').set({id:'kappa-owned',clientId:'user-client-1',affiliateId:'user-affiliate-1',status:'pending_verification',paymentStatus:'pending'});
  const server=createApp().listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${(server.address() as any).port}/api`;
  const call=async(path:string,uid?:string,method='POST',body:unknown={clientId:'user-client-1'})=>{
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(uid?{Authorization:`Bearer ${tokens[uid]}`}:{})},...(!['GET','HEAD','OPTIONS'].includes(method)?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});
    const text=await response.text();return {status:response.status,data:text?JSON.parse(text):undefined};
  };
  try {
    await t.test('reserved document IDs remain authoritative controlled errors',async()=>{
      const http=await import('node:http');
      for(const id of ['%2e','%2e%2e','__name__','__reserved__'])for(const route of [`/clients/${id}/notes`,`/bookings/${id}`]) {
        const result=await new Promise<{status:number,data:any}>((resolve,reject)=>{
          const request=http.get(new URL(base).origin,{path:'/api'+route,headers:{Authorization:`Bearer ${tokens['user-affiliate-1']}`}},response=>{
            let body='';response.on('data',chunk=>body+=chunk);response.on('end',()=>resolve({status:response.statusCode!,data:JSON.parse(body)}));
          });request.on('error',reject);
        });
        assert.equal(result.status,400,route);assert.equal(result.data.error.code,'VALIDATION_ERROR');
      }
    });
    await t.test('all original and encoded chart variants deny persisted reassignment',async()=>{
      await profile.update({assignedAffiliateId:'someone-else'});
      const results=[];for(const path of chartPaths){const status=(await call(path,'user-affiliate-1')).status;results.push({path,status});assert.equal(status,403,path);}
      t.diagnostic(JSON.stringify({case:'reassignment',results}));
    });
    await t.test('all chart variants independently deny withdrawn consent',async()=>{
      await profile.update({assignedAffiliateId:'user-affiliate-1',consentGiven:false,consentWithdrawn:true});
      const results=[];for(const path of chartPaths){const status=(await call(path,'user-affiliate-1')).status;results.push({path,status});assert.equal(status,403,path);}
      t.diagnostic(JSON.stringify({case:'withdrawnConsent',results}));
    });
    await t.test('unauthenticated and cross-client requests cannot generate charts',async()=>{
      for(const path of chartPaths){assert.equal((await call(path)).status,401,path);assert.equal((await call(path,'kappa-other-client')).status,403,path);}
    });
    await t.test('authorized practitioner, client and administrator calculations use persisted fields',async()=>{
      await profile.update({assignedAffiliateId:'user-affiliate-1',consentGiven:true,consentWithdrawn:false});
      for(const uid of ['user-affiliate-1','user-client-1','kappa-admin'])for(const path of chartPaths){
        const result=await call(path,uid);assert.equal(result.status,200,path);assert.equal(result.data.success,true);assert.equal(result.data.data.success,true);
        assert.equal(result.data.data.clientRef.id,'user-client-1');assert.equal(result.data.data.clientRef.birthCity,'Synthetic City');
      }
    });
    await t.test('affiliate engine access requires an explicit current boolean permission',async()=>{
      const practitioner=db.doc('users/user-affiliate-1');
      try {
        for(const permissions of [FieldValue.delete(),null,{},[],{canAccessJHoraEngine:false},{canAccessJHoraEngine:'true'},{canAccessJHoraEngine:1}]) {
          await practitioner.update({permissions,practitionerRole:'associate_astrologer'});
          for(const path of chartPaths) assert.equal((await call(path,'user-affiliate-1')).status,403,path);
        }
        assert.equal((await call(chartPaths[0],'user-client-1')).status,200);
        assert.equal((await call(chartPaths[0],'kappa-admin')).status,200);
        await practitioner.update({permissions:{canAccessJHoraEngine:true}});
        assert.equal((await call(chartPaths[0],'user-affiliate-1')).status,200);
        await practitioner.update({permissions:{canAccessJHoraEngine:false}});
        assert.equal((await call(chartPaths[0],'user-affiliate-1')).status,403);
      } finally {await practitioner.update({permissions:{canAccessJHoraEngine:true}});}
    });
    await t.test('consent audit version is published authority; withdrawal preserves history',async()=>{
      const path='/clients/user-client-1/consent';
      const before=(await profile.get()).data();
      for(const version of ['forged','v0.1','',null,false,1,{},'x'.repeat(81)]) {
        const response=await call(path,'user-client-1','POST',{version});assert.equal(response.status,400);assert.equal(response.data.error.message,'Invalid consent version.');
        assert.deepEqual((await profile.get()).data(),before);
      }
      for(const variant of variants(path))assert.equal((await call(variant,'user-client-1','POST',{version:PUBLISHED_CONSENT_VERSION,consentVersion:'forged',consentUpdatedAt:'forged'})).status,200);
      assert.equal((await profile.get()).get('consentVersion'),PUBLISHED_CONSENT_VERSION);
      assert.ok((await profile.get()).get('consentUpdatedAt').toMillis());
      assert.equal((await call(path,'kappa-other-client','POST',{})).status,403);
      assert.equal((await call(path,'kappa-admin','POST',{version:'forged'})).status,400);
      assert.equal((await call(path,'kappa-admin','POST',{})).status,200);
      for(const version of [undefined,null,false,0,'','older-version'])assert.equal((await call(path+'/withdraw','user-client-1','POST',{version,consentVersion:'forged'})).status,200);
      const withdrawn=await profile.get();assert.equal(withdrawn.get('consentVersion'),PUBLISHED_CONSENT_VERSION);assert.equal(withdrawn.get('consentGiven'),false);assert.equal(withdrawn.get('consentWithdrawn'),true);
      assert.ok(withdrawn.get('lastConsentWithdrawalAt').isEqual(withdrawn.get('consentUpdatedAt')));
      assert.equal((await call(path+'/withdraw','user-client-1','POST',{version:'x'.repeat(81)})).status,400);
      assert.equal((await call(path,'user-client-1','POST',{})).status,200);
      assert.equal((await profile.get()).get('consentVersion'),PUBLISHED_CONSENT_VERSION);
    });
    await t.test('other protected routes preserve denial across case, slash and encoded IDs',async()=>{
      await profile.update({assignedAffiliateId:'someone-else',consentGiven:false,consentWithdrawn:true});
      for(const path of ['/clients/user-client-1','/clients/user-client-1/notes','/clients/user-client-1/consent','/bookings/kappa-owned','/clients/user-client-1/summaries'])for(const variant of variants(path)){
        assert.equal((await call(variant,'user-affiliate-1','GET')).status,403,variant);
      }
      for(const path of ['/client/profile','/client/bookings','/client/summaries','/affiliate/clients','/affiliate/bookings'])for(const variant of variants(path))assert.equal((await call(variant,undefined,'GET')).status,401,variant);
      for(const variant of variants('/bookings/kappa-owned'))assert.equal((await call(variant,'kappa-other-client','GET')).status,403,variant);
    });
    await t.test('alternate methods, malformed encodings and unmatched paths cannot reach memory data',async()=>{
      for(const method of ['GET','HEAD','PUT','PATCH','DELETE'])for(const path of chartPaths)assert.equal((await call(path,'user-affiliate-1',method)).status,405,method+' '+path);
      for(const [path,method] of [['/affiliate/clients/','POST'],['/client/profile/','DELETE'],['/clients/user-client-1/consent/withdraw/','PATCH'],['/bookings/kappa-owned/','POST'],['/clients/user-client-1/notes/','PUT']])assert.equal((await call(path,'user-affiliate-1',method)).status,405,path);
      const invalid=await call('/charts/%','user-affiliate-1');assert.equal(invalid.status,400);assert.equal(invalid.data.error.code,'VALIDATION_ERROR');
      for(const path of ['/charts/generate/extra','/charts/generate-evil','/clients/user-client-1/notes/withdraw'])assert.ok([403,404].includes((await call(path,'user-affiliate-1')).status),path);
      // A second encoding remains an opaque ID, never a second decode into a notes route.
      assert.equal((await call('/clients/user-client-1%252fnotes','user-affiliate-1','GET')).status,404);
      assert.equal((await call('/charts/generate/',undefined,'OPTIONS')).status,204);
      for(const path of ['/auth/login/','/ADMIN/users/'])assert.equal((await call(path,undefined,path.includes('login')?'POST':'GET')).status,410,path);
      const checkout=await call('/bookings/','user-client-1','POST',{});
      assert.equal(checkout.status,503);assert.equal(checkout.data.error.code,'SECURE_CHECKOUT_NOT_CONFIGURED');
    });
    await t.test('V001: practitioner booking, note and summary reads honor target status', async () => {
      await profile.update({assignedAffiliateId:'user-affiliate-1',consentGiven:true,consentWithdrawn:false});
      for (const activeStatus of ['active','pending','suspended','deactivated','active']) {
        await profile.update({activeStatus});
        for (const path of ['/bookings/kappa-owned','/clients/user-client-1/notes','/clients/user-client-1/summaries']) {
          assert.equal((await call(path,'user-affiliate-1','GET')).status,activeStatus==='active'?200:403,activeStatus+' '+path);
          assert.equal((await call(path,'kappa-admin','GET')).status,200,activeStatus+' admin '+path);
        }
      }
    });
    await t.test('V002: client/admin booking history uses bounded resumable pages', async () => {
      const refs = Array.from({length:105}, (_,i) => db.doc('bookings/v002-page-' + String(i).padStart(3,'0')));
      const batch = db.batch();
      for (const ref of refs) batch.set(ref,{id:ref.id,clientId:'user-client-1',affiliateId:'user-affiliate-1',status:'pending_verification',paymentStatus:'pending'});
      await batch.commit();
      try {
        for (const role of ['user-client-1','kappa-admin']) {
          let cursor: string | null = null;
          const seen: string[] = [];
          let pages = 0;
          do {
            const result = await call('/bookings' + (cursor ? '?cursor='+encodeURIComponent(cursor) : ''),role,'GET');
            assert.equal(result.status,200);
            assert.ok(result.data.data.length<=100);
            seen.push(...result.data.data.map((b:any)=>b.id).filter((id:string)=>id.startsWith('v002-page-')));
            cursor=result.data.nextCursor;
            assert.ok(++pages<=10,'cursor must make progress');
          } while(cursor);
          assert.equal(seen.length,105);
          assert.equal(new Set(seen).size,105);
        }
        assert.equal((await call('/bookings?cursor=bad%2Fpath','user-client-1','GET')).status,400);
      } finally {
        const cleanup=db.batch();for(const ref of refs)cleanup.delete(ref);await cleanup.commit();
      }
    });
    await t.test('HEAD reads retain ownership checks and current account restrictions',async()=>{
      for(const variant of variants('/bookings/kappa-owned')){
        assert.equal((await call(variant,'user-client-1','HEAD')).status,200,variant);
        assert.equal((await call(variant,'kappa-other-client','HEAD')).status,403,variant);
      }
      await db.doc('users/user-affiliate-1').update({activeStatus:'suspended'});
      for(const path of chartPaths)assert.equal((await call(path,'user-affiliate-1')).status,403,path);
    });
  } finally {
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(old===undefined)delete process.env.STUDIO_BACKEND_ENABLED;else process.env.STUDIO_BACKEND_ENABLED=old;
    for(const uid of Object.keys(roles))await auth.deleteUser(uid);
    const restore=db.batch();
    for(const [uid,data] of priorProfiles){const ref=db.doc('users/'+uid);if(data)restore.set(ref,data);else restore.delete(ref);}
    for(const [path,data] of [['admins/kappa-admin',priorMembership],['bookings/kappa-owned',priorBooking]] as const){const ref=db.doc(path);if(data)restore.set(ref,data);else restore.delete(ref);}
    await restore.commit();
  }
});
