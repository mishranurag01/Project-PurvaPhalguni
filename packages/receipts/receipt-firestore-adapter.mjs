import crypto from 'node:crypto';
import { receiptValidateBooking } from './receipt-contracts.mjs';
import { LEGACY_ISSUANCE_COLLECTION, LEGACY_TOKEN_HASH_COLLECTION } from './receipt-legacy-compatibility.mjs';

const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validInstant = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const validLedgerDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

/**
 * Server-only Firebase Admin adapter. Inject the VISION reconciliation validator and
 * approved policy/date resolvers from the Node API; absent policy fails closed.
 * `protectToken`/`recoverToken` must use a managed key service in production.
 */
/** @typedef {{subtotalMinor:number, discountMinor:number, taxMinor:number}} ReceiptTaxBreakdown */
/** @typedef {{booking:Record<string, any>, bookingId:string, amountMinor:number}} ReceiptTaxContext */
/** @typedef {(context:ReceiptTaxContext) => Promise<ReceiptTaxBreakdown>|ReceiptTaxBreakdown} ReceiptTaxResolver */

/** @param {{db: import('firebase-admin/firestore').Firestore, assertBankEvidence:Function, receiptFromEvidence:Function,
 * resolveServiceAcceptance:Function, resolveLedgerDate:Function, resolveTaxBreakdown?:ReceiptTaxResolver,
 * protectToken:Function, recoverToken:Function, now?:()=>Date}} options */
