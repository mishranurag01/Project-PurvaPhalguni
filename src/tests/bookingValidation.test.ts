import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRequest, requestPrice } from '../server/bookingValidation';
import { permittedBookingAction } from '../server/bookingManagement';
import type { BookingSession } from '../types/practice';
const input = { workflow:'unpaid_request', idempotencyKey:'unit-request-key-001', consultationMode:'in_person', communicationChannel:'', serviceId:'service-a', clientName:'Client', clientPhone:'+91 98765 43210', whatsappConsent:true, date:'2099-01-01', time:'14:00', timezone:'Etc/UTC', consentVersion:'v2.4', consentAccepted:true, nonMedicalConfirmed:true, clientIntention:'', birthDetails: {date:'2000-01-01',time:'12:00',city:'City',latitude:12,longitude:77} };
test('request validates dates, UTC preference, phone, consent and forbidden payment fields', () => {
  const valid = normalizeRequest(input);
  assert.equal(valid.clientPhone, '+919876543210');
  assert.equal(valid.consultationMode, 'in_person');
  assert.equal(valid.communicationChannel, undefined);
  const { consultationMode: _mode, communicationChannel: _channel, ...legacy } = input;
  assert.equal(normalizeRequest(legacy).consultationMode, 'in_person');
  assert.equal(normalizeRequest({...input,consultationMode:'online_text',communicationChannel:'telegram'}).communicationChannel,'telegram');
  assert.equal(normalizeRequest({...input,consultationMode:'online_text',communicationChannel:'email'}).communicationChannel,'email');
  assert.throws(() => normalizeRequest({...input,consultationMode:'online_text'}));
  assert.throws(() => normalizeRequest({...input,clientPhone:'',whatsappConsent:false,consultationMode:'online_text',communicationChannel:'whatsapp'}));
  assert.throws(() => normalizeRequest({...input,consultationMode:'online_video'}));
  assert.throws(() => normalizeRequest({...input,consultationMode:'in_person',communicationChannel:'whatsapp'}));
  assert.equal(valid.requestedStartAt,'2099-01-01T14:00:00.000Z');
  for (const change of [{date:'2099-02-30'},{time:'25:00'},{timezone:'America/Invalid'},{clientPhone:'9876543210'},{consentVersion:'old'},{consentAccepted:false},{amount:1},{paymentStatus:'paid'},{birthDetails:{...input.birthDetails,latitude:91}}]) assert.throws(() => normalizeRequest({...input,...change}));
});
test('pricing and availability follow the administrator-published catalog for all six services', async () => {
  const { DEMO_SERVICES } = await import('../services/demoData');
  for (const source of DEMO_SERVICES) {
    const enabled = { ...source, isActive:true, visionPricing:{ ...source.visionPricing!, serviceEnabled:true } };
    assert.equal(requestPrice(source.id,[enabled]).name,source.name);
    assert.equal(requestPrice(source.id,[enabled]).code,source.code);
    assert.equal(requestPrice(source.id,[enabled]).amount,source.price);
    assert.throws(() => requestPrice(source.id,[{ ...enabled, isActive:false }]));
    assert.throws(() => requestPrice(source.id,[{ ...enabled, visionPricing:{ ...enabled.visionPricing, serviceEnabled:false } }]));
  }
  const service = {id:'service-a',code:'A',name:'Astrology',isActive:true,currency:'INR',price:499,visionPricing:{original:799,discounted:499,festive:9,serviceEnabled:true}};
  assert.equal(requestPrice('service-a',[service]).amount,499);
  assert.equal(requestPrice('service-a',[{...service,price:9,visionPricing:{...service.visionPricing,activeTier:'festive'}}]).amount,9);
  for (const changed of [{price:1},{currency:'USD'},{isActive:false},{visionPricing:{...service.visionPricing,serviceEnabled:false}},{price:0.1,visionPricing:{...service.visionPricing,discounted:0.1}}]) assert.throws(() => requestPrice('service-a',[{...service,...changed}]));
  assert.throws(() => requestPrice('service-a',undefined));
  assert.throws(() => requestPrice('constructor',[{...service,id:'constructor'}]));
});
test('legacy public catalog rows with null or absent service codes retain canonical identity', async () => {
  const { DEMO_SERVICES } = await import('../services/demoData');
  for (const source of DEMO_SERVICES) {
    const legacy = { ...source, code: null, isActive: true, visionPricing: { ...source.visionPricing!, serviceEnabled: true } };
    assert.equal(requestPrice(source.id, [legacy]).code, source.code);
    assert.equal(requestPrice(source.id, [legacy]).name, source.name);
    const withoutCode = { ...legacy } as Record<string, unknown>;
    delete withoutCode.code;
    assert.equal(requestPrice(source.id, [withoutCode]).code, source.code);
    assert.throws(() => requestPrice(source.id, [{ ...legacy, code: 'WRONG' }]));
  }
});

