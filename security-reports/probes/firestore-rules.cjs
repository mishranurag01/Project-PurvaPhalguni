// Audit-authored synthetic fixtures. This file must run against a loopback demo emulator only.
const assert=require('node:assert/strict');const {readFileSync,writeFileSync}=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,serverTimestamp}=require('firebase/firestore');
(async()=>{
 assert.equal(process.env.GCLOUD_PROJECT,'demo-purva-security-audit');
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/);
 const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
 const environment=await initializeTestEnvironment({projectId:process.env.GCLOUD_PROJECT,firestore:{host,port:Number(port),rules:readFileSync(process.env.AUDIT_REPO_ROOT+'/firestore.rules','utf8')}});
 const results=[];const record=(name,observed)=>results.push({name,observed});
 try{
  await environment.withSecurityRulesDisabled(async context=>{
   const db=context.firestore();
   await setDoc(doc(db,'users/suspended-client'),{id:'suspended-client',name:'Synthetic Client',email:'client@example.test',role:'client',activeStatus:'suspended',consentGiven:true,consentWithdrawn:false});
   await setDoc(doc(db,'bookings/suspended-booking'),{id:'suspended-booking',clientId:'suspended-client',affiliateId:'practitioner',status:'pending_verification'});
   await setDoc(doc(db,'users/review-client'),{id:'review-client',name:'Synthetic Client',email:'review@example.test',role:'client',activeStatus:'active',assignedAffiliateId:'restricted-practitioner',consentGiven:true,consentWithdrawn:false});
   await setDoc(doc(db,'users/restricted-practitioner'),{id:'restricted-practitioner',name:'Synthetic Practitioner',email:'practitioner@example.test',role:'affiliate',activeStatus:'active',permissions:{canDirectMessageClients:false,requireAdminSummaryReview:true}});
   await setDoc(doc(db,'bookings/review-booking'),{id:'review-booking',clientId:'review-client',affiliateId:'restricted-practitioner',status:'confirmed'});
   await setDoc(doc(db,'admins/active-admin'),{activeStatus:'active',enabled:true});
  });
  const client=environment.authenticatedContext('suspended-client').firestore();
  await assertSucceeds(getDoc(doc(client,'users/suspended-client')));record('Suspended client reads own profile','ALLOWED');
  await assertSucceeds(getDoc(doc(client,'bookings/suspended-booking')));record('Suspended client reads own booking','ALLOWED');
  await assertSucceeds(updateDoc(doc(client,'users/suspended-client'),{name:'Changed while suspended'}));record('Suspended client updates name','ALLOWED');
  await assertSucceeds(updateDoc(doc(client,'users/suspended-client'),{consentGiven:false,consentWithdrawn:true,consentUpdatedAt:serverTimestamp(),lastConsentWithdrawalAt:serverTimestamp()}));record('Suspended client mutates consent','ALLOWED');
  await assertFails(getDoc(doc(client,'users/review-client')));record('Client reads another client profile','DENIED');
  await assertFails(updateDoc(doc(client,'users/suspended-client'),{role:'admin'}));record('Client changes own role to admin','DENIED');
  await assertFails(setDoc(doc(client,'admins/suspended-client'),{enabled:true}));record('Client self-grants admin membership','DENIED');
  const practitioner=environment.authenticatedContext('restricted-practitioner').firestore();
  await assertSucceeds(setDoc(doc(practitioner,'readingSummaries/unreviewed-summary'),{id:'unreviewed-summary',bookingId:'review-booking',clientId:'review-client',authorId:'restricted-practitioner',title:'Synthetic unreviewed summary',coreAstrologicalFocus:'Synthetic audit fixture',isSharedWithClient:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));record('Practitioner requiring admin summary review publishes shared summary','ALLOWED');
  await assertSucceeds(getDoc(doc(environment.authenticatedContext('review-client').firestore(),'readingSummaries/unreviewed-summary')));record('Client reads unreviewed published summary','ALLOWED');
  await assertFails(setDoc(doc(practitioner,'messages/forged'),{senderId:'restricted-practitioner',recipientId:'review-client',text:'Synthetic'}));record('Browser directly writes message record','DENIED');
  const admin=environment.authenticatedContext('active-admin').firestore();await assertFails(setDoc(doc(admin,'admins/forged-admin'),{enabled:true}));record('Active admin delegates membership via browser SDK','DENIED');
  const unauth=environment.unauthenticatedContext().firestore();await assertFails(getDoc(doc(unauth,'users/review-client')));record('Unauthenticated profile read','DENIED');
  writeFileSync(process.env.AUDIT_REPO_ROOT+'/security-reports/firestore-probe-results.json',JSON.stringify({environment:'Loopback demo Firestore emulator; no production data',results},null,2)+'\n');console.log(JSON.stringify({completed:results.length,results},null,2));
 }finally{await environment.cleanup();}
})().catch(error=>{console.error('Audit probe failed:',error.code||error.name);process.exitCode=1;});
