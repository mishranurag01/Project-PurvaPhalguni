import { receiptEnvironmentValue, receiptSigningEnabled } from './receiptEnvironment';
import type { Firestore } from 'firebase-admin/firestore';
import { createPepperpottsFirestoreAdapter } from '../../packages/pepperpotts/pepperpotts-firestore-adapter.mjs';
import { createPepperpottsTokenProtector } from '../../packages/pepperpotts/pepperpotts-token-protection.mjs';
import { createPepperpottsProductionSigner } from '../../packages/pepperpotts/pepperpotts-pdf-signer.mjs';
import { assertBankEvidence } from './manualReconciliation';
import { readServiceDecisionAudit } from './serviceAcceptance';
import { createReceiptIssuanceService } from './receiptServices';

/** Backend-only signing factory. Routes construct it only after explicit enablement and validated configuration. */
export function createReceiptSigningService(db: Firestore, env: NodeJS.ProcessEnv = process.env) {
  if (!receiptSigningEnabled(env)) throw new Error('Receipt issuance is disabled');
  const origin = receiptEnvironmentValue(env, 'RECEIPT_VERIFICATION_ORIGIN');
  const activeVersion = receiptEnvironmentValue(env, 'RECEIPT_TOKEN_KEY_ACTIVE');
  let keyMap: Record<string,string>;
  try { keyMap = JSON.parse(receiptEnvironmentValue(env, 'RECEIPT_TOKEN_KEYS_JSON') || '') as Record<string,string>; }
  catch { throw new Error('Receipt runtime configuration is invalid'); }
  if (!origin || !activeVersion || !receiptEnvironmentValue(env, 'RECEIPT_SIGNING_KEY_FILE') || !receiptEnvironmentValue(env, 'RECEIPT_SIGNING_CERT_FILE') || !receiptEnvironmentValue(env, 'RECEIPT_SIGNING_CERT_SHA256'))
    throw new Error('Receipt runtime configuration is incomplete');
  const verificationOrigin = new URL(origin);
  if (verificationOrigin.protocol !== 'https:' || verificationOrigin.username || verificationOrigin.password || verificationOrigin.search || verificationOrigin.hash)
    throw new Error('Receipt verification origin must be approved HTTPS');
  const protector = createPepperpottsTokenProtector({ activeVersion, keys: keyMap });
  const signer = createPepperpottsProductionSigner({
    keyPath: receiptEnvironmentValue(env, 'RECEIPT_SIGNING_KEY_FILE'),
    certPath: receiptEnvironmentValue(env, 'RECEIPT_SIGNING_CERT_FILE'),
    trustedFingerprint: receiptEnvironmentValue(env, 'RECEIPT_SIGNING_CERT_SHA256'),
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
  const issue = createReceiptIssuanceService({ adapter, verificationOrigin: origin, signPdf: signer.signPdf, verifySignerIdentity: signer.verifySignerIdentity });
  return Object.freeze({ adapter, issue });
}
