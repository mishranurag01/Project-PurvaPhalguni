import { validateBookingQuote, CatalogChangedError } from './bookingQuote';
import { ensurePublicReference } from "./payments/customerPayments";
import { customerPaymentsRouter } from "./payments/routes";
import { customerRefundsRouter } from "./payments/refunds/routes";
import { createReceiptOwnerRouter } from "./receiptServices";
import { createServiceAcceptanceRouter } from "./serviceAcceptance";
import { bookingDraftRouter, discardExpiredDraft } from "./bookingDrafts";
import { bookingDraftExpired } from "../shared/bookingDraft";
import {
  loadPaymentReceipt,
  paymentReceiptHtml,
  paymentReceiptPdf,
} from "./paymentReceipt";
import { authenticatedApiBudget } from "./apiRateLimit";
import { checkBookingRequestPolicy } from "./bookingRequestPolicy";
import { bookingDocumentForOwner, bookingDocumentPdf } from "./bookingDocument";
import { isActiveStatus } from "../shared/accountStatus";
import { nodeFirebaseIdentity } from "./firebaseIdentity";
/** Unpaid request intake only. Never establishes payment or availability. */
import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import type { BookingSession } from "../types/practice";
import { parsePublicServiceCatalog } from "../shared/publicServiceCatalog";
import { SERVICE_PRESENTATION } from "../services/serviceCatalog";
import {
  normalizeRequest,
  requestPrice,
  RequestError,
} from "./bookingValidation";

export const bookingRequestsRouter = Router();
bookingRequestsRouter.use("/draft", bookingDraftRouter);
bookingRequestsRouter.use(customerPaymentsRouter);
bookingRequestsRouter.use(customerRefundsRouter);
bookingRequestsRouter.use(createReceiptOwnerRouter());
bookingRequestsRouter.use(createServiceAcceptanceRouter());
bookingRequestsRouter.get("/:id/payment-receipt", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
    res.status(503).json({ error: "Receipts are unavailable." });
    return;
  }
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) {
    res.status(401).json({ error: "Client sign-in required." });
    return;
  }
  let uid: string;
  try {
    uid = (
      await nodeFirebaseIdentity(
        getFirebaseAdminServices().auth,
      ).verifyFreshIdentity(token)
    ).uid;
  } catch {
    res.status(401).json({ error: "Client sign-in could not be verified." });
    return;
  }
  if (!authenticatedApiBudget(req, res, uid)) return;
  try {
    if (!["pdf", "html"].includes(String(req.query.format || "pdf")))
      throw new RequestError(400, "Unsupported receipt format.");
    const receipt = await loadPaymentReceipt(
      getFirebaseAdminServices().db,
      uid,
      req.params.id,
    );
    res.setHeader("X-Purva-Receipt", "verified-v1");
    if (req.query.format === "html") {
      res.type("html").send(paymentReceiptHtml(receipt));
      return;
    }
    const pdf = await paymentReceiptPdf(receipt);
    res
      .type("application/pdf")
      .setHeader(
        "Content-Disposition",
        `attachment; filename="${receipt.number}.pdf"`,
      );
    res.send(pdf);
  } catch (error) {
    res.removeHeader("X-Purva-Receipt");
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Receipt generation is unavailable.",
    });
  }
});

bookingRequestsRouter.get("/:id/booking-document", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
    res.status(503).json({ error: "Booking documents are unavailable." });
    return;
  }
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) {
    res.status(401).json({ error: "Client sign-in required." });
    return;
  }
  let uid: string;
  try {
    uid = (
      await nodeFirebaseIdentity(
        getFirebaseAdminServices().auth,
      ).verifyFreshIdentity(token)
    ).uid;
  } catch {
    res.status(401).json({ error: "Client sign-in could not be verified." });
    return;
  }
  if (!authenticatedApiBudget(req, res, uid)) return;
  try {
    const result = await bookingDocumentForOwner(
      getFirebaseAdminServices().db,
      uid,
      req.params.id,
    );
    const pdf = await bookingDocumentPdf(result);
    res.setHeader("X-Purva-Document", result.kind + "-v1");
    res.setHeader(
      "X-Purva-Document-Number",
      String(result.document.documentNumber),
    );
    res
      .type("application/pdf")
      .setHeader(
        "Content-Disposition",
        `attachment; filename="${result.filename}"`,
      );
    res.send(pdf);
  } catch (error) {
    res.removeHeader("X-Purva-Document");
    res.removeHeader("X-Purva-Document-Number");
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Booking document generation is unavailable.",
    });
  }
});

