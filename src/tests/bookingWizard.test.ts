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
  preferredTimeIsPast,
  type WizardFields,
} from '../shared/bookingWizard';
import { DEMO_SERVICES } from '../services/demoData';
import { consentEvidenceCurrent } from '../server/consentEligibility';
const fields: WizardFields = {
  consultationMode: 'in_person',
  communicationChannel: '',
  service: { ...DEMO_SERVICES[1], price: 499 },
  signedIn: true,
  name: 'Client',
  phone: '',
  date: '2099-01-01',
  time: '14:00',
  birthDate: '2000-01-01',
  birthTime: '12:00',
  birthCity: 'City',
  latitude: 28.6139,
  longitude: 77.2090,
  intention: '',
  consent: true,
  nonMedical: true,
  whatsappConsent: false,
};
test('six stages end in payment and read-only receipt', () => {
  assert.equal(BOOKING_STEPS.length, 6);
  assert.equal(BOOKING_STEPS.at(-1), 'Receipt / Confirmation');
  assert.equal(firstWizardError(fields), null);
});
test('same-day appointment times are disabled using India Standard Time', () => {
  const now = Date.parse('2026-12-07T10:00:00+05:30');
  assert.equal(preferredTimeIsPast('2026-12-07','09:30',now),true);
  assert.equal(preferredTimeIsPast('2026-12-07','10:00',now),true);
  assert.equal(preferredTimeIsPast('2026-12-07','11:00',now),false);
  assert.equal(preferredTimeIsPast('2026-12-08','09:30',now),false);
  assert.equal(preferredTimeIsPast('2026-12-07','invalid',now),false);
});
test('consultation modes require an available mode and a channel only for text consultations', () => {
  assert.notEqual(wizardStepError(1, { ...fields, consultationMode: '' }), '');
  assert.notEqual(wizardStepError(1, { ...fields, consultationMode: 'online_text', communicationChannel: '' }), '');
  for (const channel of ['whatsapp', 'telegram', 'email'] as const)
    assert.equal(wizardStepError(1, { ...fields, consultationMode: 'online_text', communicationChannel: channel }), '');
  assert.notEqual(wizardStepError(3, { ...fields, consultationMode: 'online_text', communicationChannel: 'whatsapp', phone: '' }), '');
  assert.equal(wizardStepError(3, { ...fields, consultationMode: 'online_text', communicationChannel: 'whatsapp', phone: '+919876543210' }), '');
  assert.notEqual(wizardStepError(1, { ...fields, consultationMode: 'online_video' as never }), '');
  assert.notEqual(wizardStepError(1, { ...fields, consultationMode: 'in_person', communicationChannel: 'email' }), '');
});

test('all six supported services become requestable only when the published admin catalog enables them', () => {
  assert.equal(requestableService(fields.service), true);
  for (const service of DEMO_SERVICES) {
    const enabled = { ...service, isActive: true };
    assert.equal(requestableService(enabled), true, service.id);
    assert.equal(requestableService({ ...enabled, isActive: false }), false, service.id);
  }
  assert.equal(requestableService({ ...fields.service!, id: 'constructor', isActive: true }), false);
  assert.equal(requestableService(undefined), false);
  assert.equal(requestableService({ ...fields.service!, price: 0 }), false);
});
test('booking progression rejects a selected service while its booking availability is closed', () => {
  const unavailable = { ...fields, service: { ...fields.service!, isActive: false } };
  assert.match(wizardStepError(1, unavailable), /currently unavailable for new bookings/i);
  assert.notEqual(firstWizardError(unavailable), null);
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
    [4, { birthDate: '2099-01-01' }],
    [4, { birthTime: '99:00' }],
    [4, { birthCity: '' }],
    [4, { latitude: undefined, longitude: undefined }],
    [4, { intention: 'x'.repeat(1001) }],
    [4, { consent: false }],
    [4, { nonMedical: false }],
  ] as const)
    assert.notEqual(wizardStepError(step, { ...fields, ...change }), '');
  assert.equal(
    wizardStepError(3, { ...fields, phone: '+91 98765 43210', whatsappConsent: true }),
    ''
  );
  assert.equal(wizardStepError(1, fields), '');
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

