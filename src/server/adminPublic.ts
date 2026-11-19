import { publicAdminProjection } from './adminPublicProjection';
import { Router } from "express";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { readAdminResource } from "./adminResources";
export const adminPublicRouter = Router();
adminPublicRouter.get("/", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
    res.status(503).json({ error: "Backend unavailable." });
    return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    const keys=req.query.resources===undefined ? ['settings','services','reviews'] :
      typeof req.query.resources==='string' ? req.query.resources.split(',') : [];
    if(!keys.length || new Set(keys).size!==keys.length || keys.some(key=>!['settings','services','reviews'].includes(key))) {
      res.status(400).json({error:'Provide distinct public resource names.'});return;
    }
    const entries=await Promise.all(keys.map(async key=>{
      const resource=key as 'settings'|'services'|'reviews';
      const data=await readAdminResource(db,resource);
      return [resource,publicAdminProjection(resource,data.value)];
    }));
    res.json(Object.fromEntries(entries));
  } catch {
    res.status(503).json({ error: "Public administration data unavailable." });
  }
});
