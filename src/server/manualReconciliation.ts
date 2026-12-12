import { paymentBankToday } from "../shared/bookingPayment";
/**
 * Verification helpers for the retired manual UPI workflow. They are kept so
 * historical reconciled payments stay auditable and confirmable against the
 * server-only bank ledger; no route can create a new claim or reconciliation.
 */
import { createHash } from 'node:crypto';
import { RequestError } from './bookingValidation';

export const evidenceId = (reference: string) => createHash('sha256').update(reference).digest('hex');
export function normalizePaymentReference(value: unknown): string {
  if (typeof value !== 'string') throw new RequestError(400, 'A bank/UPI reference is required.');
  const reference = value.trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,64}$/.test(reference)) throw new RequestError(400, 'Invalid bank/UPI reference.');
  return reference;
}
export function rupeesToPaise(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(value)) throw new RequestError(400, 'Enter a positive INR amount with at most two decimal places.');
  const [rupees, fraction = ''] = value.split('.');
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise <= 0) throw new RequestError(400, 'Invalid INR amount.');
  return paise;
}
export function validPaymentDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value && value <= paymentBankToday();
}
export function assertBankEvidence(record: Record<string, any> | undefined, claim: Record<string, any>, bookingId: string) {
  const accounts = (process.env.STUDIO_UPI_ACCOUNT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!record || record.source !== 'bank_statement_import' || !accounts.includes(record.beneficiaryAccountId) ||
      record.direction !== 'credit' || record.status !== 'settled' || record.currency !== 'INR' ||
      record.reference !== claim.reference || record.amountPaise !== claim.amountPaise || record.paymentDate !== claim.paymentDate ||
      !/^[a-f0-9]{64}$/.test(record.statementSha256 || '') || typeof record.sourceRecordId !== 'string' || !record.sourceRecordId ||
      (record.matchedBookingId && record.matchedBookingId !== bookingId)) {
    throw new RequestError(409, 'No eligible, unallocated authoritative bank credit matches the reference, amount, date and receiving account. Reconciliation or confirmation is blocked.');
  }
}
