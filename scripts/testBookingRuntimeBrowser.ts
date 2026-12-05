import { servicePriceAcknowledgement } from '../src/shared/publicServiceCatalog';
/** Regress the actual running full-stack development URL, never a fixture API. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { configureStudioEmulators } from './studioEmulatorGuard';
import { getFirebaseAdminServices } from '../src/server/firebaseAdmin';
import { PUBLISHED_CONSENT_VERSION } from '../src/shared/consentPolicy';
configureStudioEmulators();
process.env.METADATA_SERVER_DETECTION="none";
const origin=process.env.BOOKING_RUNTIME_ORIGIN || 'http://127.0.0.1:3000';
assert.match(origin,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const stale=process.argv.includes('--expect-stale');
const source=await (await fetch(origin+'/Project-PurvaPhalguni/src/services/firebase.ts')).text();
const env=JSON.parse(/^import\.meta\.env = (\{.*?\});/.exec(source)![1]);
assert.equal(env.VITE_STUDIO_LOCAL_EMULATORS,'true','Refuse browser authentication outside the local emulator build');
assert.equal(JSON.parse(env.VITE_STUDIO_FIREBASE_CONFIG).projectId,'demo-purvaphalguni');
assert.ok(!env.VITE_API_BASE_URL || new URL(env.VITE_API_BASE_URL).origin===origin,'Refuse a remote API target');
const sdkPath=/from "([^"]*firebase_auth[^\"]*)"/.exec(source)?.[1];
assert.ok(sdkPath);
const {auth,db}=getFirebaseAdminServices();
const uid='runtime-reference-'+randomUUID();
await auth.createUser({uid,email:uid+'@example.test',emailVerified:true});
await db.doc('users/'+uid).set({id:uid,role:'client',name:'Runtime QA',email:uid+'@example.test',activeStatus:'active',consentGiven:true,consentWithdrawn:false});
const customToken=await auth.createCustomToken(uid);
const signed=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:customToken,returnSecureToken:true})});
const identity=await signed.json();
assert.ok(identity.idToken);
const api=async(path:string,method='GET',body?:unknown)=>{
 const response=await fetch(origin+'/api/bookings'+path,{method,headers:{Authorization:'Bearer '+identity.idToken,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await response.json();
 console.log(JSON.stringify({method,path:'/api/bookings'+path,status:response.status,hasPublicReference:typeof data.publicReference==='string',...(Array.isArray(data)?{records:data.length,recordsHaveReference:data.every(b=>typeof b.publicReference==='string')}:{})}));
 return {response,data};
};
const catalog=(await db.doc('publicCatalog/vision').get()).get('services');
const body={workflow:'unpaid_request',priceAcknowledgement:servicePriceAcknowledgement(catalog.find((s:any)=>s.id==='service-a')),idempotencyKey:randomUUID(),serviceId:'service-a',clientName:'Runtime QA',clientPhone:'',whatsappConsent:false,date:'2099-10-12',time:'14:00',timezone:'Asia/Kolkata',consentVersion:PUBLISHED_CONSENT_VERSION,consentAccepted:true,nonMedicalConfirmed:true,clientIntention:'Synthetic local runtime regression',birthDetails:{date:'2000-01-01',time:'12:00',city:'Delhi, India',latitude:28,longitude:77}};
const created=await api('','POST',body);
assert.equal(created.response.status,201);
const id=created.data.id;
const list=await api('/payment-requests');assert.equal(list.response.status,200);
const payment=await api('/'+id+'/payment');assert.equal(payment.response.status,200);
const record=await db.doc('bookings/'+id).get();
console.log(JSON.stringify({persistedBookingHasReference:typeof record.get('publicReference')==='string',persistedReferenceBound:typeof record.get('publicReference')==='string' && (await db.doc('bookingPublicReferences/'+record.get('publicReference')).get()).get('bookingId')===id}));
const {chromium}=createRequire(import.meta.url)('../tools/browser/node_modules/playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-gpu','--disable-webgl']});
try {
 const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 await page.route('**/*',(route:any)=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 page.setDefaultTimeout(60000);
 const responses:Promise<void>[]=[];
 page.on('response',(response:any)=>{
  const path=new URL(response.url()).pathname;
  if(/^\/api\/bookings(?:$|\/(?:payment-requests|draft)$|\/[^/]+\/payment$)/.test(path))responses.push((async()=>{
   const data=await response.json().catch(()=>null);
   console.log(JSON.stringify({browserMethod:response.request().method(),path,status:response.status(),...(Array.isArray(data)?{records:data.length,recordsHaveReference:data.every(b=>typeof b.publicReference==='string')}:{hasPublicReference:typeof data?.publicReference==='string',...(data?.error?{error:data.error}:{})})}));
  })());
 });
 await page.goto(origin+'/Project-PurvaPhalguni/?booking='+encodeURIComponent(id));
 await page.getByRole('button',{name:'No ×',exact:true}).click();
 await page.evaluate(async({customToken,sdkPath}:any)=>{
  const modulePath='/Project-PurvaPhalguni/src/services/firebase.ts';
  const {auth}=await import(modulePath);
  const {signInWithCustomToken}=await import(sdkPath);
  await signInWithCustomToken(auth,customToken);
 },{customToken,sdkPath});
 if (!stale) await page.locator('.payment-status').waitFor();
 mkdirSync('/tmp/purva-runtime-reference',{recursive:true});
 if(stale){
  await page.getByText(/^(Temporarily unavailable|Reference not yet recovered)$/).waitFor();
  assert.equal(created.data.publicReference,undefined);
  assert.equal(payment.data.publicReference,undefined);
  await page.screenshot({path:'/tmp/purva-runtime-reference/before.png',fullPage:true});
  console.log('REPRODUCED: authenticated live page shows Temporarily unavailable while both booking APIs return 2xx without publicReference.');
 }else{
  assert.match(created.data.publicReference,/^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/);
  const reference=created.data.publicReference;
  await page.locator('.payment-reference strong').filter({hasText:reference}).waitFor();
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  await page.getByRole('button',{name:'Copy booking reference',exact:true}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),reference);
  console.log('PASS actual clipboard contains the public reference, never the internal booking ID');
  console.log('CHECK live browser refresh');
  await page.reload();
  await page.locator('.payment-reference strong').filter({hasText:reference}).waitFor();
  await page.locator('.payment-status').waitFor();
  console.log('CHECK forced payment API failure');
  await page.route('**/api/bookings/*/payment',(route:any)=>route.abort());
  await page.getByRole('button',{name:'Refresh payment status',exact:true}).click();
  await page.getByRole('alert').waitFor();
  await page.locator('.payment-reference strong').filter({hasText:reference}).waitFor();
  assert.equal(await page.getByText('Temporarily unavailable',{exact:true}).count(),0);
  await page.screenshot({path:'/tmp/purva-runtime-reference/after-api-failure.png',fullPage:true});
  await page.unroute('**/api/bookings/*/payment');
  await page.route('**/api/bookings/*/payment',async(route:any)=>{
   const response=await route.fetch();const data=await response.json();delete data.publicReference;
   await route.fulfill({response,json:data});
  });
  await page.getByRole('button',{name:'Refresh payment status',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'could not be recovered'}).waitFor();
  await page.locator('.payment-reference strong').filter({hasText:reference}).waitFor();
  assert.equal(await page.locator('.payment-instructions').count(),0);
  console.log('PASS 200 response with missing publicReference: explicit recovery error, cached reference retained, no payment instructions.');
  assert.equal((await db.collection('bookings').where('clientId','==',uid).get()).size,1);
  assert.equal((await api('','POST',body)).data.id,id);
  console.log('PASS live URL: stable public reference after refresh and forced payment API failure; same-key replay creates no duplicate.');

  await page.unroute('**/api/bookings/*/payment');
  const modernBody={...body,consultationMode:'in_person',communicationChannel:'',serviceId:'service-c',priceAcknowledgement:servicePriceAcknowledgement(catalog.find((s:any)=>s.id==='service-c')),date:'2099-10-13',idempotencyKey:randomUUID()};
  const modern=await page.evaluate(async({uid,body}:any)=>{
   const draftPath='/Project-PurvaPhalguni/src/services/studio/bookingDrafts.ts';
   const requestPath='/Project-PurvaPhalguni/src/services/studio/bookingRequests.ts';
   const {newBookingReference,saveBookingDraft,loadBookingDraft}=await import(draftPath);
   const {submitConsultationRequest}=await import(requestPath);
   const reference=newBookingReference();
   const fields={consultationMode:'in_person',communicationChannel:'',serviceId:body.serviceId,name:body.clientName,phone:'',date:body.date,time:body.time,
    birthDate:body.birthDetails.date,birthTime:body.birthDetails.time,birthplace:body.birthDetails.city,
    birthLocation:{name:'Delhi',district:'Delhi',state:'Delhi',postalCode:'110001',accuracy:'city',latitude:28,longitude:77},
    intention:body.clientIntention,whatsappConsent:false,consent:true,nonMedical:true,step:4};
   const saved=await saveBookingDraft(reference,fields,0,uid);
   const restored=await loadBookingDraft();
   if(restored.publicReference!==reference || restored.revision!==saved.revision)throw Error('Draft recovery mismatch');
   const payload={...body,publicReference:reference,draftRevision:saved.revision};
   const receipt=await submitConsultationRequest(payload);
   return {reference,revision:saved.revision,receipt,payload};
  },{uid,body:modernBody});
  assert.match(modern.reference,/^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/);
  assert.equal(modern.receipt.publicReference,modern.reference);
  const saved=await db.doc('bookings/'+modern.receipt.id).get();
  assert.equal(saved.get('publicReference'),modern.reference);
  assert.equal((await db.doc('bookingPublicReferences/'+modern.reference).get()).get('bookingId'),modern.receipt.id);
  assert.equal((await db.doc('bookingDrafts/'+uid).get()).exists,false);
  await page.route('**/api/bookings/*/payment',(route:any)=>route.abort());
  await page.goto(origin+'/Project-PurvaPhalguni/?booking='+modern.receipt.id);
  await page.locator('.payment-reference strong').filter({hasText:modern.reference}).waitFor();
  await page.reload();
  await page.locator('.payment-reference strong').filter({hasText:modern.reference}).waitFor();
  assert.equal((await api('','POST',modern.payload)).data.id,modern.receipt.id);
  assert.equal((await db.collection('bookings').where('clientId','==',uid).get()).size,2);
  await page.screenshot({path:'/tmp/purva-runtime-reference/browser-created-after-refresh.png',fullPage:true});
  console.log('PASS served browser client: generated draft reference, secure reservation, restoration, same-reference conversion, response parsing and BookingWizard/BookingPaymentFlow recovery after refresh with payment API failure.');

 }
 await Promise.all(responses);
 } catch(error) {
 console.error('Runtime browser regression failed:',error instanceof Error?error.message:'Unknown error');
 for(const context of browser.contexts())for(const page of context.pages())console.error('QA page alerts:',await page.getByRole('alert').allTextContents().catch(()=>[]));
 for(const context of browser.contexts())for(const page of context.pages())
  await page.screenshot({path:'/tmp/purva-runtime-reference/failure.png',fullPage:true}).catch(()=>{});
 throw error;
} finally {await browser.close();}
