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
