import { Router } from "express";
import { getFirebaseAdminServices } from "../firebaseAdmin";
import { nodeFirebaseIdentity } from "../firebaseIdentity";
import { authenticatedApiBudget, apiBudget } from "../apiRateLimit";
import { RequestError } from "../bookingValidation";
import {
  canonicalPaymentBooking,
  customerPayment,
  listCustomerPaymentBookings,
} from "./customerPayments";
/**
 * Client payment endpoints are read-only: payment state is written only by
 * trusted server-side verification, so no request can record a payment
 * reference, mark a booking paid, or start a manual UPI attempt.
 */
export const customerPaymentsRouter = Router();
customerPaymentsRouter.use(
  ["/payment-requests", "/:id/payment"],
  apiBudget("ip", (req) => req.ip || "unknown"),
  async (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
      res.status(503).json({ error: "Booking payments are unavailable." });
      return;
    }
    const token = /^Bearer ([^\s]+)$/i.exec(
      req.headers.authorization || "",
    )?.[1];
    if (!token) {
      res.status(401).json({ error: "Client sign-in required." });
      return;
    }
    try {
      res.locals.paymentUid = (
        await nodeFirebaseIdentity(
          getFirebaseAdminServices().auth,
        ).verifyFreshIdentity(token)
      ).uid;
    } catch {
      res.status(401).json({ error: "Sign-in could not be verified." });
      return;
    }
    if (!authenticatedApiBudget(req, res, res.locals.paymentUid)) return;
    next();
  },
);
const handle =
  (operation: (req: any, uid: string) => Promise<unknown>) =>
  async (req: any, res: any) => {
    try {
      res.json(await operation(req, res.locals.paymentUid));
    } catch (error) {
      res.status(error instanceof RequestError ? error.status : 503).json({
        error:
          error instanceof RequestError
            ? error.message
            : "Payment status is temporarily unavailable. Retry safely with the same booking reference.",
      });
    }
  };
customerPaymentsRouter.get(
  "/payment-requests",
  handle((_req, uid) =>
    listCustomerPaymentBookings(getFirebaseAdminServices().db, uid),
  ),
);
customerPaymentsRouter.get(
  "/:id/payment",
  handle(async (req, uid) =>
    customerPayment(
      getFirebaseAdminServices().db,
      uid,
      await canonicalPaymentBooking(
        getFirebaseAdminServices().db,
        req.params.id,
      ),
    ),
  ),
);
/** Retired submission routes answer honestly instead of silently accepting a reference. */
customerPaymentsRouter.post(["/:id/payment/initiate", "/:id/payment/claim"], (_req, res) => {
  res.status(410).json({
    error:
      "Submitting a UPI or transaction reference is no longer supported. Payment is confirmed only by the payment provider's server-side verification.",
  });
});
