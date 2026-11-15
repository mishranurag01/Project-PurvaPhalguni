import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRequest, requestPrice } from '../server/bookingValidation';
import { permittedBookingAction } from '../server/bookingManagement';
import type { BookingSession } from '../types/practice';
const input = { workflow:'unpaid_request', idempotencyKey:'unit-request-key-001', serviceId:'service-a', clientName:'Client', clientPhone:'+91 98765 43210', whatsappConsent:true, date:'2099-01-01', time:'14:00', timezone:'Etc/UTC', consentVersion:'v2.4', consentAccepted:true, nonMedicalConfirmed:true, clientIntention:'', birthDetails: {date:'2000-01-01',time:'12:00',city:'City',latitude:12,longitude:77} };
test('request validates dates, UTC preference, phone, consent and forbidden payment fields', () => {
  const valid = normalizeRequest(input);
  assert.equal(valid.clientPhone, '+919876543210');
  assert.equal(valid.requestedStartAt,'2099-01-01T14:00:00.000Z');
  for (const change of [{date:'2099-02-30'},{time:'25:00'},{timezone:'America/Invalid'},{clientPhone:'9876543210'},{consentVersion:'old'},{consentAccepted:false},{amount:1},{paymentStatus:'paid'},{birthDetails:{...input.birthDetails,latitude:91}}]) assert.throws(() => normalizeRequest({...input,...change}));
});
test('pricing uses catalog active tier, preserves locked services and fails closed', () => {
  const service = {id:'service-a',isActive:true,currency:'INR',price:499,visionPricing:{original:799,discounted:499,festive:9,serviceEnabled:true}};
  assert.equal(requestPrice('service-a',[service]).amount,499);
  assert.equal(requestPrice('service-a',[{...service,price:9,visionPricing:{...service.visionPricing,activeTier:'festive'}}]).amount,9);
  for (const changed of [{price:1},{currency:'USD'},{isActive:false},{visionPricing:{...service.visionPricing,serviceEnabled:false}},{price:0.1,visionPricing:{...service.visionPricing,discounted:0.1}}]) assert.throws(() => requestPrice('service-a',[{...service,...changed}]));
  assert.throws(() => requestPrice('service-m',[{...service,id:'service-m'}]));
  assert.throws(() => requestPrice('service-a',undefined));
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
