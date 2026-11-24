import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {subscribePublicServiceCatalog,getPublicCatalogState} from '../services/publicServiceCatalogClient';
import {db as publicDb} from '../services/firebase';
import {PracticeStore} from '../services/store';
import {ServicePrice} from '../components/public/ServicePrice';
import {ServicesSection} from '../components/public/ServicesSection';
import {ServicesPage} from '../components/public/ServicesPage';
import {BookingWizard} from '../components/public/BookingWizard';
import {DEMO_SETTINGS} from '../services/demoData';
import {servicePriceAcknowledgement} from '../shared/publicServiceCatalog';
import {validateBookingQuote,CatalogChangedError} from '../server/bookingQuote';
import {normalizeRequest} from '../domain/bookingValidation';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails,type RulesTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,collection,setDoc,updateDoc,deleteDoc,terminate} from 'firebase/firestore';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore,type Firestore,type Transaction} from 'firebase-admin/firestore';
import {DEMO_SERVICES} from '../services/demoData';
import {normalizeCatalogServices} from '../shared/publicServiceCatalog';
import {writeAdminResource,readAdminResource} from '../server/adminResources';
import {customerPayment} from '../server/payments/manual/customerPayments';
let env:RulesTestEnvironment,db:Firestore;const projectId='demo-purvaphalguni';
const app=initializeApp({projectId},'d004-focused-publication');
const rows=()=>normalizeCatalogServices(structuredClone(DEMO_SERVICES));
const publication=()=>({schemaVersion:1,revision:1,publishedAt:'2026-11-19T00:00:00Z',services:rows()});
before(async()=>{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^(127\.0\.0\.1|localhost):\d+$/);
 const [host,port]=process.env.FIRESTORE_EMULATOR_HOST!.split(':');
 env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules:readFileSync('firestore.rules','utf8')}});db=getFirestore(app);
});
after(async()=>{await terminate(publicDb);await db?.terminate();await deleteApp(app);await env?.cleanup();});
async function seed(){
 await db.doc('admins/catalog-admin').set({enabled:true});await db.doc('users/catalog-admin').set({id:'catalog-admin',role:'admin',activeStatus:'active'});
 await db.doc('administration/services').set({value:rows(),updatedBy:'PRIVATE_CANARY'});await db.doc('publicCatalog/vision').set(publication());
}
async function save(value:any,version?:string,database=db){return writeAdminResource(database,'catalog-admin','services',{value,version:version??(await readAdminResource(db,'services')).version});}
test('missing administration services use only a valid published catalog and otherwise fail closed', async () => {
 await seed();
 try {
  await db.doc('administration/services').delete();
  assert.deepEqual((await readAdminResource(db,'services')).value, rows());
  await db.doc('publicCatalog/vision').delete();
  await assert.rejects(readAdminResource(db,'services'), error => (error as any).status === 503);
 } finally { await seed(); }
});
test('original rules reproduce a malformed-envelope 403 while valid public publication needs no authentication',async()=>{
 const [host,port]=process.env.FIRESTORE_EMULATOR_HOST!.split(':');
 const old=await initializeTestEnvironment({projectId:'demo-d004-original',firestore:{host,port:Number(port),rules:`rules_version = '2'; service cloud.firestore { match /databases/{database}/documents {
    // Exact former publicAdministration envelope predicate; fixture is independent of Git HEAD.
    function validPublicEnvelope(data) { return data.keys().hasOnly(['schemaVersion','value']) && data.keys().hasAll(['schemaVersion','value']) && data.schemaVersion == 1; }
    match /publicAdministration/services { allow get: if resource == null || validPublicEnvelope(resource.data); allow write: if false; }
  } }`}});
 try{
  await old.withSecurityRulesDisabled(async context=>setDoc(doc(context.firestore(),'publicAdministration/services'),{services:rows()}));
  await assertFails(getDoc(doc(old.unauthenticatedContext().firestore(),'publicAdministration/services')));
  await old.withSecurityRulesDisabled(async context=>setDoc(doc(context.firestore(),'publicAdministration/services'),{schemaVersion:1,value:rows()}));
  await assertSucceeds(getDoc(doc(old.unauthenticatedContext().firestore(),'publicAdministration/services')));
 }finally{await old.cleanup();}
});
test('single public catalog permits narrow anonymous/customer/admin reads and denies all direct writes/listing',async()=>{
 await seed();
 for(const context of [env.unauthenticatedContext(),env.authenticatedContext('customer'),env.authenticatedContext('outsider'),env.authenticatedContext('catalog-admin')]){
  const store=context.firestore(),ref=doc(store,'publicCatalog/vision');await assertSucceeds(getDoc(ref));
  await assertFails(setDoc(ref,publication()));await assertFails(updateDoc(ref,{revision:2}));await assertFails(deleteDoc(ref));
  await assertFails(setDoc(doc(store,'publicCatalog/services'),publication()));
 }
 const anon=env.unauthenticatedContext().firestore();await assertFails(getDocs(collection(anon,'publicCatalog')));
 await assertFails(getDoc(doc(anon,'administration/services')));await assertFails(getDoc(doc(anon,'publicAdministration/services')));
 const legacy=rows().map(s=>({id:s.id,price:s.price,currency:s.currency,isActive:s.isActive,visionPricing:s.visionPricing}));
 await db.doc('publicCatalog/vision').set({services:legacy});await assertSucceeds(getDoc(doc(anon,'publicCatalog/vision')));
 const rowPrivate=publication();(rowPrivate.services[0] as any).privateAdminMemo='PRIVATE_CANARY';
 await db.doc('publicCatalog/vision').set(rowPrivate);await assertFails(getDoc(doc(anon,'publicCatalog/vision')));
 const pricingPrivate=publication();(pricingPrivate.services[0].visionPricing as any).paymentSecret='PRIVATE_CANARY';
 await db.doc('publicCatalog/vision').set(pricingPrivate);await assertFails(getDoc(doc(anon,'publicCatalog/vision')));
 await db.doc('publicCatalog/vision').set({...publication(),internalSecret:'PRIVATE_CANARY'});await assertFails(getDoc(doc(anon,'publicCatalog/vision')));
});
test('existing trusted Studio save atomically publishes all six services; no-op save produces no public write',async()=>{
 await seed();const input=structuredClone(DEMO_SERVICES);input[0].visionPricing!.activeTier='discounted';input[0].price=input[0].visionPricing!.discounted;
 input[1].visionPricing!.activeTier='festive';input[1].visionPricing!.festive=17;input[1].price=17;
 const result=await save(input);const pub=await db.doc('publicCatalog/vision').get(),authority=await db.doc('administration/services').get();
 assert.equal(pub.get('revision'),2);assert.deepEqual(pub.get('services'),normalizeCatalogServices(result.value));assert.deepEqual(authority.get('value'),result.value);
 assert.deepEqual(result.value[2],DEMO_SERVICES[2],'Untouched private service configuration must be preserved exactly');
 assert.equal(pub.get('services').length,6);assert.doesNotMatch(JSON.stringify(pub.data()),/PRIVATE_CANARY|updatedBy|password|bank/);
 assert.equal((await db.doc('publicAdministration/services').get()).exists,false);
 const updateTime=pub.updateTime!.toMillis();await save(result.value,result.version);assert.equal((await db.doc('publicCatalog/vision').get()).updateTime!.toMillis(),updateTime);
});
test('concurrent saves reject stale versions and fresh retry preserves the other service edit',async()=>{
 await seed();const state=await readAdminResource(db,'services');const a=structuredClone(state.value),b=structuredClone(state.value);
 a[0].visionPricing.original+=10;b[1].visionPricing.original+=20;
 const outcomes=await Promise.allSettled([save(a,state.version),save(b,state.version)]);assert.equal(outcomes.filter(v=>v.status==='fulfilled').length,1);
 const failed=outcomes.find(v=>v.status==='rejected') as PromiseRejectedResult;assert.equal(failed.reason.status,409);
 const latest=await readAdminResource(db,'services');const merged=structuredClone(latest.value);
 if(outcomes[0].status==='rejected')merged[0].visionPricing.original=a[0].visionPricing.original;else merged[1].visionPricing.original=b[1].visionPricing.original;
 await save(merged,latest.version);const pub=(await db.doc('publicCatalog/vision').get()).get('services');assert.equal(pub[0].visionPricing.original,a[0].visionPricing.original);assert.equal(pub[1].visionPricing.original,b[1].visionPricing.original);
});
test('invalid complete configuration and unauthorized administrators cannot publish',async()=>{
 await seed();const before=(await db.doc('publicCatalog/vision').get()).data();
 const invalid=rows();invalid[0].price=399;await assert.rejects(save(invalid),error=>(error as any).status===400);
 const missing=rows().slice(0,5);await assert.rejects(save(missing),error=>(error as any).status===400);
 const state=await readAdminResource(db,'services');await assert.rejects(writeAdminResource(db,'outsider','services',state),error=>(error as any).status===403);
 await db.doc('admins/catalog-admin').update({enabled:false});await assert.rejects(save(rows()),error=>(error as any).status===403);
 assert.deepEqual((await db.doc('publicCatalog/vision').get()).data(),before);
});
test('failure after queuing public/private writes rolls back both and cannot report a successful save',async()=>{
 await seed();const before=(await db.doc('publicCatalog/vision').get()).data(),authority=(await db.doc('administration/services').get()).data();
 const changed=rows();changed[1].visionPricing!.original+=1;
 const failingDb={doc:db.doc.bind(db),collection:db.collection.bind(db),runTransaction:(fn:(tx:Transaction)=>Promise<any>)=>db.runTransaction(tx=>fn(new Proxy(tx,{get(target,key){if(key==='create')return()=>{throw new Error('Injected failure after queued publication');};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}})))} as unknown as Firestore;
 await assert.rejects(save(changed,undefined,failingDb),/Injected failure/);
 assert.deepEqual((await db.doc('publicCatalog/vision').get()).data(),before);assert.deepEqual((await db.doc('administration/services').get()).data(),authority);
});
test('issued quote keeps its amount across live catalog changes; free/expired financial behavior is preserved',async()=>{
 await seed();await db.doc('users/quote-customer').set({id:'quote-customer',role:'client',activeStatus:'active',consentGiven:true});
 const common={clientId:'quote-customer',serviceName:'Astrology',status:'pending_verification',paymentStatus:'pending',currency:'INR',createdAt:new Date().toISOString(),requestDigest:'server-quote',version:1,pricingSnapshot:{source:'publicCatalog/vision',amount:9,currency:'INR'},amount:9};
 await db.doc('bookings/d004-quote').set(common);
 const input=rows();input[1].price=700;input[1].visionPricing!.discounted=700;await save(input);
 const view=await customerPayment(db,'quote-customer','d004-quote');assert.equal(view.amountPaise,900);
 await db.doc('bookings/d004-quote').update({paymentExpiresAt:new Date(Date.now()-1000).toISOString()});
 const expired=await customerPayment(db,'quote-customer','d004-quote');assert.equal(expired.status,'expired');assert.equal(expired.upiUri,null);assert.equal(expired.amountPaise,900);
 await db.doc('bookings/d004-free').set({...common,amount:0,pricingSnapshot:{...common.pricingSnapshot,amount:0}});
 const free=await customerPayment(db,'quote-customer','d004-free',true);assert.equal(free.status,'not_required');assert.equal(free.receiptReady,false);assert.equal(free.upiUri,null);
});

