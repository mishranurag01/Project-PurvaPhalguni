import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMO_SERVICES } from '../services/demoData';
import { normalizeCatalogServices,parsePublicServiceCatalog,servicePriceAcknowledgement, type PublicServiceCatalog } from '../shared/publicServiceCatalog';
import { createSharedCatalogSubscription } from '../services/sharedCatalogSubscription';
import { validateBookingQuote, CatalogChangedError } from '../server/bookingQuote';
import { normalizeRequest } from '../domain/bookingValidation';
import { equivalentDigest } from '../server/bookingRequestPolicy';
const services=()=>normalizeCatalogServices(structuredClone(DEMO_SERVICES));
const catalog=(revision:number):PublicServiceCatalog=>({schemaVersion:1,revision,publishedAt:'2026-11-19T00:00:00Z',services:services()});
test('one normalized six-service document preserves configurable tiers and strips private fields',()=>{
 const rows=services().map(row=>({...row,privateAdminMemo:'PRIVATE_CANARY',visionPricing:{...row.visionPricing!,paymentSecret:'PRIVATE_CANARY'}}));
 const projected=normalizeCatalogServices(rows);assert.equal(projected.length,6);assert.equal(new Set(projected.map(s=>s.id)).size,6);
 assert.doesNotMatch(JSON.stringify(projected),/PRIVATE_CANARY|privateAdminMemo|paymentSecret/);
 for(const tier of ['original','discounted','festive'] as const){const row=rows.find(s=>s.id==='service-a')!;row.visionPricing.activeTier=tier;row.price=row.visionPricing[tier];assert.equal(normalizeCatalogServices(rows).find(s=>s.id===row.id)!.price,row.visionPricing[tier]);}
});
test('existing combined-service code aliases remain valid without changing identities',()=>{
 const rows=services();rows[3].code='M+A';rows[4].code='M+C';rows[5].code='M+A+C';
 const projected=normalizeCatalogServices(rows);assert.deepEqual(projected.slice(3).map(s=>s.code),['M+A','M+C','M+A+C']);
 assert.deepEqual(projected.map(s=>s.id),services().map(s=>s.id));
});
test('legacy persisted pricing supplies all money; bundled data fills metadata only',()=>{
 const rows=services().map(s=>({id:s.id,price:s.price,currency:s.currency,isActive:s.isActive,visionPricing:s.visionPricing}));
 const c=rows.find(s=>s.id==='service-c')!;c.price=299;c.visionPricing={...c.visionPricing!,original:399,discounted:299,festive:0,showOriginal:true};delete c.visionPricing.activeTier;
 const parsed=parsePublicServiceCatalog({services:rows},DEMO_SERVICES);
 assert.equal(parsed.revision,0);assert.equal(parsed.services[0].price,299);assert.equal(parsed.services[0].visionPricing!.activeTier,'discounted');assert.equal(parsed.services[0].name,'Cartomancy');
 const legacyNulls=rows.map(row=>({...row,code:null,name:null}));
 const repaired=parsePublicServiceCatalog({services:legacyNulls},DEMO_SERVICES);
 assert.equal(repaired.services[0].code,'C');assert.equal(repaired.services[0].name,'Cartomancy');
 assert.equal(repaired.services[0].price,299);assert.equal(repaired.services[0].isActive,true);
 assert.deepEqual(repaired.services.map(service=>service.durationMinutes),[30,40,30,70,60,100]);
});
test('missing, inconsistent, duplicate, oversized or invalid-tier catalog data fails closed',()=>{
 const rows=services();
 for(const raw of [null,{}, {...catalog(1),revision:0}, {...catalog(1),internalSecret:'private'}, {...catalog(1),services:rows.slice(0,5)}])assert.throws(()=>parsePublicServiceCatalog(raw,DEMO_SERVICES));
 const mismatch=services();mismatch[0].price=399;assert.throws(()=>normalizeCatalogServices(mismatch));
 const duplicate=services();duplicate[1]=duplicate[0];assert.throws(()=>normalizeCatalogServices(duplicate));
 const large=services();large[0].fullDesc='x'.repeat(129000);assert.throws(()=>normalizeCatalogServices(large));
 const invalid=services();invalid[0].visionPricing!.activeTier='unknown' as any;assert.throws(()=>normalizeCatalogServices(invalid));
});
test('shared transport propagates updates once, ignores rollback and conflicting same-revision snapshots',()=>{
 let next!:(catalog:PublicServiceCatalog)=>void;let starts=0,stops=0;const deferred:(()=>void)[]=[];
 const shared=createSharedCatalogSubscription(n=>{next=n;starts++;return()=>{stops++;};},fn=>deferred.push(fn));
 const a:any[]=[],b:any[]=[];const stopA=shared.subscribe(s=>a.push(s));const stopB=shared.subscribe(s=>b.push(s));assert.equal(starts,1);
 next(catalog(2));assert.equal(a.at(-1).catalog.revision,2);assert.equal(b.at(-1).catalog.revision,2);
 const count=a.length;next(catalog(2));next(catalog(1));assert.equal(a.length,count);
 const conflict=catalog(2);conflict.services[1].visionPricing!.discounted=500;conflict.services[1].price=500;next(conflict);assert.equal(shared.getState().status,'error');assert.equal(shared.getState().catalog!.services[1].price,499);
 stopA();stopB();deferred.forEach(fn=>fn());assert.equal(stops,1);
});
test('Strict Mode replay shares one listener; late callbacks are ignored after cleanup; reconnection retains cache',()=>{
 const callbacks:{next:(v:PublicServiceCatalog)=>void,error:(e:Error)=>void}[]=[];let closes=0;const tasks:(()=>void)[]=[];
 const shared=createSharedCatalogSubscription((next,error)=>{callbacks.push({next,error});return()=>{closes++;};},fn=>tasks.push(fn));
 const stop1=shared.subscribe(()=>{});stop1();const stop2=shared.subscribe(()=>{});tasks.splice(0).forEach(fn=>fn());assert.equal(callbacks.length,1);assert.equal(closes,0);
 callbacks[0].next(catalog(1));callbacks[0].error(new Error('unavailable'));assert.equal(shared.getState().status,'error');assert.equal(shared.getState().catalog!.revision,1);
 shared.retry();assert.equal(callbacks.length,2);callbacks[0].next(catalog(99));assert.equal(shared.getState().catalog!.revision,1);
 callbacks[1].next(catalog(2));assert.equal(shared.getState().status,'ready');stop2();tasks.splice(0).forEach(fn=>fn());assert.equal(closes,2);
 const stop3=shared.subscribe(()=>{});assert.equal(shared.getState().catalog!.revision,2);stop3();tasks.splice(0).forEach(fn=>fn());assert.equal(closes,3);
});
const request={workflow:'unpaid_request',idempotencyKey:'focused-quote-key-0001',serviceId:'service-a',clientName:'QA',clientPhone:'',whatsappConsent:false,date:'2099-01-01',time:'14:00',timezone:'Asia/Kolkata',consentVersion:'v2.4',consentAccepted:true,nonMedicalConfirmed:true,clientIntention:'',birthDetails:{date:'2000-01-01',time:'12:00',city:'City'}};
test('backend quote compares acknowledgement with trusted active price; missing/stale hints cannot issue increased quotes',()=>{
 const rows=services(),a=rows.find(s=>s.id==='service-a')!;const acknowledged=normalizeRequest({...request,priceAcknowledgement:servicePriceAcknowledgement(a)});
 assert.equal(validateBookingQuote(acknowledged,rows).amount,499);assert.throws(()=>validateBookingQuote(normalizeRequest(request),rows),CatalogChangedError);
 a.visionPricing!.discounted=700;a.price=700;assert.throws(()=>validateBookingQuote(acknowledged,rows),CatalogChangedError);
 assert.equal(validateBookingQuote(normalizeRequest({...request,priceAcknowledgement:servicePriceAcknowledgement(a)}),rows).amount,700);
 assert.throws(()=>normalizeRequest({...request,amount:1}));
});
test('price acknowledgement is not part of replay equivalence; free active tier remains zero',()=>{
 const rows=services(),c=rows[0];assert.equal(validateBookingQuote(normalizeRequest({...request,serviceId:c.id,priceAcknowledgement:servicePriceAcknowledgement(c)}),rows).amount,0);
 const before=normalizeRequest({...request,priceAcknowledgement:'old'}),after=normalizeRequest({...request,priceAcknowledgement:'new'});assert.equal(equivalentDigest(before),equivalentDigest(after));
});
test('public pricing uses only the shared document; Studio save panel and private authorization remain in place',()=>{
 const subscription=readFileSync('src/services/adminPublic.ts','utf8');assert.match(subscription,/\['settings','reviews'\]/);
 assert.match(readFileSync('src/context/PracticeContext.tsx','utf8'),/subscribePublicServiceCatalog/);
 const save=readFileSync('src/components/admin/AdminPortal.tsx','utf8');assert.match(save,/PracticeStore\.saveServices/);assert.match(save,/await PracticeStore\.waitForAdministration/);
 assert.match(readFileSync('src/server/bookingRequests.ts','utf8'),/parsePublicServiceCatalog\(catalog\.data\(\), SERVICE_PRESENTATION\)/);
 assert.match(readFileSync('src/server/bookingConfirmation.ts','utf8'),/parsePublicServiceCatalog\(catalog\.data\(\), SERVICE_PRESENTATION\)/);
});