bookingRequestsRouter.post("/", async (req, res, next) => {
  // All checkout and legacy semantics retain their original gate.
  if (req.body?.workflow !== "unpaid_request") {
    next();
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  if (process.env.STUDIO_BACKEND_ENABLED !== "true") {
    res.status(503).json({ error: "Consultation requests are not enabled." });
    return;
  }
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) {
    res.status(401).json({ error: "Sign in to submit a request." });
    return;
  }
  let uid: string;
  let email: string;
  try {
    const identity = await nodeFirebaseIdentity(
      getFirebaseAdminServices().auth,
    ).verifyFreshIdentity(token);
    uid = identity.uid;
    email = identity.email || "";
  } catch {
    res.status(401).json({ error: "Sign-in could not be verified." });
    return;
  }
  // Re-check authoritative Firebase account state; never trust client-side verification.
  try {
    const account = await getFirebaseAdminServices().auth.getUser(uid);
    if (!account.emailVerified) {
      res.status(403).json({
        error: "Verify your account email before submitting a booking request.",
      });
      return;
    }
  } catch (error) {
    if (res.headersSent) return;
    res
      .status(503)
      .json({ error: "Could not verify account email status. Please retry." });
    return;
  }
  if (!authenticatedApiBudget(req, res, uid)) return;
  try {
    const input = normalizeRequest(req.body);
    const { db } = getFirebaseAdminServices();
    // Optional trusted sole-practitioner configuration; never accept an identity from this client.
    const solePractitionerId = process.env.BOOKING_SOLE_PRACTITIONER_ID || "";
    if (
      solePractitionerId &&
      !/^[a-zA-Z0-9_-]{1,128}$/.test(solePractitionerId)
    ) {
      throw new RequestError(
        503,
        "Practitioner configuration requires administrator review.",
      );
    }
    const {priceAcknowledgement:_priceAcknowledgement,...digestInput}=input;
    const digest = createHash("sha256")
      .update(JSON.stringify(digestInput))
      .digest("hex");
    const id =
      "request-" +
      createHash("sha256")
        .update(uid + ":" + input.idempotencyKey)
        .digest("hex");
    // Customer-facing identifier; internal SHA-256 document ID remains unchanged.
    const year = new Date().getUTCFullYear().toString().slice(-2);
    const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const randomPart = Array.from(randomBytes(8), byte => alphabet[byte & 31]).join("");
    const publicReference = input.publicReference || `PF${year}-${randomPart}`;
    const publicReferenceRef = db.doc("bookingPublicReferences/" + publicReference);
    const bookingRef = db.collection("bookings").doc(id);
    const keyRef = db.doc("bookingRequestKeys/" + id);
    const result = await db.runTransaction(async (tx) => {
      const [profile, previous, catalog, key, solePractitioner, reservedReference, draft] =
        await Promise.all([
          tx.get(db.collection("users").doc(uid)),
          tx.get(bookingRef),
          tx.get(db.doc("publicCatalog/vision")),
          tx.get(keyRef),
          solePractitionerId
            ? tx.get(db.doc("users/" + solePractitionerId))
            : Promise.resolve(null),
          tx.get(publicReferenceRef),
          tx.get(db.doc("bookingDrafts/" + uid)),
        ]);
      if (
        !profile.exists ||
        profile.get("id") !== uid ||
        profile.get("role") !== "client" ||
        profile.get("consentGiven") !== true ||
        profile.get("consentWithdrawn") === true ||
        !isActiveStatus(profile.get("activeStatus"))
      ) {
        throw new RequestError(403, "An active client account is required.");
      }
      if (key.exists) {
        if (key.get("digest") !== digest)
          throw new RequestError(
            409,
            "This submission key was already used for different details.",
          );
        const original = await tx.get(
          db.doc("bookings/" + key.get("bookingId")),
        );
        if (!original.exists || original.get("clientId") !== uid)
          throw new RequestError(409, "Original booking unavailable.");
        return {
          booking: { ...original.data(), id: original.id } as BookingSession,
          replay: true,
        };
      }
      if (previous.exists) {
        if (
          previous.get("clientId") !== uid ||
          previous.get("requestDigest") !== digest
        )
          throw new RequestError(
            409,
            "This submission key was already used for different details.",
          );
        return {
          booking: { ...previous.data(), id } as BookingSession,
          replay: true,
        };
      }
      // A reference is also the conversion key: concurrent tabs cannot create
      // two bookings from one registered draft, even with different request keys.
      if (reservedReference.get("bookingId")) {
        const original = await tx.get(db.doc("bookings/" + reservedReference.get("bookingId")));
        if (!original.exists || original.get("clientId") !== uid)
          throw new RequestError(409, "Booking reference unavailable.");
        tx.create(keyRef, { digest, bookingId: original.id });
        return { booking: { ...original.data(), id: original.id } as BookingSession, replay: true };
      }
      if (input.publicReference) {
        const stored = draft.data() as
          | { createdAt?: unknown; expiresAt?: unknown; ownerUid?: unknown; fields?: Record<string, unknown> }
          | undefined;
        // Conversion applies the same immutable 10-minute TTL as the draft API, so a
        // legacy draft carrying a longer stored deadline still dies at creation + TTL.
        if (!draft.exists || draft.get("publicReference") !== publicReference ||
            (typeof stored?.ownerUid === "string" && stored.ownerUid !== uid) ||
            bookingDraftExpired(stored))
          throw new RequestError(410, "Draft expired or unavailable. Start a fresh booking and submit again.");
        const fields = stored?.fields || {};
        const channel = input.communicationChannel || "";
        if ((fields.serviceId && fields.serviceId !== input.serviceId) ||
            (fields.consultationMode && (fields.consultationMode !== input.consultationMode ||
              (fields.communicationChannel || "") !== channel)))
          throw new RequestError(409, "Draft details changed. Save the latest consultation details before continuing to payment.");
        if ((draft.get("revision") || 0) !== input.draftRevision)
          throw new RequestError(409,"Draft changed in another tab. Reload before continuing to payment.");
      }
      const policy = await checkBookingRequestPolicy(
        db,
        tx,
        uid,
        input,
        Date.now(),
      );
      if (policy.replay) {
        if (input.publicReference && (policy.replay as BookingSession & {publicReference?: string}).publicReference !== input.publicReference)
          throw new RequestError(409,"An equivalent booking already exists. Resume it from your saved bookings.");
        tx.create(keyRef, { digest, bookingId: policy.replay.id });
        return { booking: policy.replay as BookingSession, replay: true };
      }
      if (Date.parse(input.requestedStartAt) <= Date.now())
        throw new RequestError(400, "Choose a future date/time preference.");
      let catalogServices: ReturnType<typeof parsePublicServiceCatalog>["services"];
      try {
        if (!catalog.exists) throw new Error("Missing public catalog.");
        // Normalize legacy publications before validation. Older rows can omit
        // non-financial fields such as code/name/duration; only fixed presentation
        // metadata is restored. Persisted price and availability remain mandatory.
        catalogServices = parsePublicServiceCatalog(catalog.data(), SERVICE_PRESENTATION).services;
      } catch {
        throw new RequestError(503, "Published service catalog is unavailable. Ask the administrator to review it.");
      }
      const service = validateBookingQuote(input, catalogServices);
      if (
        solePractitionerId &&
        (!solePractitioner?.exists ||
          solePractitioner.get("role") !== "affiliate" ||
          solePractitioner.get("name") !== "Anurag Mishra" ||
          !isActiveStatus(solePractitioner.get("activeStatus")))
      ) {
        throw new RequestError(
          503,
          "Practitioner configuration requires administrator review.",
        );
      }
      if (reservedReference.exists && !input.publicReference) throw new RequestError(409, "Booking reference collision. Retry with the same submission key.");
      const now = new Date().toISOString();
      const booking: BookingSession & { publicReference: string } = {
        id,
        publicReference,
        clientId: uid,
        clientName: input.clientName,
        clientEmail: email,
        practitionerPreference: input.practitionerPreference,
        consultationMode: input.consultationMode,
        ...(input.communicationChannel ? { communicationChannel: input.communicationChannel } : {}),
        clientPhone: input.clientPhone,
        whatsappConsent: input.whatsappConsent,
        whatsappConsentAt: input.whatsappConsent ? now : null,
        affiliateId: solePractitionerId || "unassigned",
        affiliateName: solePractitionerId
          ? "Anurag Mishra"
          : "Pending assignment",
        serviceId: input.serviceId,
        serviceCode: service.code,
        serviceName: service.name,
        serviceDescription: String(catalogServices.find((s: any) => s.id === input.serviceId)?.fullDesc || catalogServices.find((s: any) => s.id === input.serviceId)?.shortDesc || "").slice(0, 1000),
        date: input.date,
        timeSlot: input.time,
        requestedStartAt: input.requestedStartAt,
        appointmentTimezone: input.timezone,
        status: "pending_verification",
        paymentStatus: "pending",
        // Marks the trusted payment path; legacy bookings without it were paid via UPI reconciliation.
        paymentChannel: "gateway",
        amount: service.amount,
        currency: "INR",
        version: 1,
        pricingSnapshot: {
          amount: service.amount,
          currency: "INR",
          activeTier: service.activeTier,
          source: "publicCatalog/vision",
          recordedAt: now,
        },
        clientIntention: input.clientIntention,
        birthDetailsSnapshot: input.birthDetails,
        consentSnapshot: {
          agreedAt: now,
          version: input.consentVersion,
          disclaimerAcknowledged: true,
        },
        createdAt: now,
      };
      tx.set(publicReferenceRef, { bookingId: id, createdAt: now });
      if (draft.get("publicReference") === publicReference) tx.delete(draft.ref);
      tx.create(keyRef, { digest, bookingId: id });
      tx.set(policy.budget, { lastCreatedAt: now });
      tx.create(bookingRef, {
        ...booking,
        paymentInitiatedAt: now,
        paymentExpiresAt: new Date(Date.parse(now) + 30 * 86400000).toISOString(),
        requestDigest: digest,
        requestEquivalentDigest: policy.digest,
        requestSlotDigest: policy.slotDigest,
      });
      tx.create(db.collection("bookingEvents").doc(id + "-created"), {
        bookingId: id,
        actorUid: uid,
        source: "unpaid_request",
        createdAt: now,
        previousStatus: null,
        newStatus: "pending_verification",
      });
      tx.create(db.collection("adminNotifications").doc(id + "-created"), {
        bookingId: id,
        kind: "booking_requested",
        title: "Consultation request received",
        body: "Review the request in Studio. Appointment and payment are pending.",
        createdAt: now,
        readBy: [],
      });
      return { booking, replay: false };
    }).catch(async (error: unknown) => {
      // An expired draft is never converted; drop it right away so the client's next
      // attempt registers a fresh draft instead of rediscovering stale state.
      if (error instanceof RequestError && error.status === 410)
        await discardExpiredDraft(db, uid).catch(() => {});
      throw error;
    });
    // Never return internal request digest, birth details or consultation intentions.
    const b = result.booking as BookingSession & { publicReference?: string };
    if (!b.publicReference) {
      await ensurePublicReference(db, uid, b.id);
      b.publicReference = (await db.doc("bookings/" + b.id).get()).get("publicReference");
    }
    res.status(result.replay ? 200 : 201).json({
      id: b.id,
      publicReference: (b as BookingSession & { publicReference?: string }).publicReference || undefined,
      status: b.status,
      paymentStatus: b.paymentStatus,
      amount: b.amount,
      currency: b.currency,
      serviceName: b.serviceName,
      date: b.date,
      timeSlot: b.timeSlot,
      appointmentTimezone: b.appointmentTimezone,
      createdAt: b.createdAt,
      message:
        "Request received. No appointment is confirmed and no payment was collected.",
    });
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Request could not be recorded. Retry with the same submission key.",
      ...(error instanceof CatalogChangedError ? {code:"catalog_changed"} : {}),
    });
  }
});
