import type { Firestore } from 'firebase-admin/firestore';
import { createPepperpottsFirestoreAdapter } from '../../packages/pepperpotts/pepperpotts-firestore-adapter.mjs';
import { createPepperpottsTokenProtector } from '../../packages/pepperpotts/pepperpotts-token-protection.mjs';
import { createPepperpottsProductionSigner } from '../../packages/pepperpotts/pepperpotts-pdf-signer.mjs';
import { assertBankEvidence } from './manualReconciliation';
import { readServiceDecisionAudit } from './serviceAcceptance';
import { createPepperpottsIssuanceHandler } from './pepperpottsRoutes';

/** Backend-only factory. Deliberately not mounted: production routes stay disabled until deployment approval. */
export function createPepperpottsRuntime(db: Firestore, env: NodeJS.ProcessEnv = process.env) {
  if (env.PEPPERPOTTS_ISSUANCE_ENABLED !== 'true') throw new Error('Pepperpotts issuance is disabled');
  const origin = env.PEPPERPOTTS_VERIFICATION_ORIGIN;
  const activeVersion = env.PEPPERPOTTS_TOKEN_KEY_ACTIVE;
  let keyMap: Record<string,string>;
  try { keyMap = JSON.parse(env.PEPPERPOTTS_TOKEN_KEYS_JSON || '') as Record<string,string>; }
  catch { throw new Error('Pepperpotts runtime configuration is invalid'); }
  if (!origin || !activeVersion || !env.PEPPERPOTTS_SIGNING_KEY_FILE || !env.PEPPERPOTTS_SIGNING_CERT_FILE || !env.PEPPERPOTTS_SIGNING_CERT_SHA256)
    throw new Error('Pepperpotts runtime configuration is incomplete');
  const verificationOrigin = new URL(origin);
  if (verificationOrigin.protocol !== 'https:' || verificationOrigin.username || verificationOrigin.password || verificationOrigin.search || verificationOrigin.hash)
    throw new Error('Pepperpotts verification origin must be approved HTTPS');
  const protector = createPepperpottsTokenProtector({ activeVersion, keys: keyMap });
  const signer = createPepperpottsProductionSigner({
    keyPath: env.PEPPERPOTTS_SIGNING_KEY_FILE,
    certPath: env.PEPPERPOTTS_SIGNING_CERT_FILE,
    trustedFingerprint: env.PEPPERPOTTS_SIGNING_CERT_SHA256,
  });
  const adapter = createPepperpottsFirestoreAdapter({
    db,
    assertBankEvidence,
    receiptFromEvidence: (id: string, booking: any, claim: any, bank: any) => {
      assertBankEvidence(bank, claim || {}, id);
      const verified = booking.paymentVerification;
      if (booking.paymentStatus !== 'paid' || verified?.method !== 'manual_upi_reconciled' || claim?.status !== 'reconciled' ||
          !bank || bank.matchedBookingId !== id || claim.bankTransactionId !== verified.bankTransactionId ||
          !Number.isFinite(booking.amount) || booking.amount <= 0 || booking.currency !== 'INR') throw new Error('Verified bank evidence unavailable');
      return { customer: booking.clientName, service: booking.serviceName, method: 'UPI', transactionReference: claim.reference };
    },
    resolveServiceAcceptance: async ({ booking, bookingId }: any) => {
      const audit = await readServiceDecisionAudit(db, { ...booking, id: bookingId });
      return audit?.status === 'accepted' ? audit.decidedAt : null;
    },
    resolveLedgerDate: ({ bankEvidence }: any) => typeof bankEvidence?.ledgerDate === 'string' ? bankEvidence.ledgerDate : null,
    resolveTaxBreakdown: ({ amountMinor }: any) => ({ subtotalMinor: amountMinor, discountMinor: 0, taxMinor: 0 }),
    protectToken: protector.protect,
    recoverToken: protector.recover,
  });
  const issue = createPepperpottsIssuanceHandler({ adapter, verificationOrigin: origin, signPdf: signer.signPdf, verifySignerIdentity: signer.verifySignerIdentity });
  return Object.freeze({ adapter, issue });
}
