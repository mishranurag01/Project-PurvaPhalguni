import { birthIssue, calendarDateValid } from "../shared/birthValidation";
import { PUBLISHED_CONSENT_VERSION } from '../shared/consentPolicy';
import type { BookingSession } from '../types/practice';
import { servicePriceDisplay, type ServicePriceConfig } from '../utils/servicePricing';
import { SERVICE_IDENTITIES } from '../shared/publicServiceCatalog';
import { SERVICE_PRESENTATION } from '../services/serviceCatalog';
export class RequestError extends Error { constructor(public status: number, message: string) { super(message); } }
export interface RequestInput {
  workflow: 'unpaid_request'; priceAcknowledgement?: string; idempotencyKey: string; publicReference?: string; draftRevision?: number; serviceId: string; clientName: string;
  consultationMode: 'in_person' | 'online_text'; communicationChannel?: 'whatsapp' | 'telegram' | 'email';
  clientPhone: string; practitionerPreference: string; whatsappConsent: boolean; date: string; time: string; timezone: 'Etc/UTC' | 'Asia/Kolkata';
  consentVersion: typeof PUBLISHED_CONSENT_VERSION; consentAccepted: true; nonMedicalConfirmed: true; clientIntention: string;
  birthDetails: BookingSession['birthDetailsSnapshot']; requestedStartAt: string;
}
function fail(message: string): never { throw new RequestError(400, message); }
function text(value: unknown, max: number, label: string, optional = false): string {
  if (typeof value !== 'string' || value.length > max || (!optional && !value.trim())) fail(`Invalid ${label}.`);
  return value.trim();
}
const validDate = calendarDateValid;
export function normalizeRequest(raw: unknown): RequestInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Invalid request.');
  const data = raw as Record<string, unknown>;
  const allowed = ['priceAcknowledgement','workflow','idempotencyKey','publicReference','draftRevision','serviceId','clientName','clientPhone','whatsappConsent','date','time','timezone','consentVersion','consentAccepted','nonMedicalConfirmed','clientIntention','birthDetails','practitionerPreference','consultationMode','communicationChannel'];
  if (Object.keys(data).some(key => !allowed.includes(key))) fail('Unexpected request field. Payment, price, identity and status cannot be supplied.');
  if (data.workflow !== 'unpaid_request' || data.consentAccepted !== true || data.nonMedicalConfirmed !== true || data.consentVersion !== PUBLISHED_CONSENT_VERSION) fail('Current informed consent and non-medical acknowledgment are required.');
  const idempotencyKey = text(data.idempotencyKey, 80, 'submission key');
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(idempotencyKey)) fail('Invalid submission key.');
  const publicReference = data.publicReference === undefined ? undefined : text(data.publicReference, 13, 'booking reference');
  if (publicReference && !/^PF\d{2}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(publicReference)) fail('Invalid booking reference.');
  if (publicReference && (!Number.isSafeInteger(data.draftRevision) || Number(data.draftRevision)<1)) fail('Reload the saved draft before continuing to payment.');
  const priceAcknowledgement=data.priceAcknowledgement===undefined?undefined:text(data.priceAcknowledgement,512,'price acknowledgement');
  const date = text(data.date, 10, 'requested date');
  const time = text(data.time, 5, 'requested time');
  // Preserve legacy UTC requests and convert new IST preferences to authoritative UTC instants.
  if (!validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !['Etc/UTC', 'Asia/Kolkata'].includes(String(data.timezone))) fail('Provide a valid date, time and supported timezone.');
  const requestedStartAt = new Date(date + 'T' + time + (data.timezone === 'Asia/Kolkata' ? ':00+05:30' : ':00.000Z')).toISOString();
  const phone = text(data.clientPhone ?? '', 40, 'phone', true).replace(/[\s().-]/g, '');
  if (phone && !/^\+[1-9]\d{7,12}$/.test(phone)) fail('Phone must include + and an explicit country code.');
  if (typeof data.whatsappConsent !== 'boolean' || (data.whatsappConsent && !phone)) fail('WhatsApp contact consent requires a valid phone.');
  // Pre-consultation clients never sent this field and only ever booked in person.
  const consultationMode = data.consultationMode === undefined ? 'in_person' : data.consultationMode;
  if (consultationMode !== 'in_person' && consultationMode !== 'online_text') fail('Choose an available consultation mode. Video consultations are not available yet.');
  const communicationChannel = data.communicationChannel === undefined || data.communicationChannel === '' ? undefined : data.communicationChannel;
  if (consultationMode === 'online_text' && !['whatsapp','telegram','email'].includes(String(communicationChannel))) fail('Choose WhatsApp, Telegram or email for a text consultation.');
  if (consultationMode === 'online_text' && communicationChannel === 'whatsapp' && !phone) fail('A phone number with its country code is required for WhatsApp text consultations.');
  if (consultationMode === 'in_person' && communicationChannel !== undefined) fail('A communication channel is only valid for text consultations.');
  const b = data.birthDetails as Record<string, unknown> | undefined;
  if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some(k => !['date','time','city','latitude','longitude'].includes(k))) fail('Invalid birth details.');
  const birthDate = typeof b.date === 'string' ? b.date : '';
  const birthTime = typeof b.time === 'string' ? b.time : '';
  const birthCity = typeof b.city === 'string' ? b.city : '';
  const issue = birthIssue({ date: birthDate, time: birthTime, city: birthCity, latitude:b.latitude as number | undefined, longitude:b.longitude as number | undefined });
  if (issue) fail(issue.message);
  return { workflow: 'unpaid_request', ...(priceAcknowledgement ? {priceAcknowledgement} : {}), idempotencyKey, publicReference, ...(publicReference ? {draftRevision:data.draftRevision as number} : {}), serviceId: text(data.serviceId, 64, 'service'),
    clientName: text(data.clientName, 120, 'name'), practitionerPreference: text(data.practitionerPreference ?? '', 120, 'practitioner preference', true), consultationMode: consultationMode as RequestInput['consultationMode'], ...(communicationChannel ? {communicationChannel: communicationChannel as RequestInput['communicationChannel']} : {}), clientPhone: phone, whatsappConsent: data.whatsappConsent,
    date, time, timezone: data.timezone as 'Etc/UTC' | 'Asia/Kolkata', requestedStartAt, consentVersion: PUBLISHED_CONSENT_VERSION, consentAccepted: true,
    nonMedicalConfirmed: true, clientIntention: text(data.clientIntention ?? '', 1000, 'intention', true),
    birthDetails: { date: birthDate, time: birthTime, city: text(b.city, 120, 'birth city'), ...(b.latitude !== undefined ? { latitude: b.latitude as number } : {}), ...(b.longitude !== undefined ? { longitude: b.longitude as number } : {}) },
  };
}
export function requestPrice(id: string, records: unknown): { amount: number; code: BookingSession['serviceCode']; name: string; activeTier: string } {
  // Availability is controlled by the administrator's published public catalog.
  // Identity remains constrained to the six supported service records; no prototype fallback.
  const service = Array.isArray(records) ? records.find(s => s?.id === id) : null;
  const codes = Object.hasOwn(SERVICE_IDENTITIES, id) ? SERVICE_IDENTITIES[id as keyof typeof SERVICE_IDENTITIES] : undefined;
  // Older publicCatalog/vision rows predate the persisted service code and may
  // expose it as null. The stable ID has one repository-defined canonical code;
  // infer only that non-financial identity field. Never repair an explicit,
  // conflicting code, and never infer price, currency or availability.
  const presentation = SERVICE_PRESENTATION.find(entry => entry.id === id);
  const canonicalCode = codes?.[0];
  const code = service?.code == null ? canonicalCode : String(service.code);
  const name = service?.name == null ? presentation?.name : service.name;
  if (!codes || !service || !code || !(codes as readonly string[]).includes(code) || typeof name !== 'string' || !name.trim() || service.isActive !== true || service.currency !== 'INR') throw new RequestError(409, 'Service is unavailable. Please review the current catalog.');
  const definition = { code: code as BookingSession['serviceCode'], name };
  const pricing = service.visionPricing as ServicePriceConfig;
  const tier = pricing.activeTier ?? 'discounted';
  if (!['original', 'discounted', 'festive'].includes(tier) &&
      !(typeof tier === 'string' && tier.startsWith('custom:') &&
        (pricing.customOffers ?? []).some(offer => offer.id === tier.slice(7))))
    throw new RequestError(503, 'Service pricing is unavailable.');
  const amount = servicePriceDisplay(pricing).amount;
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 10000000 || service.price !== amount) throw new RequestError(503, 'Service pricing requires administrator review.');
  return { ...definition, amount, activeTier: tier };
}