test('wizard renders six service choices with locks and a consistent six-stage progress indicator', () => {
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
  assert.match(html, /Step 1 of 6/);
  assert.match(html, /In-person consultation/);
  assert.match(html, /Online consultation — Text/);
  assert.match(html, /Online consultation — Video call/);
  assert.match(html, /Currently unavailable/);
  assert.match(html, /Request progress/);
  assert.equal((html.match(/Coming soon · unavailable/g) || []).length, 4);
  assert.match(html, /Submitting a request does not confirm an appointment/);
  assert.doesNotMatch(html, /type="password"/);
});
test('a service selected from the public catalogue opens its unavailable booking context without enabling progression', () => {
  const unavailable = DEMO_SERVICES.find(service => service.id === 'service-m')!;
  const html = renderToStaticMarkup(React.createElement(BookingWizard, {
    services: DEMO_SERVICES, preselectedService: unavailable, practitioners: [], settings: DEMO_SETTINGS,
    onBookingCompleted: () => {}, onCancel: () => {}, reducedMotion: true,
  }));
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Coming Soon — Currently Unavailable/);
  assert.match(html, /new booking requests and payments are not open yet/i);
  assert.match(html, /This service is currently unavailable for new bookings/);
  const selectedButton = html.match(/<button\b(?=[^>]*aria-pressed="true")[^>]*>/)?.[0] || "";
  assert.ok(selectedButton, "The unavailable preselected service remains selected in the wizard.");
  assert.match(selectedButton, /aria-disabled="true"/);
  assert.doesNotMatch(selectedButton, /\sdisabled(?:=|\s|>)/);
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
    const receipt=parseRequestReceipt({id:'replay-booking',publicReference:'PF26-ABCDEFGH',status,paymentStatus,amount:499});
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

test('birth validation reports individual missing, invalid and future values consistently', async () => {
  const {birthIssue, calendarToday, calendarDateValid, birthTime24} = await import('../shared/birthValidation');
  const now = Date.parse('2026-11-16T00:00:00+05:30');
  const good = {date:'2000-02-29',time:'00:00',city:'New Delhi, Central Delhi, Delhi, India',selected:true,latitude:28.6139,longitude:77.2090};
  for (const [change, field, message] of [
    [{date:''},'birthDate','Enter your date of birth.'],
    [{date:'2026-02-30'},'birthDate','Enter a valid calendar date of birth.'],
    [{date:'2026-11-19'},'birthDate','Date of birth cannot be in the future.'],
    [{time:''},'birthTime','Select your birth time.'],
    [{time:'24:00'},'birthTime','Select a valid birth time, including AM or PM.'],
    [{city:''},'birthCity','Select your birth location from the suggestions.'],
    [{selected:false},'birthCity','Choose a birth location again after editing it.'],
    [{latitude:undefined,longitude:undefined},'birthCity','Choose a birth location with coordinates from the suggestions.'],
    [{latitude:NaN,longitude:77},'birthCity','Birth location coordinates are invalid. Choose the location again.'],
    [{latitude:28,longitude:undefined},'birthCity','Birth location coordinates are invalid. Choose the location again.'],
  ] as const) assert.deepEqual(birthIssue({...good,...change},now), {field,message});
  assert.equal(birthIssue(good,now),null);
  assert.equal(birthIssue({...good,date:'2026-11-16'},now),null);
  assert.equal(calendarToday(Date.parse('2026-11-15T20:00:00Z')),'2026-11-16');
  for (const date of ['2025-02-29','1900-02-29','2000-04-31','0000-01-01','19/11/2026']) assert.equal(calendarDateValid(date),false);
  assert.equal(calendarDateValid('2000-02-29'),true);
  assert.equal(birthTime24(12,0,'AM'),'00:00');
  assert.equal(birthTime24(12,0,'PM'),'12:00');
  assert.equal(birthTime24(5,34,'AM'),'05:34');
  assert.equal(birthTime24(11,59,'PM'),'23:59');
  assert.throws(()=>birthTime24(0,60,'AM'));
});

test('a successful but outdated intake response never claims a reference was registered',()=>{
  const valid={id:'internal-request-id',publicReference:'PF26-ABCDEFGH',status:'pending_verification',paymentStatus:'pending',amount:499};
  assert.equal(parseRequestReceipt(valid).publicReference,'PF26-ABCDEFGH');
  for(const publicReference of [undefined,null,'',valid.id,'PF26-INVALID0'])
    assert.throws(()=>parseRequestReceipt({...valid,publicReference}),/may already be saved.*public reference/);
});
