import { parseRequestReceipt, requestReceiptText } from '../services/studio/bookingRequests';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BookingWizard } from '../components/public/BookingWizard';
import { DEMO_SETTINGS } from '../services/demoData';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_STEPS,
  firstWizardError,
  requestableService,
  wizardStepError,
  type WizardFields,
} from '../shared/bookingWizard';
import { DEMO_SERVICES } from '../services/demoData';
import { consentEvidenceCurrent } from '../server/consentEligibility';
const fields: WizardFields = {
  service: { ...DEMO_SERVICES[1], price: 499 },
  signedIn: true,
  name: 'Client',
  phone: '',
  date: '2099-01-01',
  time: '14:00',
  birthDate: '2000-01-01',
  birthTime: '12:00',
  birthCity: 'City',
  latitude: 0,
  longitude: 0,
  intention: '',
  consent: true,
  nonMedical: true,
  whatsappConsent: false,
};
test('five stages end in consent and review', () => {
  assert.equal(BOOKING_STEPS.length, 5);
  assert.equal(BOOKING_STEPS.at(-1), 'Consent & Final Review');
  assert.equal(firstWizardError(fields), null);
});
test('requestable services preserve medical locks, including enabled-looking spoofed IDs', () => {
  assert.equal(requestableService(fields.service), true);
  for (const id of ['service-m', 'service-ma', 'service-mca', 'service-mac', 'constructor'])
    assert.equal(requestableService({ ...fields.service!, id, isActive: true }), false);
  assert.equal(requestableService({ ...fields.service!, isActive: false }), false);
  assert.equal(requestableService(undefined), false);
  assert.equal(requestableService({ ...fields.service!, price: 0 }), true);
});
test('contact, schedule, birth, consent and optional fields validate before progression', () => {
  for (const [step, change] of [
    [2, { date: '2099-02-30' }],
    [2, { date: '2000-01-01' }],
    [2, { time: '25:00' }],
    [3, { signedIn: false }],
    [3, { name: ' ' }],
    [3, { phone: '9876543210' }],
    [3, { whatsappConsent: true }],
    [4, { latitude: '' }],
    [4, { longitude: 181 }],
    [4, { birthDate: '2099-01-01' }],
    [4, { birthTime: '99:00' }],
    [4, { birthCity: '' }],
    [4, { intention: 'x'.repeat(1001) }],
    [5, { consent: false }],
    [5, { nonMedical: false }],
  ] as const)
    assert.notEqual(wizardStepError(step, { ...fields, ...change }), '');
  assert.equal(
    wizardStepError(3, { ...fields, phone: '+91 98765 43210', whatsappConsent: true }),
    ''
  );
  assert.equal(wizardStepError(2, fields), '');
  assert.equal(wizardStepError(4, fields), '');
  assert.equal(firstWizardError({ ...fields, name: '', consent: false })?.step, 3);
});
test('withdrawal invalidates old per-request consent after account regrant', () => {
  const snapshot = {
    version: 'v2.4',
    disclaimerAcknowledged: true,
    agreedAt: '2026-01-01T12:00:00.000Z',
  };
  assert.equal(consentEvidenceCurrent({ consentGiven: true }, snapshot), true);
  assert.equal(
    consentEvidenceCurrent(
      { consentGiven: true, createdAt: { toMillis: () => Date.parse('2026-01-02T00:00:00Z') } },
      snapshot
    ),
    false
  );
  assert.equal(
    consentEvidenceCurrent(
      {
        consentGiven: true,
        lastConsentWithdrawalAt: { toMillis: () => Date.parse('2026-01-02T00:00:00Z') },
      },
      snapshot
    ),
    false
  );
  assert.equal(
    consentEvidenceCurrent({ consentGiven: false, consentWithdrawn: true }, snapshot),
    false
  );
  assert.equal(
    consentEvidenceCurrent({ consentGiven: true, lastConsentWithdrawalAt: 'not-a-date' }, snapshot),
    false
  );
  assert.equal(
    consentEvidenceCurrent(
      { consentGiven: true, lastConsentWithdrawalAt: '2025-01-01T00:00:00Z' },
      snapshot
    ),
    true
  );
});

test('wizard renders six service choices with locks and a consistent five-stage progress indicator', () => {
  const html = renderToStaticMarkup(
    React.createElement(BookingWizard, {
      services: DEMO_SERVICES,
      practitioners: [],
      settings: DEMO_SETTINGS,
      onBookingCompleted: () => {},
      onCancel: () => {},
      reducedMotion: true,
    })
  );
  assert.match(html, /Step 1 of 5/);
  assert.match(html, /Request progress/);
  assert.equal((html.match(/Coming soon · unavailable/g) || []).length, 4);
  assert.match(html, /Submitting a request does not confirm an appointment/);
  assert.doesNotMatch(html, /type="password"/);
});
test('empty service catalog renders a safe empty state instead of crashing', () => {
  const html = renderToStaticMarkup(
    React.createElement(BookingWizard, {
      services: [],
      practitioners: [],
      settings: DEMO_SETTINGS,
      onBookingCompleted: () => {},
      onCancel: () => {},
      reducedMotion: true,
    })
  );
  assert.match(html, /No services available/);
});

test('replayed booking receipts accept persisted statuses and display actual status without pending claims',()=>{
  for(const status of ['pending_verification','confirmed','rescheduled','completed','cancelled'])for(const paymentStatus of ['pending','paid','refunded','not_required']) {
    const receipt=parseRequestReceipt({id:'replay-booking',status,paymentStatus,amount:499});
    const text=requestReceiptText(receipt);
    if(status==='pending_verification'&&paymentStatus==='pending') {
      assert.match(text.heading,/awaiting administrator review/);assert.match(text.description,/no payment was collected/);
    } else {
      assert.ok(text.description.includes(status.replaceAll('_',' ')));
      assert.ok(text.description.includes(paymentStatus.replaceAll('_',' ')));
      assert.doesNotMatch(text.description,/not confirmed|no payment|awaiting/);
      assert.equal(text.payment,paymentStatus.replaceAll('_',' '));
    }
  }
  for(const data of [null,{}, {id:'x',status:'unknown',paymentStatus:'pending'}, {id:'x',status:'confirmed',paymentStatus:'unknown'}, {id:'',status:'confirmed',paymentStatus:'paid'}]) assert.throws(()=>parseRequestReceipt(data),/Unexpected request response/);
});
