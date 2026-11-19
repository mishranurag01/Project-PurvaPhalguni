import { Router } from "express";
import { getFirebaseAdminServices } from "../../firebaseAdmin";
import { nodeFirebaseIdentity } from "../../firebaseIdentity";
import { authenticatedApiBudget, apiBudget } from "../../apiRateLimit";
import { RequestError } from "../../bookingValidation";
import {
  canonicalPaymentBooking,
  customerPayment,
  listCustomerPaymentBookings,
  submitCustomerClaim,
} from "./customerPayments";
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
customerPaymentsRouter.post(
  "/:id/payment/initiate",
  handle(async (req, uid) => {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length
    )
      throw new RequestError(400, "No client payment parameters are accepted.");
    return customerPayment(
      getFirebaseAdminServices().db,
      uid,
      await canonicalPaymentBooking(
        getFirebaseAdminServices().db,
        req.params.id,
      ),
      true,
    );
  }),
);
customerPaymentsRouter.post(
  "/:id/payment/claim",
  handle(async (req, uid) => {
    const id = await canonicalPaymentBooking(
      getFirebaseAdminServices().db,
      req.params.id,
    );
    await submitCustomerClaim(getFirebaseAdminServices().db, uid, id, req.body);
    return customerPayment(getFirebaseAdminServices().db, uid, id);
  }),
);
