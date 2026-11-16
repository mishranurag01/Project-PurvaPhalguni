import { Router } from "express";
import { Timestamp } from "firebase-admin/firestore";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { nodeFirebaseIdentity } from "./firebaseIdentity";
import { authenticatedApiBudget, apiBudget } from "./apiRateLimit";
import { RequestError } from "./bookingValidation";

export const bookingDraftRouter = Router();
const DAY = 86_400_000;
const referencePattern = /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/;
const allowed = ["serviceId","name","phone","date","time","birthDate","birthTime","birthplace","birthLocation","intention","whatsappConsent","consent","nonMedical","step"];
const validReference = (value: unknown): value is string => typeof value === "string" && referencePattern.test(value);
const fail = (status: number, message: string): never => { throw new RequestError(status, message); };
bookingDraftRouter.use(apiBudget("ip", req => req.ip || "unknown"), async (req,res,next) => {
  res.setHeader("Cache-Control","private, no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") return res.status(503).json({error:"Booking drafts unavailable."});
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) return res.status(401).json({error:"Sign in to save your draft."});
  try {
    res.locals.uid = (await nodeFirebaseIdentity(getFirebaseAdminServices().auth).verifyFreshIdentity(token)).uid;
  } catch { return res.status(401).json({error:"Sign-in expired."}); }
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
  const snap=await ref.get();
  if (!snap.exists) return {draft:null};
  const data=snap.data()!;
  if (Date.parse(data.expiresAt) <= Date.now()) { await ref.delete(); return {draft:null}; }
  return {draft:{publicReference:data.publicReference,createdAt:data.createdAt,expiresAt:data.expiresAt,fields:data.fields}};
}));
bookingDraftRouter.put("/",handler(async req => {
  const uid=req.res.locals.uid;
  const body=req.body;
  if (!body || typeof body !== "object" || Array.isArray(body) || !validReference(body.publicReference) || !body.fields || typeof body.fields !== "object" || Array.isArray(body.fields) || Object.keys(body).some(k=>!["publicReference","fields"].includes(k)) || Object.keys(body.fields).some(k=>!allowed.includes(k)) || JSON.stringify(body).length>6000) fail(400,"Invalid draft.");
  const {db}=getFirebaseAdminServices();
  const ref=db.doc("bookingDrafts/"+uid);
  return db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    const old=snap.data();
    const now=Date.now();
    if (old && Date.parse(old.expiresAt)>now && old.publicReference!==body.publicReference) fail(409,"An active draft already exists. Resume it instead.");
    const createdAt=old && Date.parse(old.expiresAt)>now ? old.createdAt : new Date(now).toISOString();
    const expiresAt=new Date(Date.parse(createdAt)+DAY).toISOString();
    const fields=JSON.parse(JSON.stringify(body.fields));
    tx.set(ref,{ownerUid:uid,publicReference:body.publicReference,createdAt,expiresAt,expireAt:Timestamp.fromMillis(Date.parse(expiresAt)),fields,updatedAt:new Date(now).toISOString()});
    return {publicReference:body.publicReference,createdAt,expiresAt};
  });
}));
bookingDraftRouter.delete("/",handler(async req=>{
  const ref=getFirebaseAdminServices().db.doc("bookingDrafts/"+req.res.locals.uid);
  await ref.delete();
  return {deleted:true};
}));
