import { servicePriceAcknowledgement } from '../shared/publicServiceCatalog';
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { createApp } from "../server/app";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";
import { DEMO_SERVICES } from "../services/demoData";
import { EXISTING_UPI_QR, paymentBankToday } from "../shared/bookingPayment";
import { PUBLISHED_CONSENT_VERSION } from "../shared/consentPolicy";
import { BOOKING_DRAFT_TTL_MS, bookingDraftDeadline, bookingDraftExpired } from "../shared/bookingDraft";
const tag=randomUUID().slice(0,8), uid="draft-"+tag, foreign="draft-other-"+tag;
let server:Server, base:string, token:string, otherToken:string;
const fields={consultationMode:"in_person",communicationChannel:"",serviceId:"service-a",name:"Draft Client",phone:"+919876543210",date:"2099-01-01",time:"14:00",birthDate:"2000-01-01",birthTime:"12:00",birthplace:"Delhi, India",birthLocation:{name:"Delhi",district:"Delhi",state:"Delhi",postalCode:"110001",accuracy:"city",latitude:28,longitude:77},intention:"Private intention",whatsappConsent:false,consent:true,nonMedical:true,step:4};
const reference=()=>"PF26-"+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>"23456789ABCDEFGHJKLMNPQRSTUVWXYZ"[b&31]).join("");
const db=()=>getFirebaseAdminServices().db;
before(async()=>{
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST); assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID="demo-purvaphalguni"; process.env.STUDIO_BACKEND_ENABLED="true";
  const {auth}=getFirebaseAdminServices();
  async function identity(id:string) {
    try { await auth.createUser({uid:id,email:id+"@example.test",emailVerified:true}); }
    catch(error) {
      // A lost emulator response can cause the SDK to retry an already committed create.
      if ((error as any).code!=="auth/uid-already-exists") throw error;
      assert.equal((await auth.getUser(id)).email,id+"@example.test");
    }
    await db().doc("users/"+id).set({id,role:"client",consentGiven:true,activeStatus:"active"});
    const response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:await auth.createCustomToken(id),returnSecureToken:true})});
    return (await response.json()).idToken;
  }
  token=await identity(uid); otherToken=await identity(foreign);
  process.env.BOOKING_UPI_ID=EXISTING_UPI_QR.upiId;
  process.env.BOOKING_UPI_MERCHANT_NAME=EXISTING_UPI_QR.name;
  await db().doc("publicCatalog/vision").set({services:DEMO_SERVICES.map(s=>s.id==="service-a"?{...s,price:499,visionPricing:{...s.visionPricing,discounted:499,activeTier:"discounted"}}:s)});
  await new Promise<void>(resolve=>{server=createApp().listen(0,"127.0.0.1",resolve);});
  base=`http://127.0.0.1:${(server.address() as any).port}/api/bookings`;
});
after(async()=>{if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));});
async function api(path="/draft",method="GET",body?:unknown,identity=token) {
  return fetch(base+path,{method,headers:{Authorization:"Bearer "+identity,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
}
const save=(ref:string,revision=0,changes={})=>api("/draft","PUT",{publicReference:ref,revision,fields:{...fields,...changes}});
const saveFor=(identity:string,ref:string,revision=0,changes={})=>api("/draft","PUT",{publicReference:ref,revision,fields:{...fields,...changes}},identity);
// Drafts are one-per-account and tests share the two identities, so start each
// lifecycle test from an empty draft state.
const clearDrafts=async()=>{for(const id of [uid,foreign]) await db().doc("bookingDrafts/"+id).delete();};
const booking=(ref:string,key=randomUUID())=>({workflow:"unpaid_request",priceAcknowledgement:servicePriceAcknowledgement(DEMO_SERVICES[1]),publicReference:ref,draftRevision:2,idempotencyKey:key,consultationMode:"in_person",communicationChannel:"",serviceId:"service-a",clientName:fields.name,clientPhone:fields.phone,whatsappConsent:false,date:fields.date,time:fields.time,timezone:"Asia/Kolkata",consentVersion:PUBLISHED_CONSENT_VERSION,consentAccepted:true,nonMedicalConfirmed:true,clientIntention:fields.intention,birthDetails:{date:fields.birthDate,time:fields.birthTime,city:fields.birthplace,latitude:28,longitude:77}});
test("draft auth, strict schema, immutable expiry, revision conflict, private restoration and collisions",async()=>{
  assert.equal((await api("/draft","GET",undefined,"")).status,401);
  const ref=reference();
  assert.equal((await save(ref,0,{password:"never"})).status,400);
  assert.equal((await save(reference(),0,{consultationMode:"online_video"})).status,400);
  assert.equal((await save(reference(),0,{consultationMode:"online_text"})).status,400);
  assert.equal((await save(reference(),0,{communicationChannel:"email"})).status,400);
  const first=await save(ref); assert.equal(first.status,200); const a=await first.json();
  assert.equal(Date.parse(a.expiresAt)-Date.parse(a.createdAt),600000);
  assert.equal(a.revision,1);
  const restored=(await (await api()).json()).draft;
  assert.deepEqual(restored.fields,fields);
  assert.equal((await (await api("/draft","GET",undefined,otherToken)).json()).draft,null);
  assert.equal((await api("/draft","PUT",{publicReference:ref,revision:0,fields},otherToken)).status,409);
  const b=await (await save(ref,1,{name:"Newer edit"})).json();
  assert.equal(b.expiresAt,a.expiresAt); assert.equal(b.revision,2);
  assert.equal((await save(ref,1,{name:"Stale edit"})).status,409);
  assert.equal((await (await api()).json()).draft.fields.name,"Newer edit");
  assert.equal((await save(reference())).status,409);
});
test("expired drafts cannot be saved or converted, even after TTL deletes the draft",async()=>{
  const old=(await (await api()).json()).draft;
  const expired=new Date(Date.now()-1).toISOString();
  await db().doc("bookingDrafts/"+uid).update({expiresAt:expired,expireAt:Timestamp.fromMillis(Date.now()-1)});
  assert.equal((await save(old.publicReference,old.revision)).status,410);
  assert.equal((await api("","POST",booking(old.publicReference))).status,410);
  assert.equal((await (await api()).json()).draft,null);
  assert.equal((await save(old.publicReference)).status,409);
});
test("concurrent revision saves preserve one winner; conversion is atomic and idempotent across submission keys",async()=>{
  const ref=reference(); assert.equal((await save(ref)).status,200);
  const results=await Promise.all([save(ref,1,{name:"A"}),save(ref,1,{name:"B"})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await api("","POST",{...booking(ref),draftRevision:1})).status,409);
  assert.equal((await db().collection("bookings").where("clientId","==",uid).get()).size,0);
  const input=booking(ref);
  const responses=await Promise.all([api("","POST",input),api("","POST",{...input,idempotencyKey:randomUUID()})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
  const [a,b]=await Promise.all(responses.map(r=>r.json()));
  assert.equal(a.id,b.id); assert.equal(a.publicReference,ref); assert.equal(b.publicReference,ref);
  assert.equal((await db().doc("bookingDrafts/"+uid).get()).exists,false);
  assert.equal((await save(ref,2)).status,409);
  const persisted=await db().doc("bookings/"+a.id).get();
  assert.equal(persisted.get("expireAt"),undefined);
  assert.equal(Date.parse(persisted.get("paymentExpiresAt"))-Date.parse(persisted.get("paymentInitiatedAt")),30*86400000);
  const refreshed=await (await api("/"+a.id+"/payment")).json();
  assert.equal(refreshed.publicReference,ref); assert.equal(refreshed.expiresAt,persisted.get("paymentExpiresAt"));
  assert.equal((await api("/"+a.id+"/payment","GET",undefined,otherToken)).status,404);
  assert.equal((await api("","POST",booking(ref),otherToken)).status,409);
  assert.equal((await db().collection("bookings").where("clientId","==",uid).get()).size,1);
});
test("payment retries keep the deadline; expired windows accept evidence but pending UTRs cannot be replaced",async()=>{
  const record=(await db().collection("bookings").where("clientId","==",uid).get()).docs[0];
  const path="/"+record.id+"/payment";
  const original=record.get("paymentExpiresAt");
  const results=await Promise.all([api(path+"/initiate","POST",{}),api(path+"/initiate","POST",{})]);
  for(const response of results) {
    assert.equal(response.status,200);
    const view=await response.json(); assert.equal(view.expiresAt,original); assert.equal(view.attemptId,record.id);
  }
  const expired=new Date(Date.now()-1).toISOString();
  await record.ref.update({paymentExpiresAt:expired});
  await db().doc("bookingPaymentAttempts/"+record.id).update({expiresAt:expired});
  const view=await (await api(path)).json(); assert.equal(view.status,"expired"); assert.equal(view.upiUri,null);
  const claim={reference:"DRAFTUTR"+tag.toUpperCase(),paymentDate:paymentBankToday(),version:1,operationId:randomUUID()};
  assert.equal((await api(path+"/claim","POST",claim,otherToken)).status,404);
  const submitted=await api(path+"/claim","POST",claim); assert.equal(submitted.status,200); assert.equal((await submitted.json()).status,"pending");
  assert.equal((await api(path+"/claim","POST",claim)).status,200);
  assert.equal((await api(path+"/claim","POST",{...claim,reference:"OTHERUTR"+tag,version:2,operationId:randomUUID()})).status,409);
  assert.equal((await record.ref.get()).get("paymentStatus"),"pending");
  assert.equal((await (await api(path)).json()).status,"pending");
  assert.equal((await db().doc("manualPaymentClaims/"+record.id).get()).get("reference"),claim.reference);
});
test("a delayed DELETE cannot erase a new draft and suspended clients cannot save",async()=>{
  const ref=reference(); assert.equal((await save(ref)).status,200);
  assert.equal((await api("/draft","DELETE")).status,405);
  assert.equal((await (await api()).json()).draft.publicReference,ref);
  await db().doc("users/"+uid).update({activeStatus:"suspended"});
  assert.equal((await save(ref,1)).status,403);
});
test("the 10-minute TTL is immutable across saves and expires exactly at its deadline",async()=>{
  await clearDrafts();
  const ref=reference();
  const first=await (await saveFor(otherToken,ref)).json();
  assert.equal(Date.parse(first.expiresAt)-Date.parse(first.createdAt),BOOKING_DRAFT_TTL_MS);
  const second=await (await saveFor(otherToken,ref,first.revision,{name:"Still editing"})).json();
  assert.equal(second.expiresAt,first.expiresAt); assert.equal(second.createdAt,first.createdAt);
  assert.equal(second.revision,first.revision+1);
  const deadline=Date.parse(first.createdAt)+BOOKING_DRAFT_TTL_MS;
  assert.equal(bookingDraftExpired({createdAt:first.createdAt,expiresAt:first.expiresAt},deadline-1),false);
  assert.equal(bookingDraftExpired({createdAt:first.createdAt,expiresAt:first.expiresAt},deadline),true);
  // A longer legacy deadline is capped by the immutable creation time.
  assert.equal(bookingDraftDeadline({createdAt:first.createdAt,expiresAt:new Date(deadline+24*3600000).toISOString()}),deadline);
  // An unreadable creation time cannot prove the draft's age, so it counts as expired.
  assert.equal(bookingDraftExpired({expiresAt:new Date(Date.now()+24*3600000).toISOString()}),true);
  // Restoration reports the effective deadline, never a longer legacy one.
  await db().doc("bookingDrafts/"+foreign).update({expiresAt:new Date(Date.parse(first.createdAt)+24*3600000).toISOString()});
  const restored=await (await api("/draft","GET",undefined,otherToken)).json();
  assert.equal(restored.draft.expiresAt,first.expiresAt);
  const atDeadline=new Date(Date.now()-BOOKING_DRAFT_TTL_MS).toISOString();
  await db().doc("bookingDrafts/"+foreign).update({createdAt:atDeadline,expiresAt:new Date(Date.parse(atDeadline)+BOOKING_DRAFT_TTL_MS).toISOString()});
  assert.equal((await (await api("/draft","GET",undefined,otherToken)).json()).draft,null);
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,false);
});
test("legacy 24-hour drafts are rejected by the draft API and by conversion, then discarded",async()=>{
  await clearDrafts();
  const ref=reference();
  const legacy={ownerUid:foreign,publicReference:ref,revision:1,fields:JSON.parse(JSON.stringify(fields)),createdAt:new Date(Date.now()-11*60000).toISOString(),expiresAt:new Date(Date.now()+24*3600000).toISOString(),expireAt:Timestamp.fromMillis(Date.now()+24*3600000)};
  await db().doc("bookingDrafts/"+foreign).set(legacy);
  assert.equal((await saveFor(otherToken,ref,1,{name:"Legacy edit"})).status,410);
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,false);
  assert.equal((await (await api("/draft","GET",undefined,otherToken)).json()).draft,null);
  await db().doc("bookingDrafts/"+foreign).set(legacy);
  const converted=await api("","POST",{...booking(ref),draftRevision:1},otherToken);
  assert.equal(converted.status,410);
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,false);
  assert.equal((await db().collection("bookings").where("clientId","==",foreign).get()).size,0);
});
test("conversion refuses another account's draft and a selection that disagrees with it",async()=>{
  await clearDrafts();
  await db().doc("users/"+uid).update({activeStatus:"active"});
  const otherRef=reference();
  assert.equal((await saveFor(otherToken,otherRef)).status,200);
  assert.equal((await api("","POST",{...booking(otherRef),draftRevision:1},token)).status,410);
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,true);
  await db().doc("bookingDrafts/"+foreign).delete();
  const ref=reference();
  const saved=await (await saveFor(otherToken,ref)).json();
  const mismatch=await api("","POST",{...booking(ref),draftRevision:saved.revision,consultationMode:"online_text",communicationChannel:"whatsapp",whatsappConsent:true},otherToken);
  assert.equal(mismatch.status,409);
  assert.match((await mismatch.json()).error,/Draft details changed/);
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,true);
  const stale={...booking(ref),draftRevision:saved.revision,priceAcknowledgement:JSON.stringify(["service-a","INR","discounted",1,true,true])};
  const staleResponse=await api("","POST",stale,otherToken);
  assert.equal(staleResponse.status,409);
  assert.equal((await staleResponse.json()).code,"catalog_changed");
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,true);
  const retried=await api("","POST",{...booking(ref),draftRevision:saved.revision},otherToken);
  assert.equal(retried.status,201);
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,false);
});
test("saving a draft creates no booking and reserves no consultation slot",async()=>{
  await clearDrafts();
  const bookingsBefore=(await db().collection("bookings").get()).size;
  const slotsBefore=(await db().collection("bookingSlots").get()).size;
  const ref=reference();
  assert.equal((await saveFor(otherToken,ref)).status,200);
  assert.equal((await saveFor(otherToken,ref,1,{name:"More detail"})).status,200);
  assert.equal((await db().collection("bookings").get()).size,bookingsBefore);
  assert.equal((await db().collection("bookingSlots").get()).size,slotsBefore);
  assert.equal((await db().collection("bookings").where("publicReference","==",ref).get()).size,0);
});
test("a valid online text submission preserves its mode and channel",async()=>{
  await clearDrafts();
  const ref=reference();
  const saved=await (await saveFor(otherToken,ref,0,{consultationMode:"online_text",communicationChannel:"whatsapp",whatsappConsent:true})).json();
  const submitted=await api("","POST",{...booking(ref),date:new Date(Date.now()+21*86400000).toISOString().slice(0,10),time:"15:30",draftRevision:saved.revision,consultationMode:"online_text",communicationChannel:"whatsapp",whatsappConsent:true},otherToken);
  assert.equal(submitted.status,201);
  const created=await submitted.json();
  assert.equal(created.publicReference,ref);
  assert.match(created.message,/No appointment is confirmed/);
  const stored=(await db().collection("bookings").where("publicReference","==",ref).get()).docs[0];
  assert.ok(stored,"the submission must create exactly one booking");
  assert.equal(stored.get("clientId"),foreign);
  assert.equal(stored.get("consultationMode"),"online_text");
  assert.equal(stored.get("communicationChannel"),"whatsapp");
  assert.equal((await db().doc("bookingDrafts/"+foreign).get()).exists,false);
});
