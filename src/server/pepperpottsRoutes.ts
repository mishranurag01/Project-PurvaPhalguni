import { Router, type Request, type Response } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { createPepperpottsFirestoreAdapter } from "../../packages/pepperpotts/pepperpotts-firestore-adapter.mjs";
import { pepperpottsEligibility } from "../../packages/pepperpotts/pepperpotts-contracts.mjs";
import { pepperpottsIssueAuthoritative } from "../../packages/pepperpotts/pepperpotts-authoritative-adapter.mjs";
import { pepperpottsRenderPdf } from "../../packages/pepperpotts/pepperpotts-pdf-renderer.mjs";
import { pepperpottsVerifyPdfIntegrity } from "../../packages/pepperpotts/pepperpotts-pdf-integrity.mjs";
import { assertBankEvidence } from "./manualReconciliation";
import { receiptFromEvidence } from "./paymentReceipt";
import { nodeFirebaseIdentity } from "./firebaseIdentity";
import { authenticatedApiBudget } from "./apiRateLimit";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { isActiveStatus } from "../shared/accountStatus";
import { isPublicBookingReference } from "../shared/bookingPayment";

type PepperpottsAdapter = {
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
  "service_acceptance_not_configured",
  "ledger_date_not_configured",
  "managed_signing_key_not_configured",
  "distributed_rate_limit_not_configured",
  "public_disclosure_policy_not_approved",
];

/**
 * Builds the VISION evidence adapter without inventing acceptance, ledger, tax,
 * or key-protection facts. This instance can report payment evidence, but cannot
 * produce an issueable booking while the acceptance and ledger resolvers return null.
 */
export function createPepperpottsStatusAdapter(db: Firestore): PepperpottsAdapter {
  const unavailable = async () => null;
  const unavailableKeyProtection = async (): Promise<never> => {
    throw new Error("Pepperpotts managed token protection is not configured");
  };
  const createAdapter = createPepperpottsFirestoreAdapter as unknown as (options: Record<string, unknown>) => PepperpottsAdapter;
  return createAdapter({
    db,
    assertBankEvidence,
    receiptFromEvidence,
    resolveServiceAcceptance: unavailable,
    resolveLedgerDate: unavailable,
    resolveTaxBreakdown: () => {
      throw new Error("Pepperpotts tax breakdown policy is not configured");
    },
    protectToken: unavailableKeyProtection,
    recoverToken: unavailableKeyProtection,
  });
}

/**
 * Issue only when a host explicitly supplies a managed signer, signer identity
 * verifier, and approved HTTPS verification origin. The signed PDF is prepared
 * and integrity checked before the Firestore adapter commits its issuance/token
 * records. The default VISION route supplies none of these controls.
 */
export function createPepperpottsIssuanceHandler({
  adapter,
  verificationOrigin,
  signPdf,
  verifySignerIdentity,
}: {
  adapter: PepperpottsAdapter;
  verificationOrigin: string;
  signPdf: (unsignedPdf: Buffer) => Promise<Buffer>;
  verifySignerIdentity: (signedPdf: Buffer) => Promise<boolean>;
}): IssueHandler {
  const origin = new URL(verificationOrigin);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash)
    throw new TypeError("Pepperpotts verification origin must be an approved HTTPS origin");
  if (typeof signPdf !== "function" || typeof verifySignerIdentity !== "function")
    throw new TypeError("Managed signing and signer identity verification are required");

  return async (reference) => {
    const issueAuthoritative = pepperpottsIssueAuthoritative as unknown as (
      adapter: PepperpottsAdapter,
      reference: string,
      options: { prepare: (record: any, token: string) => Promise<Buffer> },
    ) => Promise<{ status: string; artifact?: unknown }>;
    const result = await issueAuthoritative(adapter, reference, {
      prepare: async (record: any, token: string) => {
        const url = new URL("/verify", origin);
        url.searchParams.set("token", token);
        const unsigned = await pepperpottsRenderPdf(record.booking, {
          verificationUrl: url.toString(),
          issueDate: record.issuedAt,
          sign: true,
        });
        const signed = Buffer.from(await signPdf(unsigned));
        await pepperpottsVerifyPdfIntegrity(signed);
        if (await verifySignerIdentity(signed) !== true)
          throw new Error("Pepperpotts signer identity is not trusted");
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

export function createPepperpottsRouter(options: {
  getServices?: () => Services;
  createStatusAdapter?: (db: Firestore) => PepperpottsAdapter;
  issuanceEnabled?: boolean;
  issue?: IssueHandler;
} = {}) {
  const router = Router();
  const getServices = options.getServices || getFirebaseAdminServices;
  const statusAdapter = options.createStatusAdapter || createPepperpottsStatusAdapter;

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
      return { services, booking: owned as Record<string, any>, uid };
    } catch {
      res.status(503).json({ error: "Acknowledgement status is unavailable." });
      return null;
    }
  }

  router.get("/:id/pepperpotts/status", async (req, res) => {
    const owner = await authorizeOwner(req, res);
    if (!owner) return;
    const reference = owner.booking.publicReference;
    if (!isPublicBookingReference(reference)) {
      res.status(200).json({ enabled: false, status: "disabled", blockers: ["authoritative_reference_unavailable", ...unavailableControls] });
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
        eligibility = pepperpottsEligibility(booking);
        if (booking.service?.status !== "ACCEPTED") blockers.unshift("service_acceptance_not_recorded");
        if (!booking.payment?.ledgerDate) blockers.unshift("ledger_date_not_recorded");
      }
      res.status(200).json({ enabled: false, status: "disabled", eligibility, blockers });
    } catch {
      res.status(200).json({ enabled: false, status: "disabled", blockers: ["authoritative_status_unavailable", ...unavailableControls] });
    }
  });

  router.post("/:id/pepperpotts/issuance", async (req, res) => {
    const owner = await authorizeOwner(req, res);
    if (!owner) return;
    if (req.body !== undefined && (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length)) {
      res.status(400).json({ error: "This endpoint does not accept client-supplied acknowledgement data." });
      return;
    }
    // No production issuance runtime is configured in VISION. This handler is
    // injectable for isolated tests and future approved key/policy adapters.
    if (options.issuanceEnabled !== true || !options.issue || !isPublicBookingReference(owner.booking.publicReference)) {
      res.status(503).json({ enabled: false, status: "disabled" });
      return;
    }
    try {
      const issued = await options.issue(owner.booking.publicReference);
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
