import { assertTransactionAdmin } from './adminAuthorization';
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { RequestError } from './bookingValidation';
import type { BookingSession } from '../types/practice';

/** Only review and pending-request cancellation are enabled. No payment mutation. */
export function permittedBookingAction(status: BookingSession['status'], action: string): boolean {
  return status === 'pending_verification' && (action === 'review' || action === 'cancel');
}
export async function manageBooking(db: Firestore, uid: string, id: string, raw: unknown) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RequestError(400, 'Invalid booking action.');
  const body = raw as Record<string, unknown>;
  if (Object.keys(body).some(k => !['action','version','reason','operationId'].includes(k)) ||
    (typeof body.action !== 'string' || !['review', 'cancel'].includes(body.action)) || !Number.isSafeInteger(body.version) || Number(body.version) < 1 ||
    typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 500 ||
    typeof body.operationId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.operationId)) throw new RequestError(400, 'Provide a permitted action, version, reason and operation ID.');
  const reason = body.reason.trim();
  const action = String(body.action);
  const digest = createHash('sha256').update(JSON.stringify([uid, id, body.version, action, body.reason])).digest('hex');
  const eventId = createHash('sha256').update(id + ':' + body.operationId).digest('hex');
  return db.runTransaction(async tx => {
    await assertTransactionAdmin(db, tx, uid);
    const ref = db.collection('bookings').doc(id);
    const eventRef = db.collection('bookingEvents').doc(eventId);
    const [booking, event] = await Promise.all([tx.get(ref), tx.get(eventRef)]);
    if (event.exists) {
      if (event.get('digest') !== digest) throw new RequestError(409, 'Operation ID already used.');
      return { success: true, version: event.get('version') };
    }
    if (!booking.exists) throw new RequestError(404, 'Booking not found.');
    if (booking.get('version') !== body.version) throw new RequestError(409, 'Booking changed. Review the latest record.');
    if (!permittedBookingAction(booking.get('status'), action)) throw new RequestError(409, 'This action is not permitted. Confirmation requires trusted payment and validated scheduling.');
    const now = new Date().toISOString();
    const version = Number(body.version) + 1;
    const status = action === 'cancel' ? 'cancelled' : booking.get('status');
    tx.update(ref, { status, version, updatedAt: now, reviewedBy: uid, reviewedAt: now });
    tx.create(eventRef, { bookingId: id, actorUid: uid, createdAt: now, source: 'studio',
      action, reason, previousStatus: booking.get('status'), newStatus: status, digest, version });
    if (action === 'cancel') tx.create(db.collection('adminNotifications').doc(eventId), {
      bookingId: id, kind: 'booking_cancelled', title: 'Consultation request cancelled',
      body: 'Open Studio to review the request.', createdAt: now, readBy: [],
    });
    return { success: true, version };
  });
}
