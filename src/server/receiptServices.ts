import { receiptEnvironmentValue, receiptSigningEnabled } from './receiptEnvironment';
import { Router, type Request, type Response } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { createReceiptFirestoreAdapter, createReceiptVerificationReader } from "../../packages/receipts/receipt-firestore-adapter.mjs";
import { receiptEligibility } from "../../packages/receipts/receipt-contracts.mjs";
import { receiptIssueAuthoritative } from "../../packages/receipts/receipt-authoritative-adapter.mjs";
import { receiptRenderPdf } from "../../packages/receipts/receipt-pdf-renderer.mjs";
import { receiptVerifyPdfIntegrity } from "../../packages/receipts/receipt-pdf-integrity.mjs";
import { assertBankEvidence } from "./manualReconciliation";
import { nodeFirebaseIdentity } from "./firebaseIdentity";
import { authenticatedApiBudget } from "./apiRateLimit";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { isActiveStatus } from "../shared/accountStatus";
import { isPublicBookingReference } from "../shared/bookingPayment";
import { readServiceDecisionAudit } from "./serviceAcceptance";
import { createReceiptSigningService } from "./receiptSigningService";
import { enforceReceiptLimit, createFirestoreReceiptLimitStore } from "./receiptRateLimit";
import { createHash } from 'node:crypto';
import { trustedClientIp } from './receiptRateLimit';

type ReceiptAdapter = {
  getAuthoritativeBooking: (reference: string) => Promise<any | null>;
  getOrCreateIssuance: (candidate: { record: any; verificationToken: string }) => Promise<any>;
  getIssuanceForRendering: (reference: string) => Promise<any | null>;
  findIssuanceByTokenHash: (hash: string) => Promise<any | null>;
  setAcknowledgementStatus: (reference: string, status: string, audit: any) => Promise<any | null>;
};
type IssueResult = { status: string; pdf?: Buffer };
type IssueHandler = (reference: string) => Promise<IssueResult>;
type Services = { db: Firestore; auth: Auth };

const privateNoStore = (res: Response) => res.setHeader("Cache-Control", "private, no-store");
const unavailableControls = [
  "managed_signing_key_not_configured",
  "managed_token_protection_not_configured",
  "distributed_rate_limit_not_configured",
  "public_disclosure_policy_not_approved",
  "production_issuance_not_approved",
];

/**
 * Builds the application evidence adapter without inventing acceptance, ledger, tax,
 * or key-protection facts. This instance can report payment evidence, but cannot
 * produce an issueable booking while the acceptance and ledger resolvers return null.
 */
export function createReceiptStatusAdapter(db: Firestore): ReceiptAdapter {
  const acceptanceFromAudit = async ({ booking, bookingId }: { booking: Record<string, any>; bookingId: string }) => {
    const decision = await readServiceDecisionAudit(db, { ...booking, id: bookingId });
    return decision?.status === "accepted" ? decision.decidedAt : null;
  };
  const ledgerDateFromBankEvidence = async ({ bankEvidence }: { bankEvidence?: Record<string, any> }) => {
    const value = bankEvidence?.ledgerDate;
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : null;
  };
  const receiptFromEvidence = (bookingId: string, booking: Record<string, any>, claim: Record<string, any> | undefined, bank: Record<string, any> | undefined) => {
    const verification = booking.paymentVerification;
    assertBankEvidence(bank, claim || {}, bookingId);
    if (booking.paymentStatus !== "paid" || verification?.method !== "manual_upi_reconciled" ||
        !claim || claim.status !== "reconciled" || claim.bankTransactionId !== verification.bankTransactionId ||
        bank?.matchedBookingId !== bookingId || !Number.isSafeInteger(booking.amount) || booking.amount <= 0 ||
        booking.currency !== "INR" || claim.amountPaise !== booking.amount * 100 ||
        typeof booking.clientName !== "string" || !booking.clientName.trim() || typeof booking.clientEmail !== "string" ||
        typeof booking.serviceName !== "string" || typeof verification.verifiedAt !== "string" || !Number.isFinite(Date.parse(verification.verifiedAt)))
      throw new Error("Verified payment acknowledgement evidence is incomplete");
    return { customer: booking.clientName, service: booking.serviceName, method: "UPI", transactionReference: claim.reference };
  };
  const unavailableKeyProtection = async (): Promise<never> => {
    throw new Error("Receipt managed token protection is not configured");
  };
  const createAdapter = createReceiptFirestoreAdapter as unknown as (options: Record<string, unknown>) => ReceiptAdapter;
  return createAdapter({
    db,
    assertBankEvidence,
    receiptFromEvidence: receiptFromEvidence,
    resolveServiceAcceptance: acceptanceFromAudit,
    resolveLedgerDate: ledgerDateFromBankEvidence,
    // Existing booking prices contain no separate tax charge. Preserve the
    // paid amount as the subtotal and add no GST or other charge.
    resolveTaxBreakdown: ({ amountMinor }: { amountMinor: number }) => ({ subtotalMinor: amountMinor, discountMinor: 0, taxMinor: 0 }),
    protectToken: unavailableKeyProtection,
    recoverToken: unavailableKeyProtection,
  });
}

