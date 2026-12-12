import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MonitoringDashboard } from '../components/admin/MonitoringDashboard';
import type { BookingSession } from '../types/practice';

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
    date: '2099-01-20',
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

const verified = booking({
  id: 'booking-verified',
  publicReference: 'PF-2002',
  paymentStatus: 'paid',
  status: 'completed',
  date: '2026-12-01',
  paymentVerification: {
    method: 'payment_gateway_verified',
    gatewayOrderId: 'order-77',
    providerReference: 'pay_77',
    verifiedAt: '2026-12-01T09:00:00.000Z',
  },
});

test('monitoring dashboard reports stored states and separates verified payments', () => {
  const markup = renderToStaticMarkup(
    <MonitoringDashboard
      bookings={[booking(), verified]}
      loading={false}
      error=""
      onOpenBooking={() => {}}
    />,
  );
  assert.match(markup, /Gateway-verified payments/);
  assert.match(markup, /Payment pending/);
  assert.match(markup, /Paid — verified by the payment provider/);
  assert.match(markup, /PF-2002/);
  assert.match(markup, /Inspect booking/);
  assert.match(markup, /Page 1 of 1/);
  assert.match(markup, /No integrity or stale-operation warnings|Payment window closed/);
  assert.doesNotMatch(markup, /undefined/);
});

test('an unproven paid record is never rendered as a verified payment', () => {
  const markup = renderToStaticMarkup(
    <MonitoringDashboard
      bookings={[booking({ paymentStatus: 'paid' })]}
      loading={false}
      error=""
      onOpenBooking={() => {}}
    />,
  );
  assert.doesNotMatch(markup, /Paid — verified by the payment provider/);
  assert.match(markup, /Recorded paid — verification evidence missing/);
  assert.match(markup, /Marked paid without dated verification evidence\./);
});

test('monitoring distinguishes unavailable data from clean records and shows no invented figures', () => {
  const unavailable = renderToStaticMarkup(
    <MonitoringDashboard
      bookings={[]}
      loading={false}
      error="Persistent bookings unavailable. Check sign-in, permissions and connection."
      onOpenBooking={() => {}}
    />,
  );
  assert.match(unavailable, /Monitoring data unavailable/);
  assert.match(unavailable, /Warnings cannot be evaluated/);

  const empty = renderToStaticMarkup(
    <MonitoringDashboard bookings={[]} loading={false} error="" onOpenBooking={() => {}} />,
  );
  assert.match(empty, /No integrity or stale-operation warnings in the loaded records\./);
  assert.match(empty, /No bookings have been recorded yet\./);
  assert.doesNotMatch(empty, /success rate|platform healthy|99\.9/);
});
