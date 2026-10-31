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
      settings: settings.value,
      services: services.value,
      reviews: reviews.value
        .filter((r: any) => r.isApproved && !r.hasMedicalClaims)
        .map((r: any) => ({
          id: r.id,
          clientName: r.clientName,
          rating: r.rating,
          quote: r.quote,
          serviceUsed: r.serviceUsed,
          order: r.order,
          date: r.date,
          isApproved: true,
          hasMedicalClaims: false,
        })),
    });
  } catch {
    res.status(503).json({ error: "Public administration data unavailable." });
  }
});
