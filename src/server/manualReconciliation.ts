import { paymentBankToday } from "../shared/bookingPayment";
import { assertTransactionAdmin } from './adminAuthorization';
/** Manual UPI reconciliation compares claims with a server-only bank ledger. */
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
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
export async function manualPaymentAction(db: Firestore, uid: string, id: string, raw: unknown) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RequestError(400, 'Invalid payment action.');
  const body = raw as Record<string, unknown>;
  const action = body.action;
  const fields = action === 'record' ? ['action','version','operationId','reference','amount','paymentDate','notes'] : ['action','version','operationId','notes'];
  if (typeof action !== 'string' || !['record','reconcile','reject'].includes(action) || Object.keys(body).some(k => !fields.includes(k)) ||
      !Number.isSafeInteger(body.version) || Number(body.version) < 1 || typeof body.operationId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.operationId) ||
      typeof body.notes !== 'string' || !body.notes.trim() || body.notes.length > 1500) throw new RequestError(400, 'Provide a payment action, version, operation ID and verification notes.');
  const notes = body.notes.trim();
  const candidate = action === 'record' ? { reference: normalizePaymentReference(body.reference), amountPaise: rupeesToPaise(body.amount), paymentDate: body.paymentDate, notes: notes } : null;
  if (candidate && !validPaymentDate(candidate.paymentDate)) throw new RequestError(400, 'Provide a valid payment date, not in the future.');
  const eventId = evidenceId(id + ':' + body.operationId);
  const digest = evidenceId(JSON.stringify([uid, id, body]));
  return db.runTransaction(async tx => {
    await assertTransactionAdmin(db, tx, uid);
    const ref = db.doc('bookings/' + id);
    const claimRef = db.doc('manualPaymentClaims/' + id);
    const eventRef = db.doc('bookingEvents/' + eventId);
    const [booking, previous, event] = await Promise.all([tx.get(ref), tx.get(claimRef), tx.get(eventRef)]);
    if (event.exists) {
      if (event.get('digest') !== digest) throw new RequestError(409, 'Operation ID already used.');
      return { success: true, version: event.get('version') };
    }
    if (!booking.exists) throw new RequestError(404, 'Booking not found.');
    if (booking.get('version') !== body.version) throw new RequestError(409, 'Booking changed. Reload before continuing.');
    if (booking.get('status') !== 'pending_verification' || booking.get('paymentStatus') !== 'pending' || booking.get('currency') !== 'INR') throw new RequestError(409, 'Only pending INR requests can be reconciled.');
    const amountPaise = Math.round(booking.get('amount') * 100);
    if (typeof booking.get('amount') !== 'number' || !Number.isFinite(booking.get('amount')) || Number(booking.get('amount').toFixed(2)) !== booking.get('amount') || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new RequestError(409, 'Booking amount requires review.');
    const version = Number(body.version) + 1;
    const now = new Date().toISOString();
    if (candidate) {
      tx.set(claimRef, { ...candidate, status: 'pending', bookingId: id, recordedBy: uid, recordedAt: now, bookingVersion: version });
      tx.update(ref, { version, updatedAt: now, paymentMethod: 'manual_upi', paymentReconciliationStatus: 'pending' });
      tx.create(db.doc('adminNotifications/' + eventId), {bookingId:id, kind:'payment_review', title:'Payment review required', body:'Open Studio to review recorded payment evidence.', createdAt:now, readBy:[]});
    } else if (action === 'reject') {
      if (!previous.exists || previous.get('status') !== 'pending') throw new RequestError(409, 'Only an unverified pending claim can be rejected.');
      tx.update(claimRef, { status:'rejected', rejectedBy:uid, rejectedAt:now, verificationNotes:notes });
      tx.update(ref, {version, updatedAt:now, paymentReconciliationStatus:'rejected'});
    } else {
      const claim = previous.data();
      if (!claim || claim.status !== 'pending' || claim.amountPaise !== amountPaise) throw new RequestError(409, 'Record payment details before reconciliation.');
      const bankRef = db.doc('bankTransactions/' + evidenceId(claim.reference));
      const bank = await tx.get(bankRef);
      assertBankEvidence(bank.data(), claim, id);
      tx.update(bankRef, { matchedBookingId: id, reconciledBy: uid, reconciledAt: now });
      tx.update(claimRef, { status: 'reconciled', reconciledBy: uid, reconciledAt: now, verificationNotes: notes, bankTransactionId: bank.id });
      tx.update(ref, { version, updatedAt: now, paymentStatus: 'paid', paymentMethod: 'manual_upi', paymentReconciliationStatus: 'reconciled',
        paymentVerification: { method: 'manual_upi_reconciled', bankTransactionId: bank.id, verifiedBy: uid, verifiedAt: now } });
      tx.create(db.doc('adminNotifications/' + eventId), { bookingId: id, kind: 'payment_verified', title: 'Manual UPI payment reconciled', body: 'Bank credit matched. Scheduling review is still required.', createdAt: now, readBy: [] });
    }
    // Full candidate snapshots preserve corrections without erasing prior references/notes.
    tx.create(eventRef, { bookingId: id, actorUid: uid, source: 'studio_manual_upi', action, createdAt: now, digest, version,
      previousPaymentStatus: 'pending', newPaymentStatus: action === 'reconcile' ? 'paid' : 'pending', notes: notes,
      candidate: candidate || previous.data(), previousCandidate: previous.data() || null });
    return { success: true, version };
  });
}
