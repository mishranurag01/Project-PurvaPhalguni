import { servicePriceDisplay } from "../utils/servicePricing";
import { birthIssue, calendarDateValid, calendarToday } from "./birthValidation";
import type { ServicePlan } from "../types/practice";
import { SERVICE_IDENTITIES } from "./publicServiceCatalog";
export const BOOKING_STEPS = [
  "Service",
  "Preferred Date & Time",
  "Account & Contact",
  "Consultation Details & Consent",
  "Payment",
  "Receipt / Confirmation",
] as const;
export function requestableService(service: ServicePlan | undefined): boolean {
  return (
    !!service &&
    Object.hasOwn(SERVICE_IDENTITIES, service.id) &&
    service.isActive === true &&
    !!service.visionPricing &&
    service.currency === "INR" &&
    Number.isSafeInteger(service.price) &&
    service.price >= 0 &&
    servicePriceDisplay(service.visionPricing).amount === service.price
  );
}
export type ConsultationMode = "in_person" | "online_text";
export type CommunicationChannel = "whatsapp" | "telegram" | "email";
export interface WizardFields {
  consultationMode: ConsultationMode | "";
  communicationChannel: CommunicationChannel | "";
  service?: ServicePlan;
  signedIn: boolean;
  name: string;
  phone: string;
  date: string;
  time: string;
  birthDate: string;
  birthTime: string;
  birthCity: string;
  birthLocationSelected?: boolean;
  latitude?: number;
  longitude?: number;
  intention: string;
  consent: boolean;
  nonMedical: boolean;
  whatsappConsent: boolean;
}
const dateValid = calendarDateValid;
const timeValid = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
/** A same-day time must still be in the future in the booking's IST timezone. */
export function preferredTimeIsPast(date: string, time: string, now = Date.now()): boolean {
  if (!date || !time || date !== calendarToday(now) || !timeValid(time)) return false;
  const currentTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(now));
  return time <= currentTime;
}
type StepRule = (fields: WizardFields, now: number) => string;
/**
 * Every stage that blocks progression owns one rule here, keyed by its name in
 * BOOKING_STEPS. Stages without a rule (payment, receipt) have nothing to
 * validate and are satisfied.
 */
const STEP_RULES: Partial<Record<(typeof BOOKING_STEPS)[number], StepRule>> = {
  Service: (f) => {
    if (f.consultationMode !== "in_person" && f.consultationMode !== "online_text")
      return "Choose an available consultation mode. Video consultations are not available yet.";
    if (f.consultationMode === "online_text" && !["whatsapp", "telegram", "email"].includes(f.communicationChannel))
      return "Choose your preferred communication channel for a text consultation.";
    if (f.consultationMode === "in_person" && f.communicationChannel)
      return "Communication channel is only used for text consultations.";
    return requestableService(f.service) ? "" : "This service is currently unavailable for new bookings. Choose an available service to continue.";
  },
  "Preferred Date & Time": (f, now) =>
    dateValid(f.date) &&
    timeValid(f.time) &&
    Date.parse(`${f.date}T${f.time}:00+05:30`) > now
      ? ""
      : "Choose a future date and a preferred time in IST. Times are requests, not reserved slots.",
  "Account & Contact": (f) => {
    if (!f.signedIn)
      return "Sign in to your client account before continuing. Create an account or sign in here.";
    if (!f.name.trim() || f.name.length > 120)
      return "Enter your name (up to 120 characters).";
    const phone = f.phone.trim().replace(/[\s().-]/g, "");
    if (
      (phone && !/^\+[1-9]\d{7,12}$/.test(phone)) ||
      (f.whatsappConsent && !phone)
    )
      return "Enter a phone number with + and its country code, or turn off optional WhatsApp contact.";
    if (f.consultationMode === "online_text" && f.communicationChannel === "whatsapp" && !phone)
      return "Add a phone number with its country code to use WhatsApp for your text consultation.";
    return "";
  },
  "Consultation Details & Consent": (f, now) => {
    const issue = birthIssue(
      {
        date: f.birthDate,
        time: f.birthTime,
        city: f.birthCity,
        latitude: f.latitude,
        longitude: f.longitude,
        selected: f.birthLocationSelected,
      },
      now,
    );
    if (issue) return issue.message;
    if (f.intention.length > 1000)
      return "Keep the optional intention to 1,000 characters.";
    if (!f.consent || !f.nonMedical)
      return "Read and accept both consent statements before continuing to payment.";
    return "";
  },
};
export function wizardStepError(
  step: number,
  f: WizardFields,
  now = Date.now(),
): string {
  const stage = BOOKING_STEPS[step - 1];
  const rule = stage ? STEP_RULES[stage] : undefined;
  return rule ? rule(f, now) : "";
}
export function firstWizardError(
  f: WizardFields,
  now = Date.now(),
): { step: number; message: string } | null {
  for (let step = 1; step <= BOOKING_STEPS.length; step++) {
    const message = wizardStepError(step, f, now);
    if (message) return { step, message };
  }
  return null;
}
