import { Router } from "express";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { nodeFirebaseIdentity } from "./firebaseIdentity";
import { authenticatedApiBudget, apiBudget } from "./apiRateLimit";
import { RequestError } from "./bookingValidation";
import { isActiveStatus } from "../shared/accountStatus";
import { BOOKING_DRAFT_TTL_MS, bookingDraftDeadline, bookingDraftExpired } from "../shared/bookingDraft";

export const bookingDraftRouter = Router();
const referencePattern = /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/;
const strings: Record<string, number> = { consultationMode:20, communicationChannel:20, serviceId:64, name:120, phone:40, date:10, time:5, birthDate:10, birthTime:5, birthplace:300, intention:1000 };
const flags = ["whatsappConsent", "consent", "nonMedical"];
const fail = (status: number, message: string): never => { throw new RequestError(status, message); };
// A draft dies at the earlier of its stored expiry and the immutable 24-hour TTL;
// src/shared/bookingDraft.ts holds the single rule used by drafts and conversion.
const draftExpired = bookingDraftExpired;
// Removes a draft that is provably expired, so a returning client starts on a clean
// slate. The reference tombstone stays behind: references are never reused.
export async function discardExpiredDraft(db: Firestore, uid: string): Promise<void> {
  await db.runTransaction(async tx => {
    const ref = db.doc("bookingDrafts/" + uid);
    const snap = await tx.get(ref);
    if (snap.exists && draftExpired(snap.data())) tx.delete(ref);
  });
}
function validate(body: any) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof body.publicReference !== "string" || !referencePattern.test(body.publicReference) ||
      !Number.isSafeInteger(body.revision) || body.revision < 0 ||
      Object.keys(body).some(k => !["publicReference","fields","revision"].includes(k)) ||
      !body.fields || typeof body.fields !== "object" || Array.isArray(body.fields) || JSON.stringify(body).length > 6000) fail(400,"Invalid draft.");
  const f = body.fields;
  if (Object.keys(f).some(k => ![...Object.keys(strings),...flags,"step","birthLocation"].includes(k)) ||
      Object.entries(strings).some(([k,max]) => typeof f[k] !== "string" || f[k].length > max) ||
      flags.some(k => typeof f[k] !== "boolean") || !Number.isInteger(f.step) || f.step < 1 || f.step > 4) fail(400,"Invalid draft fields.");
  if (!["", "in_person", "online_text"].includes(f.consultationMode) ||
      !["", "whatsapp", "telegram", "email"].includes(f.communicationChannel) ||
      (f.consultationMode === "online_text" && !["whatsapp", "telegram", "email"].includes(f.communicationChannel)) ||
      (f.consultationMode !== "online_text" && f.communicationChannel !== "")) fail(400,"Invalid consultation mode or communication channel.");
  // Consultation-specific birth details and free text must not be persisted
  // until the client explicitly accepts the data-use consent.
  if (f.consent !== true && (f.birthDate !== "" || f.birthTime !== "" || f.birthplace !== "" || f.intention !== "" || f.birthLocation !== null))
    fail(400,"Accept consultation data consent before saving birth details.");
  const b = f.birthLocation;
  if (b !== null && (!b || typeof b !== "object" || Array.isArray(b) ||
      Object.keys(b).some(k=>!["name","district","state","postalCode","accuracy","latitude","longitude"].includes(k)) ||
      ["name","district","state","postalCode","accuracy"].some(k=>typeof b[k]!=="string" || b[k].length>150) ||
      ((b.latitude !== undefined || b.longitude !== undefined) &&
        (!Number.isFinite(b.latitude) || Math.abs(b.latitude)>90 || !Number.isFinite(b.longitude) || Math.abs(b.longitude)>180)))) fail(400,"Invalid birth location.");
}
bookingDraftRouter.use(apiBudget("ip", req => req.ip || "unknown"), async (req,res,next) => {
  res.setHeader("Cache-Control","private, no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") return res.status(503).json({error:"Booking drafts unavailable."});
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) return res.status(401).json({error:"Sign in to save your draft."});
  try { res.locals.uid = (await nodeFirebaseIdentity(getFirebaseAdminServices().auth).verifyFreshIdentity(token)).uid; }
  catch { return res.status(401).json({error:"Sign-in expired."}); }
  if (!authenticatedApiBudget(req,res,res.locals.uid)) return;
  next();
});
const handler = (fn: (req:any)=>Promise<unknown>) => async (req:any,res:any) => {
  try { res.json(await fn(req)); }
  catch(error) { res.status(error instanceof RequestError ? error.status : 503).json({error:error instanceof RequestError ? error.message : "Draft storage unavailable."}); }
};
bookingDraftRouter.get("/",handler(async req => {
  const {db}=getFirebaseAdminServices();
  const ref=db.doc("bookingDrafts/"+req.res.locals.uid);
  return db.runTransaction(async tx => {
    const snap=await tx.get(ref);
    if (!snap.exists) return {draft:null};
    const profile=await tx.get(db.doc("users/"+req.res.locals.uid));
    if (profile.get("id")!==req.res.locals.uid || profile.get("role")!=="client" || !isActiveStatus(profile.get("activeStatus")) || profile.get("consentGiven")!==true || profile.get("consentWithdrawn")===true) fail(403,"An active client account is required.");
    const data=snap.data()!;
    const reservation=db.doc("bookingPublicReferences/"+data.publicReference);
    const index=await tx.get(reservation);
    if (index.get("bookingId")) {tx.delete(ref); return {draft:null};}
    if (draftExpired(data)) {
      tx.delete(ref); return {draft:null};
    }
    // Reservation and display use the effective deadline, so a legacy stored deadline
    // beyond the TTL is never shown as extra time.
    const effectiveExpiry=new Date(bookingDraftDeadline(data)).toISOString();
    if (!index.exists) tx.create(reservation,{createdAt:data.createdAt,expiresAt:effectiveExpiry});
    return {draft:{publicReference:data.publicReference,createdAt:data.createdAt,expiresAt:effectiveExpiry,revision:data.revision || 0,fields:data.fields}};
  });
}));
bookingDraftRouter.put("/",handler(async req => {
  validate(req.body);
  const uid=req.res.locals.uid, body=req.body;
  const {db}=getFirebaseAdminServices();
  const ref=db.doc("bookingDrafts/"+uid);
  const reservation=db.doc("bookingPublicReferences/"+body.publicReference);
  return db.runTransaction(async tx=>{
    const [snap,index,profile]=await Promise.all([tx.get(ref),tx.get(reservation),tx.get(db.doc("users/"+uid))]);
    if (!profile.exists || profile.get("id")!==uid || profile.get("role")!=="client" ||
        !isActiveStatus(profile.get("activeStatus")) || profile.get("consentGiven")!==true || profile.get("consentWithdrawn")===true) fail(403,"An active client account is required.");
    const old=snap.data(), now=Date.now();
    if (index.get("bookingId")) fail(409,"This draft has already continued to payment. Resume the booking.");
    if (old && old.publicReference===body.publicReference && draftExpired(old, now)) fail(410,"Draft expired. Start a fresh booking with a new reference.");
    if (old && !draftExpired(old, now) && old.publicReference!==body.publicReference) fail(409,"An active draft already exists. Reload to resume it.");
    const same=old?.publicReference===body.publicReference;
    if (index.exists && !same) fail(409,"Reference unavailable. Reload to register a new reference.");
    if ((same ? old!.revision || 0 : 0)!==body.revision) fail(409,"Draft changed in another tab. Reload before editing.");
    const createdAt=same ? old!.createdAt : new Date(now).toISOString();
    const expiresAt=new Date(Date.parse(createdAt)+BOOKING_DRAFT_TTL_MS).toISOString(), revision=body.revision+1;
    if (!index.exists) tx.create(reservation,{createdAt,expiresAt});
    tx.set(ref,{ownerUid:uid,publicReference:body.publicReference,createdAt,expiresAt,expireAt:Timestamp.fromMillis(Date.parse(expiresAt)),fields:body.fields,revision,updatedAt:new Date(now).toISOString()});
    return {publicReference:body.publicReference,createdAt,expiresAt,revision};
  }).catch(async error => {
    if (error instanceof RequestError && error.status === 410) await discardExpiredDraft(db, uid).catch(() => {});
    throw error;
  });
}));
// Payment conversion deletes the matching draft atomically. There is deliberately no
// unconditional DELETE endpoint that could erase a newer draft from another tab.
