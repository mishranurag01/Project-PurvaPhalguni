import { publicAdminProjection } from './adminPublicProjection';
import { Router } from "express";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { readAdminResource } from "./adminResources";
export const adminPublicRouter = Router();
adminPublicRouter.get("/", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
    res.status(503).json({ error: "Backend unavailable." });
    return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    const [settings, services, reviews] = await Promise.all(
      ["settings", "services", "reviews"].map((key) =>
        readAdminResource(db, key as "settings" | "services" | "reviews"),
      ),
    );
    res.json({
      settings: publicAdminProjection('settings', settings.value),
      services: publicAdminProjection('services', services.value),
      reviews: publicAdminProjection('reviews', reviews.value),
    });
  } catch {
    res.status(503).json({ error: "Public administration data unavailable." });
  }
});