/**
 * Issue only when a host explicitly supplies a managed signer, signer identity
 * verifier, and approved HTTPS verification origin. The signed PDF is prepared
 * and integrity checked before the Firestore adapter commits its issuance/token
 * records. The default route supplies none of these controls.
 */
export function createReceiptIssuanceService({
  adapter,
  verificationOrigin,
  signPdf,
  verifySignerIdentity,
}: {
  adapter: ReceiptAdapter;
  verificationOrigin: string;
  signPdf: (unsignedPdf: Buffer) => Promise<Buffer>;
  verifySignerIdentity: (signedPdf: Buffer) => Promise<boolean>;
}): IssueHandler {
  const origin = new URL(verificationOrigin);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash)
    throw new TypeError("Receipt verification origin must be an approved HTTPS origin");
  if (typeof signPdf !== "function" || typeof verifySignerIdentity !== "function")
    throw new TypeError("Managed signing and signer identity verification are required");

  return async (reference) => {
    const issueAuthoritative = receiptIssueAuthoritative as unknown as (
      adapter: ReceiptAdapter,
      reference: string,
      options: { prepare: (record: any, token: string) => Promise<Buffer> },
    ) => Promise<{ status: string; artifact?: unknown }>;
    const result = await issueAuthoritative(adapter, reference, {
      prepare: async (record: any, token: string) => {
        const url = new URL("/verify", origin);
        url.searchParams.set("token", token);
        const unsigned = await receiptRenderPdf(record.booking, {
          verificationUrl: url.toString(),
          issueDate: record.issuedAt,
          sign: true,
        });
        const signed = Buffer.from(await signPdf(unsigned));
        await receiptVerifyPdfIntegrity(signed);
        if (await verifySignerIdentity(signed) !== true)
          throw new Error("Receipt signer identity is not trusted");
        return signed;
      },
    });
    return {
      status: result.status,
      ...(result.status === "ISSUED" && Buffer.isBuffer(result.artifact)
        ? { pdf: result.artifact }
        : {}),
    };
  };
}

