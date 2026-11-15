import type { ServicePlan } from "../types/practice";
export const BOOKING_STEPS = [
  "Service",
  "Preferred Date & Time",
  "Account & Contact",
  "Consultation Details",
  "Consent & Final Review",
] as const;
export function requestableService(service: ServicePlan | undefined): boolean {
  return (
    !!service &&
    ["service-a", "service-c"].includes(service.id) &&
    service.isActive === true &&
    service.visionPricing?.serviceEnabled === true &&
    service.currency === "INR" &&
    Number.isSafeInteger(service.price) &&
    service.price >= 0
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
  latitude: number | "";
  longitude: number | "";
  intention: string;
  consent: boolean;
  nonMedical: boolean;
  whatsappConsent: boolean;
}
const dateValid = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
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
  if (
    step === 4 &&
    (!dateValid(f.birthDate) ||
      f.birthDate > new Date(now).toISOString().slice(0, 10) ||
      !timeValid(f.birthTime) ||
      !f.birthCity.trim() ||
      f.birthCity.length > 120 ||
      f.latitude === "" ||
      f.longitude === "" ||
      !Number.isFinite(f.latitude) ||
      !Number.isFinite(f.longitude) ||
      Math.abs(f.latitude) > 90 ||
      Math.abs(f.longitude) > 180)
  )
    return "Complete your birth date, 24-hour time, city and known latitude/longitude. Coordinates are not looked up automatically.";
  if (step === 4 && f.intention.length > 1000)
    return "Keep the optional intention to 1,000 characters.";
  if (step === 5 && (!f.consent || !f.nonMedical))
    return "Read and accept both consent statements before reviewing your request.";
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
