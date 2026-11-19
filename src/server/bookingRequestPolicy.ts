import { createHash } from 'node:crypto';
import { normalizeRequest, type RequestInput, RequestError } from './bookingValidation';
import type { Firestore, Transaction } from 'firebase-admin/firestore';

export function bookingRequestLimit(raw = process.env.BOOKING_REQUESTS_PER_24H): number {
  const value = raw === undefined ? 3 : Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 100) throw new RequestError(503, 'Invalid booking request limit configuration.');
  return value;
}
export function equivalentDigest(input: RequestInput) {
  const { priceAcknowledgement: _priceAcknowledgement, idempotencyKey: _key, publicReference: _reference, draftRevision: _revision, ...details } = input;
  return createHash('sha256').update(JSON.stringify(details)).digest('hex');
}
/** Single-field query needs no composite index. Budget doc serializes competing creates. */
export async function checkBookingRequestPolicy(db: Firestore, tx: Transaction, uid: string, input: RequestInput, now: number) {
  const limit = bookingRequestLimit();
  const budget = db.doc('bookingRequestBudgets/' + createHash('sha256').update(uid).digest('hex'));
  await tx.get(budget);
  const existing = await tx.get(db.collection('bookings').where('clientId', '==', uid));
  const digest = equivalentDigest(input);
  const slotDigest = createHash('sha256').update(JSON.stringify([input.serviceId,input.requestedStartAt,input.timezone,input.practitionerPreference])).digest('hex');
  let count = 0;
  for (const doc of existing.docs) {
    const b = doc.data();
    // Only client intake consumes this budget; administrator-managed records do not.
    if (typeof b.requestDigest !== 'string') continue;
    const created = Date.parse(b.createdAt);
    if (!Number.isFinite(created)) throw new RequestError(503, 'Booking history requires administrator review.');
    if (created > now - 86400000) count++;
    if (!['pending_verification', 'confirmed', 'rescheduled'].includes(b.status)) continue;
    let prior = b.requestEquivalentDigest;
    if (prior === undefined) {
      // Adopt existing intake records without trusting new client-selected IDs.
      try {
        prior = equivalentDigest(normalizeRequest({workflow:'unpaid_request',idempotencyKey:'historical-intake-key',
          serviceId:b.serviceId,clientName:b.clientName,clientPhone:b.clientPhone,practitionerPreference:b.practitionerPreference,
          whatsappConsent:b.whatsappConsent,date:b.date,time:b.timeSlot,timezone:b.appointmentTimezone,
          consentVersion:b.consentSnapshot?.version,consentAccepted:true,nonMedicalConfirmed:true,
          clientIntention:b.clientIntention,birthDetails:b.birthDetailsSnapshot}));
      } catch { throw new RequestError(503, 'Booking history requires administrator review.'); }
    }
    const priorSlot = b.requestSlotDigest || createHash('sha256').update(JSON.stringify([b.serviceId,b.requestedStartAt,b.appointmentTimezone,b.practitionerPreference || ''])).digest('hex');
    if (priorSlot === slotDigest && prior !== digest) throw new RequestError(409, 'An active request already exists for this service and time with different details.');
    if (prior === digest) return { budget, digest, slotDigest, replay: { ...b, id: doc.id } };
  }
  if (count >= limit) throw new RequestError(429, 'Booking request limit reached. Retry after your rolling 24-hour window.');
  return { budget, digest, slotDigest, replay: null };
}