export function createReceiptFirestoreAdapter({ db, assertBankEvidence, receiptFromEvidence,
  resolveServiceAcceptance, resolveLedgerDate,
  resolveTaxBreakdown = () => { throw new Error('Reviewed acknowledgement tax breakdown is not configured'); },
  protectToken, recoverToken, now = () => new Date() } = {}) {
  for (const [name, fn] of Object.entries({ db, assertBankEvidence, receiptFromEvidence, resolveServiceAcceptance, resolveLedgerDate, resolveTaxBreakdown, protectToken, recoverToken })) {
    if (!fn || (name !== 'db' && typeof fn !== 'function')) throw new TypeError(`Receipt production dependency ${name} is required`);
  }
  if (typeof db.doc !== 'function' || typeof db.runTransaction !== 'function') throw new TypeError('Firebase Admin Firestore is required');

  const publicRef = reference => db.doc(`bookingPublicReferences/${reference}`);
  const issuanceRef = reference => db.doc(`${LEGACY_ISSUANCE_COLLECTION}/${reference}`);
  const tokenRef = hash => db.doc(`${LEGACY_TOKEN_HASH_COLLECTION}/${hash}`);

  async function authoritativeInTransaction(tx, reference) {
    const refDoc = await tx.get(publicRef(reference));
    if (!refDoc.exists || !validId(refDoc.get('bookingId'))) return null;
    const id = refDoc.get('bookingId');
    const bookingRef = db.doc(`bookings/${id}`);
    const [bookingSnap, claimSnap] = await Promise.all([
      tx.get(bookingRef), tx.get(db.doc(`manualPaymentClaims/${id}`))
    ]);
    if (!bookingSnap.exists) return null;
    const booking = bookingSnap.data();
    const claim = claimSnap.exists ? claimSnap.data() : undefined;
    const bankId = booking.paymentVerification?.bankTransactionId;
    if (booking.paymentStatus !== 'paid' || booking.paymentVerification?.method !== 'manual_upi_reconciled' ||
        typeof bankId !== 'string' || !/^[a-f0-9]{64}$/.test(bankId) || !claim || claim.status !== 'reconciled' ||
        claim.bankTransactionId !== bankId) return { reference, payment: { status: 'UNDER_REVIEW' } };
    const bankSnap = await tx.get(db.doc(`bankTransactions/${bankId}`));
    const receipt = receiptFromEvidence(id, booking, claim, bankSnap.exists ? bankSnap.data() : undefined);
    // This call must be the host application's exact assertBankEvidence implementation.
    assertBankEvidence(bankSnap.exists ? bankSnap.data() : undefined, claim, id);
    const amountMinor = Math.round(booking.amount * 100);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !Number.isFinite(booking.amount) || Number((amountMinor / 100).toFixed(2)) !== booking.amount)
      throw new Error('Authoritative booking amount is invalid');
    const acceptedAt = await resolveServiceAcceptance({ booking, bookingId: id });
    const ledgerDate = await resolveLedgerDate({ booking, bookingId: id, receipt, bankEvidence: bankSnap.data() });
    const accepted = acceptedAt && validInstant(acceptedAt);
    const ledgerDateValid = ledgerDate && validLedgerDate(ledgerDate);
    const verifiedAt = booking.paymentVerification.verifiedAt;
    // A status-only projection remains useful while acceptance or ledger date is
    // missing. Do not silently choose zero tax; an issueable projection requires
    // an explicitly reviewed, balanced breakdown.
    const tax = accepted && ledgerDateValid ? await resolveTaxBreakdown({ booking, bookingId: id, amountMinor }) : undefined;
    if (accepted && ledgerDateValid && (!tax || !Number.isSafeInteger(tax.subtotalMinor) || !Number.isSafeInteger(tax.discountMinor) ||
        !Number.isSafeInteger(tax.taxMinor) || tax.subtotalMinor < 0 || tax.discountMinor < 0 || tax.taxMinor < 0 ||
        tax.subtotalMinor - tax.discountMinor + tax.taxMinor !== amountMinor)) throw new Error('Configured tax breakdown does not match the paid amount');
    return {
      reference,
      customer: { fullName: receipt.customer, email: booking.clientEmail },
      service: { status: accepted ? 'ACCEPTED' : 'PENDING', name: receipt.service, category: booking.serviceCategory, deliveryMode: booking.deliveryMode, schedulingStatus: booking.status },
      payment: {
        status: 'VERIFIED', amountMinor, ...(tax || {}), currency: booking.currency, method: receipt.method,
        transactionReference: receipt.transactionReference,
        paymentDate: (typeof claim.paymentDate === 'string' && /^\d{4}-\d\d-\d\d$/.test(claim.paymentDate) && Number.isFinite(Date.parse(claim.paymentDate))) ? claim.paymentDate : '',
        confirmationDate: verifiedAt, ledgerDate
      },
    };
  }

  return {
    async getAuthoritativeBooking(reference) {
      if (typeof reference !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(reference)) return null;
      return db.runTransaction(tx => authoritativeInTransaction(tx, reference));
    },
    async getOrCreateIssuance({ record, verificationToken }) {
      const hash = crypto.createHash('sha256').update(verificationToken).digest('hex');
      const protectedToken = await protectToken(verificationToken);
      return db.runTransaction(async tx => {
        const ref = issuanceRef(record.reference);
        const existing = await tx.get(ref);
        if (existing.exists) {
          const saved = existing.data();
          const token = await recoverToken(saved.protectedToken);
          return { record: saved.record, verificationToken: token };
        }
        const tokenIndex = tokenRef(hash);
        const collision = await tx.get(tokenIndex);
        if (collision.exists) throw new Error('Receipt token collision');
        const persisted = { record: structuredClone(record), protectedToken, createdAt: now().toISOString() };
        tx.create(ref, persisted);
        tx.create(tokenIndex, { reference: record.reference, recordHash: hash });
        return { record: persisted.record, verificationToken };
      });
    },
    async getIssuanceForRendering(reference) {
      const snap = await issuanceRef(reference).get();
      if (!snap.exists) return null;
      const saved = snap.data();
      return { record: saved.record, verificationToken: await recoverToken(saved.protectedToken) };
    },
    async findIssuanceByTokenHash(hash) {
      return readIssuanceByTokenHash(db, hash);
    },
    async setAcknowledgementStatus(reference, status, audit) {
      return db.runTransaction(async tx => {
        const ref = issuanceRef(reference);
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const saved = snap.data();
        const eventRef = ref.collection('auditEvents').doc(crypto.randomUUID());
        const updated = { ...saved.record, status, publicVerification: { ...saved.record.publicVerification, status } };
        tx.update(ref, { record: updated, updatedAt: audit.changedAt });
        tx.create(eventRef, { type: 'STATUS_CHANGED', status, actor: audit.actor, occurredAt: audit.changedAt });
        return updated.publicVerification;
      });
    }
  };
}

/** Token-hash lookup shared by issuance and read-only verification. */
async function readIssuanceByTokenHash(db, hash) {
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  return db.runTransaction(async tx => {
    const index = await tx.get(db.doc(`${LEGACY_TOKEN_HASH_COLLECTION}/${hash}`));
    if (!index.exists) return null;
    const issuance = await tx.get(db.doc(`${LEGACY_ISSUANCE_COLLECTION}/${index.get('reference')}`));
    if (!issuance.exists || issuance.get('record.verificationTokenHash') !== hash) return null;
    const r = issuance.get('record');
    return { reference: r.reference, status: r.status === 'VALID' ? 'ISSUED' : r.status,
      issuedAt: r.issuedAt, service: r.publicVerification.service,
      amount: r.publicVerification.amount, currency: r.publicVerification.currency };
  });
}

/**
 * Public verification only needs the stored token hash index; it must never
 * depend on issuance being enabled or on private signing/token-encryption keys.
 * Returns the same allowlisted projection as the issuance adapter.
 */
export function createReceiptVerificationReader({ db } = {}) {
  if (!db || typeof db.doc !== 'function' || typeof db.runTransaction !== 'function')
    throw new TypeError('Firebase Admin Firestore is required');
  return {
    async findIssuanceByTokenHash(hash) {
      return readIssuanceByTokenHash(db, hash);
    },
  };
}

export { receiptValidateBooking };
