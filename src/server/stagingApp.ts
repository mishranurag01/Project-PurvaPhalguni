import { API_SECURITY_HEADERS } from '../shared/browserSecurity';
import { messagesRouter } from './messages';
/** Dedicated surface: no prototype APIs, Vite, seeding, payment gateway or worker. */
import express from "express";
import { timingSafeEqual } from "node:crypto";
import { clientProfileRouter } from "./clientProfile";
import { studioRouter } from "./studio";
import { adminPublicRouter } from "./adminPublic";
import { bookingRequestsRouter } from "./bookingRequests";
import { bookingDraftRouter } from "./bookingDrafts";
import { publicAdminProjection } from "./adminPublicProjection";
import { readAdminResource } from "./adminResources";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { ApiRequestBudget, apiBudget } from "./apiRateLimit";
import { stagingRoute } from "../../deploy/staging/policy";

export function createStagingApp(token: string, origins: string[]) {
  const app = express();
  app.disable("x-powered-by");
  app.locals.apiRequestBudget = new ApiRequestBudget();
  // Do not trust forwarded IPs. Per-UID budgets remain independent; edge limits
  // must be configured by the owner before exposing more than the bounded pilot.
  app.use((_req, res, next) => {
    res.set({
      ...API_SECURITY_HEADERS,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    });
    next();
  });
  app.get("/healthz", (_req, res) =>
    res.json({
      status: "process-ready",
    }),
  );
  app.use((req, res, next) => {
    const supplied = Buffer.from(req.get("X-Staging-Proxy-Token") || "");
    const expected = Buffer.from(token);
    if (
      !expected.length ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected) ||
      !origins.includes(req.get("origin") || "")
    ) {
      res.status(403).json({ error: "Staging ingress denied." });
      return;
    }
    if (!stagingRoute(req.path, req.method)) {
      res.status(404).json({ error: "Endpoint unavailable." });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/studio", studioRouter);
  app.use("/api/client-profile", clientProfileRouter);
  app.use("/api/messages", messagesRouter);
  app.use(
    [
      "/api/administration-public",
      "/api/settings",
      "/api/services",
      "/api/bookings",
    ],
    apiBudget("public", (req) => req.ip || "unknown"),
  );
  app.use("/api/administration-public", adminPublicRouter);
  for (const key of ["settings", "services"] as const)
    app.get(`/api/${key}`, async (_req, res) => {
      if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
        res.status(503).json({ error: "Staging backend disabled." });
        return;
      }
      try {
        const record = await readAdminResource(
          getFirebaseAdminServices().db,
          key,
        );
        res.json({
          success: true,
          data: publicAdminProjection(key, record.value),
          timestamp: Date.now(),
        });
      } catch {
        res.status(503).json({ error: "Public projection unavailable." });
      }
    });
  // Draft routes must be mounted before the broader booking router. The edge
  // staging policy already permits GET/PUT /api/bookings/draft; without this
  // mount, every draft autosave receives a 404 and the client becomes blocked.
  app.use("/api/bookings/draft", bookingDraftRouter);
  app.use("/api/bookings", bookingRequestsRouter);
  app.use((_req, res) => {
    res.status(404).json({ error: "Endpoint unavailable." });
  });
  app.use(
    (
      error: { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status = [400, 413, 415].includes(error.status || 0)
        ? error.status!
        : 500;
      res.status(status).json({ error: "Request could not be processed." });
    },
  );
  return app;
}
