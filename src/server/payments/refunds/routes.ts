import { Router, type RequestHandler } from "express";
import { getFirebaseAdminServices } from "../../firebaseAdmin";
import { nodeFirebaseIdentity } from "../../firebaseIdentity";
import { authenticatedApiBudget, apiBudget } from "../../apiRateLimit";
import { RequestError } from "../../bookingValidation";
import {
  cancelRefund,
  customerRefundView,
  requestRefund,
  validRefundRequest,
} from "./service";

/**
 * Client refund endpoints, scoped to the signed-in owner. Reading another
 * client's booking or refund returns 404, never 403, so existence is not leaked.
 *
 * The guards are attached per route: this router is mounted beside the public
 * booking routes, so a router-level middleware would also run for booking
 * creation and booking reads.
 */
export const customerRefundsRouter = Router();

const ipGuard = apiBudget("ip", (req) => req.ip || "unknown");

const authorize: RequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
    res.status(503).json({ error: "Refunds are unavailable." });
    return;
  }
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) {
    res.status(401).json({ error: "Client sign-in required." });
    return;
  }
  let uid: string;
  try {
    uid = (await nodeFirebaseIdentity(getFirebaseAdminServices().auth).verifyFreshIdentity(token)).uid;
  } catch {
    res.status(401).json({ error: "Client sign-in could not be verified." });
    return;
  }
  res.locals.uid = uid;
  if (!authenticatedApiBudget(req, res, uid)) return;
  next();
};

customerRefundsRouter.get("/:id/refund", ipGuard, authorize, async (req, res) => {
  try {
    const { db } = getFirebaseAdminServices();
    res.json(await customerRefundView(db, String(res.locals.uid), String(req.params.id)));
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 500;
    res.status(status).json({
      error: error instanceof RequestError ? error.message : "Refund status is unavailable.",
    });
  }
});

customerRefundsRouter.post("/:id/refunds", ipGuard, authorize, async (req, res) => {
  try {
    if (!validRefundRequest(req.body))
      throw new RequestError(400, "Provide an amount, a reason and an operation ID.");
    const { db } = getFirebaseAdminServices();
    const result = await requestRefund(db, String(res.locals.uid), String(req.params.id), req.body);
    res.status(result.replay ? 200 : 201).json(result);
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 500;
    res.status(status).json({
      error: error instanceof RequestError ? error.message : "The refund request could not be saved.",
    });
  }
});

customerRefundsRouter.post("/:id/refunds/:refundId/cancel", ipGuard, authorize, async (req, res) => {
  try {
    const { db } = getFirebaseAdminServices();
    res.json(
      await cancelRefund(db, String(res.locals.uid), String(req.params.id), String(req.params.refundId)),
    );
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 500;
    res.status(status).json({
      error: error instanceof RequestError ? error.message : "The refund request could not be withdrawn.",
    });
  }
});
