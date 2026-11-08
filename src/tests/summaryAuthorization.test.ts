import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app';
import { getFirebaseAdminServices } from '../server/firebaseAdmin';

test('live summary API enforces review, approval, live permission changes and ownership', {timeout:40000}, async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.GCLOUD_PROJECT?.startsWith('demo-'));
  process.env.FIREBASE_PROJECT_ID='demo-purvaphalguni';
  const previous=process.env.STUDIO_BACKEND_ENABLED;process.env.STUDIO_BACKEND_ENABLED='true';
  const {auth,db}=getFirebaseAdminServices();
  const roles={ 'gamma-api-client':'client','gamma-api-author':'affiliate','gamma-api-admin':'admin','gamma-api-other':'client' };
  const tokens:Record<string,string>={};
  for (const [uid,role] of Object.entries(roles)) {
    try {await auth.deleteUser(uid);} catch {}
    await auth.createUser({uid,email:`${uid}@example.test`,password:'SyntheticGamma2026!'});
    await db.doc('users/'+uid).set({id:uid,name:uid,email:`${uid}@example.test`,role,activeStatus:'active',assignedAffiliateId:'gamma-api-author',consentGiven:true,permissions:{requireAdminSummaryReview:true}});
    const response: Response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:`${uid}@example.test`,password:'SyntheticGamma2026!',returnSecureToken:true})});
    assert.equal(response.status,200);tokens[role==='client'?(uid.endsWith('other')?'other':'client'):role]=(await response.json()).idToken;
  }
  await db.doc('admins/gamma-api-admin').set({enabled:true});
  await db.doc('bookings/gamma-api-booking').set({clientId:'gamma-api-client',affiliateId:'gamma-api-author'});
  const server=createApp().listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const port=(server.address() as any).port;
  const call=async(role:string,body?:unknown)=>{
    const response: Response=await fetch(`http://127.0.0.1:${port}/api/clients/gamma-api-client/summaries`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${tokens[role]}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,data:await response.json()};
  };
  const draft={id:'gamma-api-summary',bookingId:'gamma-api-booking',title:'Draft',isSharedWithClient:false};
  try {
    assert.equal((await call('affiliate',{...draft,isSharedWithClient:true})).status,403);
    assert.equal((await call('affiliate',{...draft,approvedBy:'gamma-api-admin'})).status,403);
    for (const id of ['a%2Fb','a%2Fb%2Fc','bad%20id']) {
      const response=await fetch(`http://127.0.0.1:${port}/api/clients/${id}/summaries`,{headers:{Authorization:`Bearer ${tokens.affiliate}`}});
      assert.equal(response.status,400);
    }
    for (const activeStatus of ['suspended','deactivated']) {
      await db.doc('users/gamma-api-client').update({activeStatus});
      assert.equal((await call('affiliate')).status,403);
      assert.equal((await call('admin')).status,200);
    }
    await db.doc('users/gamma-api-client').update({activeStatus:'active'});
    assert.equal((await call('affiliate',draft)).status,201);
    assert.equal((await call('affiliate')).status,200);
    assert.equal((await call('client')).data.data.length,0);
    assert.equal((await call('other')).status,403);
    assert.equal((await call('admin',{...draft,isSharedWithClient:true})).status,201);
    assert.equal((await call('client')).data.data.length,1);
    assert.equal((await call('affiliate',{...draft,title:'Edited'})).status,201);
    assert.equal((await call('client')).data.data.length,0);
    await db.doc('users/gamma-api-author').update({permissions:{requireAdminSummaryReview:false}});
    assert.equal((await call('affiliate',{...draft,isSharedWithClient:true})).status,201);
    assert.equal((await call('client')).data.data.length,1);
    await db.doc('users/gamma-api-author').update({permissions:{}});
    assert.equal((await call('client')).data.data.length,0);
    await db.doc('users/gamma-api-client').update({consentWithdrawn:true});
    assert.equal((await call('affiliate',draft)).status,403);
    await db.doc('users/gamma-api-client').update({consentWithdrawn:false,assignedAffiliateId:'other'});
    assert.equal((await call('affiliate',draft)).status,403);
  } finally {
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(previous===undefined)delete process.env.STUDIO_BACKEND_ENABLED;else process.env.STUDIO_BACKEND_ENABLED=previous;
    for(const uid of Object.keys(roles)){await auth.deleteUser(uid);await db.doc('users/'+uid).delete();}
    await db.doc('admins/gamma-api-admin').delete();
  }
});