export function createReceiptOwnerRouter(options: {
  getServices?: () => Services;
  createStatusAdapter?: (db: Firestore) => ReceiptAdapter;
  issuanceEnabled?: boolean;
  issue?: IssueHandler;
} = {}) {
  const router = Router();
  const getServices = options.getServices || getFirebaseAdminServices;
  const statusAdapter = options.createStatusAdapter || createReceiptStatusAdapter;
  let runtime: ReturnType<typeof createReceiptSigningService> | null = null;
  function configuredRuntime(db: Firestore) {
    if (options.issue && options.issuanceEnabled) return { issue: options.issue };
    try {
      if (!receiptSigningEnabled()) return null;
      return runtime || (runtime = createReceiptSigningService(db));
    } catch { return null; }
  }

  async function authorizeOwner(req: Request, res: Response) {
    privateNoStore(res);
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "")?.[1];
    if (!token) {
      res.status(401).json({ error: "Client sign-in required." });
      return null;
    }
    let uid: string;
    let services: Services;
    try {
      services = getServices();
      uid = (await nodeFirebaseIdentity(services.auth).verifyFreshIdentity(token)).uid;
    } catch {
      res.status(401).json({ error: "Client sign-in could not be verified." });
      return null;
    }
    if (!authenticatedApiBudget(req, res, uid)) return null;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(req.params.id || "")) {
      res.status(404).json({ error: "Acknowledgement unavailable." });
      return null;
    }
    try {
      const owned = await services.db.runTransaction(async (tx) => {
        const [booking, profile] = await Promise.all([
          tx.get(services.db.doc("bookings/" + req.params.id)),
          tx.get(services.db.doc("users/" + uid)),
        ]);
        if (!booking.exists || booking.get("clientId") !== uid || !profile.exists ||
            profile.get("id") !== uid || profile.get("role") !== "client" ||
            !isActiveStatus(profile.get("activeStatus"))) return null;
        return booking.data();
      });
      if (!owned) {
        res.status(404).json({ error: "Acknowledgement unavailable." });
        return null;
      }
      return { services, booking: owned as Record<string, any>, bookingId: req.params.id, uid };
    } catch {
      res.status(503).json({ error: "Acknowledgement status is unavailable." });
      return null;
    }
  }

  async function ownedPublicReference(owner: { services: Services; booking: Record<string, any>; bookingId: string }) {
    const reference = owner.booking.publicReference;
    if (!isPublicBookingReference(reference)) return null;
    try {
      const mapping = await owner.services.db.doc(`bookingPublicReferences/${reference}`).get();
      return mapping.exists && mapping.get("bookingId") === owner.bookingId ? reference : null;
    } catch { return null; }
  }

  router.get("/:id/receipt/status", async (req, res) => {
    const owner = await authorizeOwner(req, res);
    if (!owner) return;
    let auditedDecision: Awaited<ReturnType<typeof readServiceDecisionAudit>> = null;
    try { auditedDecision = await readServiceDecisionAudit(owner.services.db, { ...owner.booking, id: owner.bookingId }); }
    catch { /* Missing audit evidence keeps approval pending in this projection. */ }
    const reference = await ownedPublicReference(owner);
    if (!reference) {
      res.status(200).json({ enabled: false, status: "disabled", blockers: ["authoritative_reference_unavailable", ...unavailableControls],
        booking: statusSummary(owner.booking, false, auditedDecision?.status || null) });
      return;
    }
    try {
      const adapter = statusAdapter(owner.services.db);
      const booking = await adapter.getAuthoritativeBooking(reference);
      const blockers = [...unavailableControls];
      let eligibility = "PAYMENT_UNDER_REVIEW";
      if (!booking || booking.payment?.status !== "VERIFIED") {
        blockers.unshift("payment_evidence_unverified");
      } else {
        eligibility = receiptEligibility(booking);
        if (booking.service?.status !== "ACCEPTED") blockers.unshift("service_acceptance_not_recorded");
        if (!booking.payment?.ledgerDate) blockers.unshift("ledger_date_not_recorded");
      }
      if (booking?.payment?.status !== "VERIFIED" && !blockers.includes("service_acceptance_not_recorded") && owner.booking.serviceAcceptance?.status !== "accepted") blockers.push("service_acceptance_not_recorded");
      const payment = booking?.payment?.status === "VERIFIED" ? "verified" : "pending_verification";
      const summary = {
        approval: auditedDecision?.status || "pending",
        payment: payment === "verified" ? "verified" : owner.booking.paymentStatus === "not_required" ? "not_required" : payment,
        completion: owner.booking.status === "completed" ? "completed" : "not_completed",
      };
      const configured = configuredRuntime(owner.services.db);
      const ready = eligibility === 'ELIGIBLE' && !!configured;
      res.status(200).json({ enabled: ready, status: ready ? 'eligible' : 'disabled', eligibility, blockers: ready ? [] : blockers, booking: summary });
    } catch {
      res.status(200).json({ enabled: false, status: "disabled", blockers: ["authoritative_status_unavailable", ...unavailableControls],
        booking: statusSummary(owner.booking, false, auditedDecision?.status || null) });
    }
  });

  router.post("/:id/receipt/issuance", async (req, res) => {
    const owner = await authorizeOwner(req, res);
    if (!owner) return;
    if (req.body !== undefined && (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length)) {
      res.status(400).json({ error: "This endpoint does not accept client-supplied acknowledgement data." });
      return;
    }
    // No production issuance runtime is configured. This handler is
    // injectable for isolated tests and future approved key/policy adapters.
    const reference = await ownedPublicReference(owner);
    const active = configuredRuntime(owner.services.db);
    if (!active || !reference) {
      res.status(503).json({ enabled: false, status: "disabled" });
      return;
    }
    try {
      const limiterKey = receiptEnvironmentValue(process.env, 'RECEIPT_RATE_LIMIT_HMAC_KEY');
      if (!limiterKey) throw new Error('limiter unavailable');
      if (!await enforceReceiptLimit(createFirestoreReceiptLimitStore(owner.services.db, limiterKey), 'pdf', `${owner.uid}:${owner.bookingId}`, res)) return;
    } catch { res.setHeader('Cache-Control','no-store').status(503).json({error:'Acknowledgement is temporarily unavailable.'}); return; }
    try {
      const issued = await active.issue(reference);
      if (issued.status !== "ISSUED" || !Buffer.isBuffer(issued.pdf)) {
        res.status(409).json({ enabled: false, status: issued.status });
        return;
      }
      res.setHeader("X-Purva-Acknowledgement", "issued-v1");
      res.type("application/pdf").setHeader("Content-Disposition", "attachment; filename=purvaphalguni-acknowledgement.pdf");
      res.send(issued.pdf);
    } catch {
      res.status(503).json({ enabled: false, status: "disabled" });
    }
  });

  return router;
}

