import { isActiveStatus } from '../shared/accountStatus';
import { signalChange } from './changeSignals';
import { assertTransactionAdmin } from './adminAuthorization';
import type { Firestore } from 'firebase-admin/firestore';
import { consentEvidenceCurrent } from './consentEligibility';
import { requestPrice, RequestError } from './bookingValidation';
import { parsePublicServiceCatalog } from '../shared/publicServiceCatalog';
import { SERVICE_PRESENTATION } from '../services/serviceCatalog';
import { assertBankEvidence, evidenceId } from './manualReconciliation';

const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
export function canonicalInstant(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
export function overlaps(start: string, end: string, otherStart: string, otherEnd: string) {
  return start < otherEnd && otherStart < end;
}
export async function publishSlot(db: Firestore, uid: string, raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RequestError(400, 'Invalid availability.');
  const b = raw as Record<string, any>;
  if (Object.keys(b).some(k => !['operationId','practitionerId','serviceId','startAt','endAt','timezone'].includes(k)) ||
      typeof b.operationId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(b.operationId) ||
      (typeof b.practitionerId !== 'string' || !idPattern.test(b.practitionerId)) || !['service-c','service-a','service-m','service-ma','service-mca','service-mac'].includes(b.serviceId) ||
      !canonicalInstant(b.startAt) || !canonicalInstant(b.endAt) || b.startAt <= new Date().toISOString() ||
      b.endAt <= b.startAt || Date.parse(b.endAt) - Date.parse(b.startAt) > 86400000 || b.timezone !== 'Etc/UTC') throw new RequestError(400, 'Provide a practitioner, service and future UTC availability window of at most 24 hours.');
  const id = evidenceId(uid + ':' + b.operationId);
  const digest = evidenceId(JSON.stringify([uid, b.practitionerId, b.serviceId, b.startAt, b.endAt, b.timezone]));
  return db.runTransaction(async tx => {
    await assertTransactionAdmin(db, tx, uid);
    const ref = db.doc('bookingSlots/' + id);
    const [existing, practitioner, catalog] = await Promise.all([
      tx.get(ref), tx.get(db.doc('users/' + b.practitionerId)),
      tx.get(db.doc('publicCatalog/vision')),
    ]);
    if (existing.exists) {
      if (existing.get('digest') !== digest) throw new RequestError(409, 'Availability operation ID already used.');
      return { id };
    }
    if (!practitioner.exists || practitioner.get('role') !== 'affiliate' || !isActiveStatus(practitioner.get('activeStatus'))) throw new RequestError(409, 'Practitioner is unavailable.');
    let services: ReturnType<typeof parsePublicServiceCatalog>["services"];
    try {
      if (!catalog.exists) throw new Error("Missing public catalog.");
      services = parsePublicServiceCatalog(catalog.data(), SERVICE_PRESENTATION).services;
    } catch {
      throw new RequestError(503, 'Published service catalog is unavailable. Ask the administrator to review it.');
    }
    const service = services.find((item: any) => item.id === b.serviceId);
    const requiredMinutes = service?.durationMinutes;
    if (!service || service.isActive !== true || service.visionPricing?.serviceEnabled !== true)
      throw new RequestError(409, 'This service is not enabled in the administrator-published catalog.');
    if (typeof requiredMinutes !== 'number' || !Number.isInteger(requiredMinutes) || requiredMinutes < 1 || requiredMinutes > 1440 ||
        Date.parse(b.endAt) - Date.parse(b.startAt) !== requiredMinutes * 60000)
      throw new RequestError(400, 'Availability must exactly match the administrator-configured duration for this service.');
    tx.create(ref, { practitionerId: b.practitionerId, serviceId: b.serviceId, startAt: b.startAt, endAt: b.endAt,
      timezone: b.timezone, enabled: true, bookingId: null, publishedBy: uid, publishedAt: new Date().toISOString(), digest });
    tx.create(db.doc('bookingEvents/slot-' + id), { action:'availability_published', actorUid:uid, slotId:id,
      createdAt:new Date().toISOString(), startAt:b.startAt, endAt:b.endAt, practitionerId:b.practitionerId });
    signalChange(db, tx, 'studioSignals/slots');
    return { id };
  });
}
export async function confirmBooking(db: Firestore, uid: string, id: string, raw: unknown) {
  if (!idPattern.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RequestError(400, 'Invalid confirmation.');
  const b = raw as Record<string, any>;
  if (Object.keys(b).some(k => !['version','slotId','operationId','notes'].includes(k)) || !Number.isSafeInteger(b.version) || b.version < 1 ||
      (typeof b.slotId !== 'string' || !idPattern.test(b.slotId)) || typeof b.operationId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(b.operationId) ||
      typeof b.notes !== 'string' || !b.notes.trim() || b.notes.length > 1500) throw new RequestError(400, 'Provide version, published slot, operation ID and confirmation notes.');
  const eventId = evidenceId(id + ':' + b.operationId);
  const digest = evidenceId(JSON.stringify([uid, id, b]));
  return db.runTransaction(async tx => {
    await assertTransactionAdmin(db, tx, uid);
    const ref = db.doc('bookings/' + id);
    const slotRef = db.doc('bookingSlots/' + b.slotId);
    const eventRef = db.doc('bookingEvents/' + eventId);
    const [booking, slot, event, claim, catalog] = await Promise.all([
      tx.get(ref), tx.get(slotRef), tx.get(eventRef), tx.get(db.doc('manualPaymentClaims/' + id)),
      tx.get(db.doc('publicCatalog/vision')),
    ]);
    if (event.exists) {
      if (event.get('digest') !== digest) throw new RequestError(409, 'Operation ID already used.');
      return { success:true, version:event.get('version') };
    }
    if (!booking.exists) throw new RequestError(404, 'Booking not found.');
    if (booking.get('version') !== b.version || booking.get('status') !== 'pending_verification') throw new RequestError(409, 'Booking changed or is not pending.');
    if (booking.get('serviceAcceptance.status') === 'declined') throw new RequestError(409, 'Service review declined this booking; appointment confirmation is blocked.');
    const verification = booking.get('paymentVerification');
    const free = booking.get('amount') === 0;
    const gateway = !free && verification?.method === 'payment_gateway_verified';
    const quote = booking.get('pricingSnapshot');
    if (free && (booking.get('currency') !== 'INR' || booking.get('paymentStatus') !== 'pending' || verification || claim.exists ||
        quote?.source !== 'publicCatalog/vision' || quote?.amount !== 0 || quote?.currency !== 'INR' || !Number.isFinite(Date.parse(quote?.recordedAt)))) throw new RequestError(409, 'A server-recorded free quote without payment claims is required.');
    if (!free && booking.get('paymentStatus') !== 'paid') throw new RequestError(409, 'Independently reconciled payment is required.');
    if (!free && !gateway && (verification?.method !== 'manual_upi_reconciled' || !claim.exists || claim.get('status') !== 'reconciled' || claim.get('bankTransactionId') !== verification.bankTransactionId)) throw new RequestError(409, 'Independently reconciled payment is required.');
    const s = slot.data();
    let catalogServices: ReturnType<typeof parsePublicServiceCatalog>["services"];
    try {
      if (!catalog.exists) throw new Error("Missing public catalog.");
      catalogServices = parsePublicServiceCatalog(catalog.data(), SERVICE_PRESENTATION).services;
    } catch {
      throw new RequestError(503, 'Published service catalog is unavailable. Ask the administrator to review it.');
    }
    const service = catalogServices.find((entry: any) => entry.id === booking.get('serviceId'));
    const requiredMinutes = service?.durationMinutes;
    if (!s || !idPattern.test(s.practitionerId || '') || !service || service.isActive !== true || service.visionPricing?.serviceEnabled !== true ||
        typeof requiredMinutes !== 'number' || !Number.isInteger(requiredMinutes) || requiredMinutes < 1 || requiredMinutes > 1440 || s.serviceId !== booking.get('serviceId') || s.enabled !== true || s.bookingId ||
        !canonicalInstant(s.startAt) || !canonicalInstant(s.endAt) || s.timezone !== 'Etc/UTC' || s.startAt <= new Date().toISOString() ||
        Date.parse(s.endAt) - Date.parse(s.startAt) !== requiredMinutes * 60000 || Date.parse(s.endAt) - Date.parse(s.startAt) > 86400000) throw new RequestError(409, 'The published slot is unavailable or does not match the administrator-configured duration.');
    const lockRef = db.doc('practitionerScheduleLocks/' + s.practitionerId);
    // This lock serializes overlapping reservations even across different slot IDs.
    const [bank, client, practitioner, lock, appointments] = await Promise.all([
      free ? Promise.resolve(null) : gateway ? tx.get(db.doc('paymentGatewayOrders/' + verification.gatewayOrderId)) : tx.get(db.doc('bankTransactions/' + verification.bankTransactionId)), tx.get(db.doc('users/' + booking.get('clientId'))),
      tx.get(db.doc('users/' + s.practitionerId)), tx.get(lockRef),
      tx.get(db.collection('bookings').where('affiliateId', '==', s.practitionerId).where('status', 'in', ['confirmed', 'rescheduled']).limit(501)),
    ]);
    if (free) {
      if (requestPrice(booking.get('serviceId'), catalogServices).amount !== 0) throw new RequestError(409, 'The enabled service is no longer free. No paid booking can use this path.');
    } else if (gateway) {
      const order = bank?.data();
      if (!order || order.status !== 'paid' || order.id !== verification.gatewayOrderId || order.bookingId !== id ||
          order.amountPaise !== Math.round(booking.get('amount') * 100) || order.currency !== 'INR' ||
          typeof order.paymentReference !== 'string' || !order.paymentReference || order.paymentReference !== verification.paymentReference ||
          !Number.isFinite(Date.parse(verification.verifiedAt)) || !Number.isFinite(Date.parse(order.verifiedAt))) throw new RequestError(409, 'Gateway payment evidence no longer matches this booking.');
    } else {
      const credit = bank?.data();
      assertBankEvidence(credit, claim.data()!, id);
      if (credit?.matchedBookingId !== id || claim.get('amountPaise') !== Math.round(booking.get('amount') * 100) || booking.get('currency') !== 'INR') throw new RequestError(409, 'Payment evidence no longer matches this booking.');
    }
    if (!client.exists || client.get('id') !== booking.get('clientId') || client.get('role') !== 'client' ||
        !isActiveStatus(client.get('activeStatus')) || !consentEvidenceCurrent(client.data()!, booking.get('consentSnapshot'))) throw new RequestError(409, 'Current client eligibility and per-request consent after the last withdrawal are required.');
    if (!practitioner.exists || practitioner.get('role') !== 'affiliate' || !isActiveStatus(practitioner.get('activeStatus')) || service?.isActive !== true || service?.visionPricing?.serviceEnabled !== true) throw new RequestError(409, 'Service or practitioner is unavailable.');
    if (appointments.size >= 501) throw new RequestError(503, 'Schedule history requires review before confirmation.');
    for (const appointment of appointments.docs) {
      if (!['confirmed','rescheduled'].includes(appointment.get('status'))) continue;
      const start = appointment.get('appointmentStartAt');
      const end = appointment.get('appointmentEndAt');
      if (!canonicalInstant(start) || !canonicalInstant(end) || end <= start) throw new RequestError(409, 'An existing appointment needs schedule migration before availability can be verified.');
      if (overlaps(s.startAt, s.endAt, start, end)) throw new RequestError(409, 'The practitioner already has an overlapping appointment.');
    }
    const now = new Date().toISOString();
    const version = b.version + 1;
    tx.set(lockRef, { revision: (lock.get('revision') || 0) + 1, updatedAt:now });
    tx.update(slotRef, { bookingId:id, reservedAt:now, reservedBy:uid });
    tx.update(ref, { version, status:'confirmed',
      ...(free ? {paymentStatus:'not_required'} : {}),
      confirmationBasis: { kind:free ? 'free_enabled_service' : gateway ? 'payment_gateway_verified' : 'manual_upi_reconciled', checkedAt:now }, updatedAt:now, confirmedBy:uid, confirmedAt:now,
      appointmentStartAt:s.startAt, appointmentEndAt:s.endAt, appointmentTimezone:s.timezone, slotId:b.slotId,
      date:s.startAt.slice(0,10), timeSlot:s.startAt.slice(11,16), affiliateId:s.practitionerId, affiliateName:practitioner.get('name') || 'Assigned practitioner' });
    tx.create(eventRef, { bookingId:id, action:'appointment_confirmed', actorUid:uid, source:'studio', digest, version,
      previousStatus:'pending_verification', newStatus:'confirmed', createdAt:now, slotId:b.slotId, confirmationBasis:free ? 'free_enabled_service' : gateway ? 'payment_gateway_verified' : 'manual_upi_reconciled',
      ...(free ? {} : gateway ? { paymentMethod:'payment_gateway_verified', gatewayOrderId:verification.gatewayOrderId, paymentReference:verification.paymentReference } : { paymentMethod:'manual_upi_reconciled', bankTransactionId:verification.bankTransactionId }), notes:b.notes.trim(), startAt:s.startAt, endAt:s.endAt });
    tx.create(db.doc('adminNotifications/' + eventId), { bookingId:id, kind:'booking_confirmed', title:'Appointment confirmed', body:free ? 'Free-service eligibility and availability checks passed. Open Studio for details.' : 'Payment and availability checks passed. Open Studio for details.', createdAt:now, readBy:[] });
    signalChange(db, tx, 'studioSignals/slots');
    return { success:true, version };
  });
}
