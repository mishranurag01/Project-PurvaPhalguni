import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BookingSession } from '../types/practice';
import type { BookingPaymentView } from '../shared/bookingPayment';
import {
  bookingPhase,
  bookingWarnings,
  filterBookings,
  paymentStatusPresentation,
  summarizeBookings,
} from '../shared/dashboardPresentation';

const TODAY = '2026-12-06';

function booking(overrides: Partial<BookingSession> = {}): BookingSession {
  return {
    id: 'booking-1',
    publicReference: 'PF-1001',
    clientId: 'client-1',
    clientName: 'Asha Rao',
    clientEmail: 'asha@example.test',
    affiliateId: 'affiliate-1',
    affiliateName: 'Anurag Mishra',
    serviceId: 'svc-1',
    serviceCode: 'M',
    serviceName: 'Vision Consultation',
    date: '2026-12-20',
    timeSlot: '10:00 IST',
    status: 'confirmed',
    paymentStatus: 'pending',
    amount: 260,
    currency: 'INR',
    clientIntention: 'Career direction',
    birthDetailsSnapshot: { date: '1990-01-01', time: '04:30', city: 'Pune' },
    consentSnapshot: { agreedAt: '2026-12-01T00:00:00.000Z', version: '1', disclaimerAcknowledged: true },
    createdAt: '2026-12-01T00:00:00.000Z',
    consultationMode: 'online_text',
    communicationChannel: 'whatsapp',
    ...overrides,
  };
}

function paymentView(overrides: Partial<BookingPaymentView> = {}): BookingPaymentView {
  return {
    bookingId: 'booking-1',
    publicReference: 'PF-1001',
    expiresAt: '2026-12-08T00:00:00.000Z',
    paymentReference: 'PF-1001',
    serviceName: 'Vision Consultation',
    description: '',
    amountPaise: 26000,
    currency: 'INR',
    appointmentStatus: 'confirmed',
    preferredDate: '2026-12-20',
    preferredTime: '10:00',
    timezone: 'Asia/Kolkata',
    version: 1,
    status: 'pending',
    verification: null,
    gateway: null,
    legacyClaim: null,
    receiptReady: false,
    message: '',
    ...overrides,
  };
}

test('booking phase follows the stored date and status', () => {
  assert.equal(bookingPhase(booking({ date: TODAY }), TODAY), 'active');
  assert.equal(bookingPhase(booking({ date: '2026-12-20' }), TODAY), 'upcoming');
  assert.equal(bookingPhase(booking({ date: '2026-12-01', status: 'confirmed' }), TODAY), 'overdue');
  assert.equal(bookingPhase(booking({ status: 'completed', date: '2026-12-01' }), TODAY), 'completed');
  assert.equal(bookingPhase(booking({ status: 'cancelled' }), TODAY), 'cancelled');
  assert.equal(bookingPhase(booking({ status: 'pending_verification' }), TODAY), 'awaiting_confirmation');
});

test('a payment is never presented as verified without trusted evidence', () => {
  const pending = paymentStatusPresentation(booking());
  assert.equal(pending.verified, false);
  assert.equal(pending.key, 'pending');

  const gatewayPaid = paymentStatusPresentation(
    booking({
      paymentStatus: 'paid',
      paymentVerification: {
        method: 'payment_gateway_verified',
        gatewayOrderId: 'order-9',
        verifiedAt: '2026-12-02T10:00:00.000Z',
      },
    }),
  );
  assert.equal(gatewayPaid.verified, true);
  assert.match(gatewayPaid.detail, /order-9/);

  const legacyPaid = paymentStatusPresentation(
    booking({
      paymentStatus: 'paid',
      paymentVerification: { method: 'manual_upi_reconciled', verifiedAt: '2026-01-01T00:00:00.000Z' },
    }),
  );
  assert.equal(legacyPaid.verified, false);
  assert.equal(legacyPaid.key, 'legacy_paid');

  const unprovenPaid = paymentStatusPresentation(booking({ paymentStatus: 'paid' }));
  assert.equal(unprovenPaid.verified, false);
  assert.equal(unprovenPaid.key, 'unverified_paid');

  assert.equal(paymentStatusPresentation(booking({ amount: 0, paymentStatus: 'not_required' })).key, 'free');
});