test('explicit action matrix never enables confirmation, payment, or scheduling bypass', () => {
  const statuses: BookingSession['status'][] = ['pending_verification','confirmed','rescheduled','completed','cancelled'];
  for (const status of statuses) for (const action of ['review','cancel','confirm','reschedule','complete','paid']) assert.equal(permittedBookingAction(status, action),status === 'pending_verification' && ['review','cancel'].includes(action));
});

test('booking read model supports ISO and Firestore timestamps without inventing legacy currency', async () => {
  const { bookingFromRecord } = await import('../services/studio/bookingModel');
  const record = { status:'pending_verification', paymentStatus:'pending', amount:499, createdAt:{toDate:() => new Date('2026-10-30T12:00:00Z')} };
  const booking = bookingFromRecord('legacy', record);
  assert.equal(booking.createdAt,'2026-10-30T12:00:00.000Z');
  assert.equal(booking.currency,undefined);
  assert.equal(booking.clientName,'');
  assert.throws(() => bookingFromRecord('broken',{status:'paid',amount:0}));
});

test('IST preferences convert to UTC without changing the requested wall time', () => { const result = normalizeRequest({...input, timezone:'Asia/Kolkata'}); assert.equal(result.requestedStartAt, '2099-01-01T08:30:00.000Z'); assert.equal(result.time, '14:00'); assert.equal(result.timezone, 'Asia/Kolkata'); });

test('IST conversion crosses UTC date boundaries correctly', () => { const result = normalizeRequest({...input, time:'00:15', timezone:'Asia/Kolkata'}); assert.equal(result.requestedStartAt, '2098-12-31T18:45:00.000Z'); });

test('server birth errors match shared client rules and reject partial/invalid coordinates', () => {
  for (const [change, message] of [
    [{date:''},'Enter your date of birth.'],
    [{date:'2001-02-29'},'Enter a valid calendar date of birth.'],
    [{date:'2099-11-19'},'Date of birth cannot be in the future.'],
    [{time:''},'Select your birth time.'],
    [{time:'12:60'},'Select a valid birth time, including AM or PM.'],
    [{city:''},'Select your birth location from the suggestions.'],
    [{latitude:28,longitude:undefined},'Birth location coordinates are invalid. Choose the location again.'],
    [{latitude:undefined,longitude:undefined},'Choose a birth location with coordinates from the suggestions.'],
    [{latitude:NaN},'Birth location coordinates are invalid. Choose the location again.'],
  ] as const) assert.throws(()=>normalizeRequest({...input,birthDetails:{...input.birthDetails,...change}}), error => error instanceof Error && error.message === message);
  assert.throws(()=>normalizeRequest({...input,birthDetails:{date:'2000-01-01',time:'00:00',city:'Jaunapur, South Delhi, Delhi, India'}}),/Choose a birth location with coordinates from the suggestions/);
  assert.equal(normalizeRequest({...input,birthDetails:{date:'2000-01-01',time:'00:00',city:'New Delhi, Central Delhi, Delhi, India',latitude:28.6139,longitude:77.2090}}).birthDetails.time,'00:00');
});

 test('demo free service pricing agrees with the trusted active catalog tier', async () => {
  const {DEMO_SERVICES} = await import('../services/demoData');
  for (const service of DEMO_SERVICES.filter(service=>['service-a','service-c'].includes(service.id))) assert.equal(requestPrice(service.id,DEMO_SERVICES).amount,service.price);
});