// Real snapshot transport and existing public store, not a mocked catalog callback.
test('Studio publication reaches the shared listener and every public pricing component before quote validation',async()=>{
 await seed();const revisions:number[]=[];let listenerFailure:Error|undefined;
 const stopA=subscribePublicServiceCatalog(error=>{listenerFailure=error;},state=>{if(state.status==='ready')revisions.push(state.catalog!.revision);});
 const stopB=subscribePublicServiceCatalog(error=>{listenerFailure=error;});
 const ready=async(revision:number)=>{
   const deadline=Date.now()+15000;
   while(getPublicCatalogState().catalog?.revision!==revision && !listenerFailure && Date.now()<deadline)
     await new Promise(resolve=>setTimeout(resolve,25));
   if(listenerFailure)throw listenerFailure;
   assert.equal(getPublicCatalogState().catalog?.revision,revision);
 };
 try{
  await ready(1);
  const input=rows();input[1].visionPricing={...input[1].visionPricing!,activeTier:'festive',festive:17,showOriginal:true,showDiscounted:true};input[1].price=17;
  input[0].visionPricing={...input[0].visionPricing!,showOriginal:true,showDiscounted:true};
  const previousAck=servicePriceAcknowledgement(PracticeStore.getServices()[1]);
  const result=await save(input);await ready(2);
  const renderedServices=PracticeStore.getServices();assert.deepEqual(renderedServices,result.value);
  const selected=renderedServices[1];
  const props={services:renderedServices,settings:DEMO_SETTINGS,reducedMotion:true,onBookService:()=>{}};
  const html=[
   renderToStaticMarkup(React.createElement(ServicePrice,{service:selected})),
   renderToStaticMarkup(React.createElement(ServicesSection,{services:renderedServices,reducedMotion:true,onBookService:()=>{}})),
   renderToStaticMarkup(React.createElement(ServicesPage,{...props,showJourney:false})),
   renderToStaticMarkup(React.createElement(BookingWizard,{services:renderedServices,settings:DEMO_SETTINGS,practitioners:[],reducedMotion:true,onCancel:()=>{},onBookingCompleted:()=>{}})),
  ];
  for(const markup of html){assert.match(markup,/Payable price: <\/span>₹17/);assert.match(markup,/Original price: <\/span>₹799/);assert.match(markup,/Discounted reference price: <\/span>₹499/);}
  assert.equal((html[0].match(/<s /g)||[]).length,2);
  const request={workflow:'unpaid_request',idempotencyKey:'catalog-flow-quote-0001',serviceId:selected.id,clientName:'QA',clientPhone:'',whatsappConsent:false,date:'2099-01-01',time:'12:00',timezone:'Asia/Kolkata',consentVersion:'v2.4',consentAccepted:true,nonMedicalConfirmed:true,clientIntention:'',birthDetails:{date:'2000-01-01',time:'12:00',city:'City'}};
  const published=(await db.doc('publicCatalog/vision').get()).get('services');
  assert.throws(()=>validateBookingQuote(normalizeRequest({...request,priceAcknowledgement:previousAck}),published),CatalogChangedError);
  assert.equal(validateBookingQuote(normalizeRequest({...request,priceAcknowledgement:servicePriceAcknowledgement(selected)}),published).amount,17);
  await save(result.value,result.version);assert.equal((await db.doc('publicCatalog/vision').get()).get('revision'),2);
  assert.equal(revisions.filter(revision=>revision===2).length,1);
 }finally{stopA();stopB();await new Promise(resolve=>setImmediate(resolve));PracticeStore.resetStore();}
});