test('the server payment view overrides the booking hint, including failure and expiry', () => {
  const paidHint = booking({
    paymentStatus: 'paid',
    paymentVerification: {
      method: 'payment_gateway_verified',
      gatewayOrderId: 'order-9',
      verifiedAt: '2026-12-02T10:00:00.000Z',
    },
  });
  const expired = paymentStatusPresentation(paidHint, paymentView({ status: 'expired' }));
  assert.equal(expired.verified, false);
  assert.equal(expired.key, 'expired');

  const failed = paymentStatusPresentation(booking(), paymentView({ status: 'failed' }));
  assert.equal(failed.verified, false);
  assert.equal(failed.key, 'failed');

  const verified = paymentStatusPresentation(
    booking({ paymentStatus: 'paid' }),
    paymentView({
      status: 'verified',
      receiptReady: true,
      verification: { method: 'payment_gateway_verified', verifiedAt: '2026-12-03T00:00:00.000Z' },
      gateway: { orderId: 'order-10', status: 'paid', updatedAt: null },
    }),
  );
  assert.equal(verified.verified, true);
  assert.match(verified.detail, /order-10/);
});

test('summary counts every booking exactly once and separates payment truth', () => {
  const rows = [
    booking({ id: 'a', date: '2026-12-20' }),
    booking({ id: 'b', date: TODAY }),
    booking({ id: 'c', status: 'completed', date: '2026-12-01', paymentStatus: 'paid', paymentVerification: { method: 'payment_gateway_verified', gatewayOrderId: 'o-1', verifiedAt: '2026-12-01T00:00:00.000Z' } }),
    booking({ id: 'd', status: 'cancelled' }),
    booking({ id: 'e', amount: 0, paymentStatus: 'not_required' }),
    booking({ id: 'f', status: 'pending_verification' }),
  ];
  const summary = summarizeBookings(rows, TODAY);
  assert.equal(summary.total, 6);
  assert.equal(summary.upcoming, 2);
  assert.equal(summary.active, 1);
  assert.equal(summary.completed, 1);
  assert.equal(summary.cancelled, 1);
  assert.equal(summary.awaiting_confirmation, 1);
  assert.equal(summary.verifiedPayments, 1);
  assert.equal(summary.freeBookings, 1);
  assert.equal(summary.pendingPayments, 4);
});

test('filters search reference, phase and sort without changing the source array', () => {
  const rows = [
    booking({ id: 'a', publicReference: 'PF-1', serviceName: 'Vision Consultation', date: '2026-12-20' }),
    booking({ id: 'b', publicReference: 'PF-2', serviceName: 'Career Reading', date: '2026-12-10' }),
    booking({ id: 'c', publicReference: 'PF-3', serviceName: 'Vision Consultation', status: 'completed', date: '2026-11-01' }),
  ];
  const original = rows.map((row) => row.id);
  assert.deepEqual(
    filterBookings(rows, { query: 'career' }, TODAY).map((row) => row.id),
    ['b'],
  );
  assert.deepEqual(
    filterBookings(rows, { phase: 'completed' }, TODAY).map((row) => row.id),
    ['c'],
  );
  assert.deepEqual(
    filterBookings(rows, { sort: 'date-asc' }, TODAY).map((row) => row.id),
    ['c', 'b', 'a'],
  );
  assert.deepEqual(rows.map((row) => row.id), original);
});

test('warnings are derived only from stored records', () => {
  const rows = [
    booking({ id: 'a', publicReference: 'PF-A', paymentStatus: 'paid' }),
    booking({
      id: 'b',
      publicReference: 'PF-B',
      paymentStatus: 'pending',
      paymentExpiresAt: '2026-12-01T00:00:00.000Z',
    }),
    booking({ id: 'c', publicReference: 'PF-C', date: '2026-12-01' }),
    booking({ id: 'd', publicReference: 'PF-D', affiliateId: 'unassigned', affiliateName: 'Unassigned' }),
    booking({ id: 'e', publicReference: 'PF-E', status: 'completed' }),
  ];
  const warnings = bookingWarnings(rows, TODAY, new Date('2026-12-06T12:00:00.000Z'));
  const messages = warnings.map((warning) => `${warning.reference}:${warning.message}`);
  assert.ok(messages.includes('PF-A:Marked paid without dated verification evidence.'));
  assert.ok(messages.includes('PF-B:Payment window closed without a verified payment.'));
  assert.ok(messages.includes('PF-C:Confirmed booking date has passed without a completion record.'));
  assert.ok(messages.includes('PF-D:Confirmed booking has no practitioner assigned.'));
  assert.equal(warnings.some((warning) => warning.reference === 'PF-E'), false);
});
