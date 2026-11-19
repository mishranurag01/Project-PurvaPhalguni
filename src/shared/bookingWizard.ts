import { visionPriceDisplay } from "../utils/visionPricing";
import { birthIssue, calendarDateValid } from "./birthValidation";
import type { ServicePlan } from "../types/practice";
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
    ["service-a", "service-c"].includes(service.id) &&
    service.isActive === true &&
    service.visionPricing?.serviceEnabled === true &&
    service.currency === "INR" &&
    Number.isSafeInteger(service.price) &&
    service.price >= 0 &&
    visionPriceDisplay(service.visionPricing).amount === service.price
  );
}
export interface WizardFields {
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
export function wizardStepError(
  step: number,
  f: WizardFields,
  now = Date.now(),
): string {
  if (step === 1 && !requestableService(f.service))
    return "Choose an enabled service. Locked services cannot be requested.";
  if (
    step === 2 &&
    (!dateValid(f.date) ||
      !timeValid(f.time) ||
      Date.parse(`${f.date}T${f.time}:00+05:30`) <= now)
  )
    return "Choose a future date and a preferred time in IST. Times are requests, not reserved slots.";
  if (step === 3) {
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
  }
  if (step === 4) {
    const issue = birthIssue({date:f.birthDate, time:f.birthTime, city:f.birthCity, latitude:f.latitude, longitude:f.longitude, selected:f.birthLocationSelected}, now);
    if (issue) return issue.message;
  }
  if (step === 4 && f.intention.length > 1000)
    return "Keep the optional intention to 1,000 characters.";
  if (step === 4 && (!f.consent || !f.nonMedical))
    return "Read and accept both consent statements before continuing to payment.";
  return "";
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