/** Public QR lookup. Reads the stored token-hash index through the read-only
 * verification reader and returns its allowlisted projection only.
 */
export function createReceiptVerificationService() {
  const router = Router();
  router.get('/verify', async (req, res) => {
    res.setHeader('Cache-Control','no-store').setHeader('Referrer-Policy','no-referrer');
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    if (!/^[a-f0-9]{64}$/.test(token)) { res.status(404).json({error:'No acknowledgement record found.'}); return; }
    try {
      // Verification stays available when issuance is disabled: it reads the
      // stored token-hash index and needs no private signing credentials.
      const services=getFirebaseAdminServices();
      const key=receiptEnvironmentValue(process.env, 'RECEIPT_RATE_LIMIT_HMAC_KEY');
      if (!key) throw new Error('limiter unavailable');
      const ip=trustedClientIp(req, Number(receiptEnvironmentValue(process.env, 'RECEIPT_TRUSTED_PROXY_HOPS') || 0));
      if (!await enforceReceiptLimit(createFirestoreReceiptLimitStore(services.db,key),'verification',ip,res)) return;
      const reader=createReceiptVerificationReader({ db: services.db });
      const hash=createHash('sha256').update(token).digest('hex');
      const record=await reader.findIssuanceByTokenHash(hash);
      if (!record) { res.status(404).json({error:'No acknowledgement record found.'}); return; }
      res.json({reference:record.reference,status:record.status,issuedAt:record.issuedAt,service:record.service,amount:record.amount,currency:record.currency});
    } catch { if (!res.headersSent) res.status(503).json({error:'Verification is temporarily unavailable.'}); }
  });
  return router;
}

function statusSummary(booking: Record<string, any>, verified: boolean, auditedDecision: 'accepted'|'declined'|null) {
  return {
    approval: auditedDecision || "pending",
    payment: verified ? "verified" : booking.paymentStatus === "not_required" ? "not_required" : "pending_verification",
    completion: booking.status === "completed" ? "completed" : "not_completed",
  };
}
