import { effectivePractitionerPermissions } from '../shared/practitionerPermissions';
import { PUBLISHED_CONSENT_VERSION } from '../shared/consentPolicy';
import { authoritativeLegacyEnabled, matchLegacyRoute } from './legacyRoutePolicy';
import { AstrologyCalculationProvider } from '../services/astrologyCalculationProvider';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { FieldValue, FieldPath } from 'firebase-admin/firestore';
import { getFirebaseAdminServices } from './firebaseAdmin';
import { authenticateToken, sanitizeUserProfile } from './authMiddleware';
import { assertTransactionAdmin } from './adminAuthorization';
import { isActiveStatus } from '../shared/accountStatus';
import { RequestError } from './bookingValidation';

function validateDocumentId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !id || id.includes('/') || id === '.' || id === '..' || /^__.*__$/.test(id) || Buffer.byteLength(id,'utf8') > 1500)
    throw new RequestError(400,'Invalid document ID.');
}

function apiValue(value: any): any {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(apiValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, apiValue(item)]));
  return value;
}

/** Migrate the legacy data surface; development-only prototype behavior stays isolated. */
export const authoritativeLegacy = Router();
authoritativeLegacy.use((req,res,next)=>{
  if (!authoritativeLegacyEnabled()) {next();return;}
  let route: ReturnType<typeof matchLegacyRoute>;
  try { route = matchLegacyRoute(req.path); } catch (error) { next(error); return; }
  if (!route) {next();return;}
  const { clientRoute, alias, bookingRoute, chartRoute, affiliateRoute, methods } = route;
  // Unpaid intake is mounted first; retain the existing fail-closed checkout gate.
  if (route.delegateCheckout && req.method === 'POST') {next();return;}
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  authenticateToken(req,res,error=>{
    if(error){next(error);return;}
    void (async()=>{
      if (!methods.includes(method)) throw new RequestError(405,'Method not allowed.');
      const {db}=getFirebaseAdminServices();const session=req.session!;
      const result=await db.runTransaction(async tx=>{
        const caller=await tx.get(db.doc('users/'+session.userId));
        if(session.role==='admin') await assertTransactionAdmin(db,tx,session.userId);
        else if(!caller.exists || caller.get('id')!==session.userId || caller.get('role')!==session.role || !isActiveStatus(caller.get('activeStatus'))) throw new RequestError(403,'Account restricted.');
        const authorizeClient=async(id:string,notes=false)=>{
          validateDocumentId(id);
          const snapshot=await tx.get(db.doc('users/'+id));
          if(!snapshot.exists || snapshot.get('id')!==id || snapshot.get('role')!=='client')throw new RequestError(404,'Client not found.');
          if(session.role==='admin')return snapshot;
          if(notes && session.role!=='affiliate')throw new RequestError(403,'Practitioner notes are confidential.');
          if(session.role==='client' && session.userId===id)return snapshot;
          if(session.role!=='affiliate' || snapshot.get('assignedAffiliateId')!==session.userId || !isActiveStatus(snapshot.get('activeStatus')) || snapshot.get('consentGiven')!==true || snapshot.get('consentWithdrawn')===true)throw new RequestError(403,'Client access denied.');
          return snapshot;
        };
        if(affiliateRoute && session.role!=='affiliate' && session.role!=='admin')throw new RequestError(403,'Practitioner access required.');
        if(chartRoute){
          if(method!=='POST'||typeof req.body?.clientId!=='string'||!/^[\w-]{1,128}$/.test(req.body.clientId))throw new RequestError(400,'Client ID is required.');
          const profile=await authorizeClient(req.body.clientId);
          if(session.role==='affiliate' && !effectivePractitionerPermissions(caller.get('permissions')).canAccessJHoraEngine)
            throw new RequestError(403,'Chart engine permission required.');
          const result=AstrologyCalculationProvider.calculateClientChart(profile.data() as any,{id:session.userId,name:session.name,role:session.role});
          if(!result.success)throw new RequestError(400,result.error||'Chart calculation failed.');
          return {data:result};
        }
        if(alias?.[1]==='profile' && method==='GET'){if(!caller.exists)throw new RequestError(404,'Profile not found.');return {data:sanitizeUserProfile(caller.data() as any)};}
        if(clientRoute || alias?.[1]==='profile'){
          const id=clientRoute?.[1] || session.userId;const operation=clientRoute?.[2] || 'profile';
          const profile=await authorizeClient(id,operation==='notes');
          const ref=profile.ref;
          if(operation==='notes'){
            if(method==='GET'){
              const records=await tx.get(db.collection('practitionerNotes').where('clientId','==',id));
              return {data:records.docs.filter(d=>session.role==='admin'||d.get('authorId')===session.userId).map(d=>({...d.data(),id:d.id}))};
            }
            if(method==='POST'){
              const body=req.body||{};if(typeof body.note!=='string'||!body.note.trim()||body.note.length>10000)throw new RequestError(400,'Note text is required.');
              const category=body.category||'General';if(!['General','Constitutional Tendencies','Dasha Dynamics','Cartomancy Reflections'].includes(category))throw new RequestError(400,'Invalid note category.');
              const data={id:'note-'+randomUUID(),clientId:id,authorId:session.userId,text:body.note,isPrivate:true,category,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
              tx.create(db.doc('practitionerNotes/'+data.id),data);return {data,status:201};
            }
          }
          if(operation==='consent'){
            if(method==='GET')return {data:{clientId:id,consentGiven:profile.get('consentGiven')===true,consentDate:profile.get('consentDate')||'',consentVersion:profile.get('consentVersion')||PUBLISHED_CONSENT_VERSION,withdrawn:profile.get('consentWithdrawn')===true}};
            if(method==='POST'){
              if(session.role!=='admin' && (session.role!=='client'||session.userId!==id))throw new RequestError(403,'Cannot change another account consent.');
              const withdraw=!!clientRoute?.[3];
              const supplied=req.body?.version;
              const version=withdraw?(supplied||PUBLISHED_CONSENT_VERSION):(supplied===undefined?PUBLISHED_CONSENT_VERSION:supplied);
              if(typeof version!=='string'||!version||version.length>80||(!withdraw&&version!==PUBLISHED_CONSENT_VERSION))throw new RequestError(400,'Invalid consent version.');
              tx.update(ref,{consentGiven:!withdraw,consentWithdrawn:withdraw,consentUpdatedAt:FieldValue.serverTimestamp(),...(withdraw?{lastConsentWithdrawalAt:FieldValue.serverTimestamp()}:{consentDate:new Date().toISOString().slice(0,10),consentVersion:PUBLISHED_CONSENT_VERSION})});
              return {message:withdraw?'Informed consent withdrawn.':'Informed consent recorded successfully.'};
            }
          }
          if(operation==='profile'){
            if(method==='GET')return {data:sanitizeUserProfile(profile.data() as any)};
            if(method==='PATCH'){
              if(session.role!=='admin' && session.role!=='client')throw new RequestError(403,'Profile edits denied.');
              const fields=['name','phone','birthDate','birthTime','birthCity','latitude','longitude','timezone','primaryIntention',...(session.role==='admin'?['email','activeStatus','assignedAffiliateId']:[])];
              const updates:Record<string,unknown>={};
              for(const key of fields)if(Object.hasOwn(req.body||{},key)){
                const value=req.body[key];
                if(['latitude','longitude'].includes(key)) {if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>(key==='latitude'?90:180))throw new RequestError(400,'Invalid coordinates.');}
                else if(typeof value!=='string'||value.length>2000)throw new RequestError(400,'Invalid profile field.');
                const limits:Record<string,number>={name:120,phone:40,birthCity:200,primaryIntention:2000,timezone:100,birthDate:10,birthTime:5,email:256};
                updates[key]=typeof value==='string'?value.trim().slice(0,limits[key]||2000):value;
              }
              if(updates.birthDate!==undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(String(updates.birthDate)) || !Number.isFinite(Date.parse(String(updates.birthDate))) || new Date(String(updates.birthDate)).toISOString().slice(0,10)!==updates.birthDate))throw new RequestError(400,'Invalid birth date.');
              if(updates.birthTime!==undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(updates.birthTime)))throw new RequestError(400,'Invalid birth time.');
              if(updates.activeStatus!==undefined&&!['active','pending','suspended','deactivated'].includes(String(updates.activeStatus)))throw new RequestError(400,'Invalid account status.');
              if(typeof updates.email==='string')updates.email=updates.email.toLowerCase();
              if(updates.email!==undefined&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(updates.email)))throw new RequestError(400,'Invalid email.');
              if(updates.assignedAffiliateId!==undefined){
                if(!/^[\w-]{1,128}$/.test(String(updates.assignedAffiliateId)))throw new RequestError(400,'Invalid practitioner.');
                const peer=await tx.get(db.doc('users/'+updates.assignedAffiliateId));if(!peer.exists||peer.get('role')!=='affiliate'||!isActiveStatus(peer.get('activeStatus')))throw new RequestError(400,'Invalid practitioner.');
              }
              if(Object.keys(updates).length)tx.update(ref,updates);
              return {data:sanitizeUserProfile({...profile.data(),...updates} as any)};
            }
          }
        }
        if(affiliateRoute?.[1]==='clients'){
          const records=await tx.get(db.collection('users').where('assignedAffiliateId','==',session.userId));
          return {data:records.docs.filter(d=>d.get('role')==='client'&&isActiveStatus(d.get('activeStatus'))&&d.get('consentGiven')===true&&d.get('consentWithdrawn')!==true).map(d=>sanitizeUserProfile(d.data() as any))};
        }
        if(bookingRoute || alias?.[1]==='bookings' || affiliateRoute?.[1]==='bookings'){
          if (bookingRoute?.[1]) validateDocumentId(bookingRoute[1]);
          // These queries contain only caller-visible records. Do not expose a
          // pagination cursor from a practitioner query before consent filtering.
          const paged = !bookingRoute?.[1] && session.role !== 'affiliate';
          const cursor = req.query.cursor;
          if (paged && cursor !== undefined) validateDocumentId(cursor);
          let history: import('firebase-admin/firestore').Query = session.role === 'admin' ? db.collection('bookings') : db.collection('bookings').where(session.role === 'affiliate' ? 'affiliateId' : 'clientId', '==', session.userId);
          if (paged) {
            history = history.orderBy(FieldPath.documentId());
            if (cursor !== undefined) history = history.startAfter(cursor);
            history = history.limit(101);
          }
          const fetched = bookingRoute?.[1] ? [await tx.get(db.doc('bookings/' + bookingRoute[1]))] : (await tx.get(history)).docs;
          const records = paged ? fetched.slice(0, 100) : fetched;
          const nextCursor = paged && fetched.length > 100 ? records.at(-1)!.id : null;
          const data=[];
          for(const booking of records){
            if(!booking.exists)throw new RequestError(404,'Booking not found.');
            if(session.role!=='admin' && (session.role==='client'?booking.get('clientId')!==session.userId:booking.get('affiliateId')!==session.userId))throw new RequestError(403,'Booking access denied.');
            try{await authorizeClient(booking.get('clientId'));}catch(error){if(!bookingRoute?.[1])continue;throw error;}
            if(method!=='GET'){
              if(method!=='PATCH'||!bookingRoute?.[2]||req.body?.status!=='cancelled')throw new RequestError(409,'Use the trusted Studio workflow for booking transitions.');
              if(booking.get('status')!=='cancelled'){
                const claim=await tx.get(db.doc('manualPaymentClaims/'+booking.id));
                if(booking.get('status')!=='pending_verification'||booking.get('paymentStatus')!=='pending'||booking.get('paymentVerification')||claim.exists)throw new RequestError(409,'Cancellation requires trusted payment and scheduling review.');
                const now=new Date().toISOString();const version=(Number(booking.get('version'))||1)+1;
                const eventId='legacy-cancel-'+booking.id;
                tx.update(booking.ref,{status:'cancelled',version,updatedAt:now});
                tx.create(db.doc('bookingEvents/'+eventId),{bookingId:booking.id,actorUid:session.userId,action:'cancel',source:'legacy-api',previousStatus:'pending_verification',newStatus:'cancelled',createdAt:now});
                tx.create(db.doc('adminNotifications/'+eventId),{bookingId:booking.id,kind:'booking_cancelled',title:'Consultation request cancelled',body:'Open Studio to review the request.',createdAt:now,readBy:[]});
                const {requestDigest: _digest, requestEquivalentDigest: _equivalent, requestSlotDigest: _slot, ...publicBooking}=booking.data()!;
                return {data:{...publicBooking,id:booking.id,status:'cancelled',version,updatedAt:now}};
              }
            }
            const {requestDigest:_,requestEquivalentDigest:__,requestSlotDigest:___,...record}=booking.data()!;data.push({...record,id:booking.id});
          }
          return {data:bookingRoute?.[1]?data[0]:data, ...(paged ? {nextCursor} : {})};
        }
        throw new RequestError(405,'Method not allowed.');
      });
      const {status=200,...payload}=result as {status?:number,data?:unknown,message?:string};res.status(status).json({success:true,...apiValue(payload),timestamp:Date.now()});
    })().catch(error=>{
      if(error instanceof RequestError){res.status(error.status).json({success:false,error:{code:error.status===403?'PERMISSION_DENIED':error.status===404?'RESOURCE_NOT_FOUND':'VALIDATION_ERROR',message:error.message},timestamp:Date.now()});return;}
      next(error);
    });
  });
});
