import { PaymentReceiptActions } from "./PaymentReceiptActions";
import { PUBLISHED_CONSENT_VERSION } from "../../shared/consentPolicy";
import { sendEmailVerification, sendPasswordResetEmail } from "firebase/auth";
import { authService } from "../../services/api/authService";
import React, { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  Check,
  ChevronDown,
  FileText,
} from "lucide-react";
import type {
  ServicePlan,
  UserProfile,
  WebsiteSettings,
} from "../../types/practice";
import { auth } from "../../services/firebase";
import {
  submitConsultationRequest,
  RequestSubmissionError,
  type RequestReceipt,
  requestReceiptText,
} from "../../services/studio/bookingRequests";
import {
  BOOKING_STEPS,
  firstWizardError,
  requestableService,
  wizardStepError,
} from "../../shared/bookingWizard";
import { formatVisionINR } from "../../utils/visionPricing";
import { MagneticButton } from "../MagneticButton";

interface BookingWizardProps {
  services: ServicePlan[];
  practitioners: UserProfile[];
  settings: WebsiteSettings;
  preselectedService?: ServicePlan | null;
  onBookingCompleted: (booking: RequestReceipt) => void;
  onCancel: () => void;
  onSignIn?: () => void;
  reducedMotion?: boolean;
}
const inputClass =
  "booking-input block mt-2 min-h-12 w-full min-w-0 rounded-lg border border-[#E6E5E1] bg-white p-3 text-sm text-[#30302C] focus:outline-2 focus:outline-[#C9A47C]";
const times = ["09:30", "11:00", "14:00", "16:30", "19:00"];
const formatBirthTime = (value: string) => {
  const match = /^(\\d{2}):(\\d{2})$/.exec(value);
  if (!match) return "Select birth time";
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
};

type WheelColumnProps = {
  label: string;
  options: readonly (string | number)[];
  value: string | number;
  onChange: (value: never) => void;
};
function WheelColumn({ label, options, value, onChange }: WheelColumnProps) {
  const startY = useRef<number | null>(null);
  const wheelRemainder = useRef(0);
  const index = Math.max(0, options.indexOf(value));
  const wrap = (offset: number) => {
    const next = (index + offset % options.length + options.length) % options.length;
    onChange(options[next] as never);
  };
  return (
    <div className="min-w-0 text-center" aria-label={label}>
      <div className="mb-3 text-xs font-medium text-[#73736C]">{label}</div>
      <div role="spinbutton" tabIndex={0} aria-label={label}
        aria-valuetext={String(value)} aria-valuenow={index + 1} aria-valuemin={1} aria-valuemax={options.length}
        onWheel={(event) => {
          wheelRemainder.current += event.deltaY;
          if (Math.abs(wheelRemainder.current) >= 35) {
            const steps = Math.trunc(wheelRemainder.current / 35);
            wheelRemainder.current -= steps * 35;
            wrap(steps);
          }
        }}
        onTouchStart={(event) => { startY.current = event.touches[0]?.clientY ?? null; }}
        onTouchEnd={(event) => {
          if (startY.current === null) return;
          const distance = startY.current - (event.changedTouches[0]?.clientY ?? startY.current);
          if (Math.abs(distance) > 14) wrap(Math.sign(distance) * Math.max(1, Math.round(Math.abs(distance) / 42)));
          startY.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); wrap(1); }
          if (event.key === "ArrowUp") { event.preventDefault(); wrap(-1); }
        }}
        className="select-none touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#D9A87B]">
        {[-1, 0, 1].map((offset) => {
          const option = options[(index + offset + options.length) % options.length];
          return (
            <button key={offset} type="button" tabIndex={-1}
              aria-hidden={offset !== 0}
              onClick={() => { if (offset) wrap(offset); }}
              className={`flex h-14 w-full items-center justify-center text-xl ${offset === 0 ? "border-y-2 border-[#D9A87B] bg-[#FFF9F1] font-semibold text-[#30302C]" : "text-[#9B9993]"}`}>
              {typeof option === "number" ? String(option).padStart(2, "0") : option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function BookingWizard({
  services,
  settings,
  preselectedService = null,
  onBookingCompleted,
  onCancel,
}: BookingWizardProps) {
  const [step, setStep] = useState(1);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setSummaryExpanded(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [serviceId, setServiceId] = useState(
    preselectedService && requestableService(preselectedService)
      ? preselectedService.id
      : "",
  );
  const service = services.find((s) => s.id === serviceId);
  const [user, setUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [name, setName] = useState(auth.currentUser?.displayName || "");
  const [phone, setPhone] = useState("");
  const [authMode, setAuthMode] = useState<"register" | "signin">("register");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accountConsent, setAccountConsent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [birthTime, setBirthTime] = useState("");
  const [birthClockOpen, setBirthClockOpen] = useState(false);
  const [birthClockHour, setBirthClockHour] = useState(12);
  const [birthClockMinute, setBirthClockMinute] = useState(0);
  const [birthClockPeriod, setBirthClockPeriod] = useState<"AM" | "PM">("AM");
  const [birthGender, setBirthGender] = useState<"Male" | "Female" | "">("");
  const openBirthClock = () => {
    const match = /^(\\d{2}):(\\d{2})$/.exec(birthTime);
    if (match) {
      const hour = Number(match[1]);
      setBirthClockHour(hour % 12 || 12);
      setBirthClockMinute(Number(match[2]));
      setBirthClockPeriod(hour >= 12 ? "PM" : "AM");
    }
    setBirthClockOpen(true);
  };
  const saveBirthClock = () => {
    const hour24 = birthClockHour % 12 + (birthClockPeriod === "PM" ? 12 : 0);
    setBirthTime(`${String(hour24).padStart(2, "0")}:${String(birthClockMinute).padStart(2, "0")}`);
    setBirthClockOpen(false);
  };

  const [birthCity, setBirthCity] = useState("");
  const [birthCountry, setBirthCountry] = useState("");
  const birthplace = [birthCity.trim(), birthCountry.trim()]
    .filter(Boolean)
    .join(", ");
  const [latitude, setLatitude] = useState<number | "">("");
  const [longitude, setLongitude] = useState<number | "">("");
  const [intention, setIntention] = useState("");
  const [consent, setConsent] = useState(false);
  const [nonMedical, setNonMedical] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<RequestReceipt | null>(null);
  const submission = useRef<{
    payload: string;
    key: string;
    uid: string;
  } | null>(null);
  const submitting = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(
    () =>
      onAuthStateChanged(auth, (current) => {
        setUser(current);
        if (current) {
          setAccountPassword("");
          setConfirmPassword("");
        }
        if (current?.displayName)
          setName((previous) => previous || current.displayName || "");
      }),
    [],
  );
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step, receipt]);
  const fields = {
    service,
    signedIn: !!user?.email,
    name,
    phone,
    date,
    time,
    birthDate,
    birthTime,
    birthCity: birthplace,
    latitude,
    longitude,
    intention,
    consent,
    nonMedical,
    whatsappConsent,
  };
  const showError = (message: string) => {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  };
  const advance = () => {
    if (step === 3 && !user?.email) {
      showError("Create an account or sign in to continue.");
      return;
    }
    if (busy || uncertain) return;
    const message =
      step === 4 && !birthCountry.trim()
        ? "Enter your birth country."
        : wizardStepError(step, fields);
    if (message) {
      showError(message);
      return;
    }
    setError("");
    setStep((previous) => Math.min(previous + 1, BOOKING_STEPS.length));
  };
  const submit = async () => {
    if (submitting.current || receipt) return;
    if (!uncertain) {
      const invalid = firstWizardError(fields);
      if (invalid) {
        setStep(invalid.step);
        showError(invalid.message);
        return;
      }
    }
    if (!auth.currentUser) {
      showError("Sign in before submitting or retrying your request.");
      return;
    }
    if (submission.current && submission.current.uid !== auth.currentUser.uid) {
      showError(
        "Sign back into the account used for this request before retrying.",
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
    } catch {
      submitting.current = false;
      setBusy(false);
      showError("Could not refresh your account. Try again before submitting.");
      return;
    }
    if (!auth.currentUser?.emailVerified) {
      submitting.current = false;
      setBusy(false);
      showError("Verify your email before submitting your request.");
      return;
    }
    const payload = {
      workflow: "unpaid_request",
      serviceId: serviceId,
      clientName: name,
      clientPhone: phone,
      practitionerPreference: "",
      whatsappConsent,
      date,
      time,
      timezone: "Asia/Kolkata",
      consentVersion: PUBLISHED_CONSENT_VERSION,
      consentAccepted: consent,
      nonMedicalConfirmed: nonMedical,
      clientIntention: intention,
      birthDetails: {
        date: birthDate,
        time: birthTime,
        city: birthplace,
        latitude,
        longitude,
      },
    };
    if (!submission.current)
      submission.current = {
        payload: JSON.stringify(payload),
        key: crypto.randomUUID(),
        uid: auth.currentUser.uid,
      };
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await submitConsultationRequest({
        ...JSON.parse(submission.current.payload),
        idempotencyKey: submission.current.key,
      });
      setReceipt(result);
      setUncertain(false);
      onBookingCompleted(result);
    } catch (error) {
      const canCorrect =
        error instanceof RequestSubmissionError && error.canCorrect;
      if (canCorrect) submission.current = null;
      setUncertain(!canCorrect);
      showError(
        error instanceof Error
          ? error.message
          : "Request outcome is unknown. Retry the original submission.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const authenticate = async () => {
    if (authBusy || busy || uncertain) return;
    if (authMode === "register" && accountPassword !== confirmPassword) {
      showError("Passwords do not match.");
      return;
    }
    setAuthBusy(true);
    setError("");
    try {
      if (authMode === "register")
        await authService.registerClient({
          name,
          email: accountEmail,
          password: accountPassword,
          consentAccepted: accountConsent,
        });
      else
        await authService.signInWithCredentials(
          accountEmail,
          accountPassword,
          "client",
        );
      setAccountPassword("");
      setConfirmPassword("");
    } catch (e) {
      showError(e instanceof Error ? e.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  };
  const receiptText = receipt ? requestReceiptText(receipt) : null;
  const title = receipt
    ? "Request received"
    : [
        "Choose Your Consultation",
        "Choose Your Preferred Appointment",
        user?.email
          ? "Your Contact Details"
          : authMode === "register"
            ? "Create Your Account"
            : "Welcome Back",
        "Tell Us About Your Consultation",
        "Review Your Consultation Request",
      ][step - 1];
  return (
    <div className="booking-page">
      <header className="booking-heading">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="booking-home"
        >
          <ArrowLeft className="h-4 w-4" /> Back to home
        </button>
        <h1>Your Consultation</h1>
        <p>A thoughtful beginning to your personal consultation.</p>
        {!receipt && (
          <nav aria-label="Request progress" className="booking-progress">
            <p className="sr-only" role="status">
              Step {step} of 5: {BOOKING_STEPS[step - 1]}
            </p>
            {BOOKING_STEPS.map((label, index) => (
              <button
                type="button"
                key={label}
                aria-current={step === index + 1 ? "step" : undefined}
                aria-label={`Step ${index + 1}: ${label}`}
                disabled={busy || uncertain || index + 1 >= step}
                onClick={() => {
                  setStep(index + 1);
                  setError("");
                }}
                className={`booking-step ${step === index + 1 ? "is-active" : ""} ${step > index + 1 ? "is-complete" : ""}`}
              >
                <span className="booking-step-circle">
                  {step > index + 1 ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="booking-step-label">
                  {
                    ["Service", "Date & Time", "Account", "Details", "Review"][
                      index
                    ]
                  }
                </span>
              </button>
            ))}
          </nav>
        )}
      </header>
      {birthClockOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setBirthClockOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Select birth time"
            onKeyDown={(event) => { if (event.key === "Escape") setBirthClockOpen(false); }}
            className="w-full max-w-md rounded-xl border border-[#E6E0D6] bg-white p-5 shadow-xl">
            <div className="flex items-center gap-3">
              <Clock className="h-6 w-6 text-[#B98A55]" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-semibold text-[#30302C]">Select birth time</h3>
                <p className="text-sm text-[#73736C]">{String(birthClockHour).padStart(2, "0")}:{String(birthClockMinute).padStart(2, "0")} {birthClockPeriod}</p>
              </div>
            </div>
            <p className="mt-4 text-center text-xs text-[#73736C]">Swipe up or down to select the time</p>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <WheelColumn label="Hours" options={Array.from({ length: 12 }, (_, i) => i + 1)}
                value={birthClockHour} onChange={setBirthClockHour} />
              <WheelColumn label="Minutes" options={Array.from({ length: 60 }, (_, i) => i)}
                value={birthClockMinute} onChange={setBirthClockMinute} />
              <WheelColumn label="AM / PM" options={["AM", "PM"]}
                value={birthClockPeriod} onChange={setBirthClockPeriod} />
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setBirthClockOpen(false)} className="rounded-lg px-4 py-2 text-sm">Cancel</button>
              <button type="button" onClick={saveBirthClock} className="rounded-lg bg-[#D9A87B] px-5 py-2 text-sm font-semibold text-[#292620]">Set time</button>
            </div>
          </div>
        </div>
      )}
      <div className="booking-columns">
        <section className="booking-stage">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="booking-stage-heading outline-none"
          >
            {title}
          </h2>
          {error && (
            <p
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {error}
            </p>
          )}
          {!receipt && (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (step === 3 && !user?.email) void authenticate();
                else if (step < BOOKING_STEPS.length) advance();
                else void submit();
              }}
            >
              <fieldset
                disabled={busy || uncertain}
                className="min-w-0 space-y-5"
              >
                {step === 1 && (
                  <>
                    <p className="text-sm text-[#73736C]">
                      Select the service that best suits your needs.
                    </p>
                    <div className="booking-practitioner">
                      <span className="booking-monogram" aria-hidden="true">
                        AM
                      </span>
                      <div>
                        <p>
                          Your Practitioner: <strong>Anurag Mishra</strong>
                        </p>
                        <p>Currently the sole practitioner on PurvaPhalguni.</p>
                      </div>
                    </div>
                    {services.length === 0 && (
                      <p role="status">
                        No services available. Please return later.
                      </p>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-2">
                      {services.map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          disabled={!requestableService(item)}
                          aria-pressed={serviceId === item.id}
                          onClick={() => setServiceId(item.id)}
                          className={`booking-service ${serviceId === item.id ? "is-selected" : ""}`}
                        >
                          <span className="booking-service-name">
                            {item.name}
                          </span>
                          <span
                            className="booking-service-indicator"
                            aria-hidden="true"
                          >
                            {serviceId === item.id && <Check size={12} />}
                          </span>
                          <span className="booking-service-price">
                            {formatVisionINR(item.price)}
                          </span>
                          <span className="booking-service-duration">
                            {item.duration}
                          </span>
                          <span className="booking-service-status">
                            {requestableService(item)
                              ? "• Available for requests"
                              : "Coming soon · unavailable"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {step === 2 && (
                  <>
                    <p className="text-sm text-[#73736C]">
                      Choose your preferred consultation date and time. We will
                      try to accommodate your preference, subject to
                      availability.
                    </p>
                    <label className="block text-sm">
                      Preferred date (IST)
                      <input
                        type="date"
                        min={new Intl.DateTimeFormat("en-CA", {
                          timeZone: "Asia/Kolkata",
                        }).format(new Date())}
                        onClick={(event) => {
                          try {
                            event.currentTarget.showPicker?.();
                          } catch {
                            /* Native keyboard entry remains available. */
                          }
                        }}
                        value={date}
                        onChange={(event) => setDate(event.target.value)}
                        className={inputClass}
                      />
                    </label>
                    <p className="text-sm text-[#73736C]">
                      If your preferred time is unavailable, an alternative
                      approximately 30 minutes earlier or later may be offered,
                      subject to availability and your acceptance.
                    </p>
                    <p className="text-xs text-[#73736C]">
                      Your selected time is a preference, not a confirmed
                      appointment.
                    </p>
                    <fieldset>
                      <legend className="mb-2 text-sm">
                        Preferred time (IST · UTC +05:30)
                      </legend>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {times.map((value) => (
                          <button
                            type="button"
                            key={value}
                            aria-pressed={time === value}
                            onClick={() => setTime(value)}
                            className={`flex min-h-11 items-center gap-2 rounded-xl border p-3 text-sm ${time === value ? "border-[#C9A47C] bg-[#FAF3E3]" : "border-[#E8E2D8]"}`}
                          >
                            <Clock className="h-4 w-4" />
                            {value}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  </>
                )}
                {step === 3 && (
                  <>
                    {!user?.email && (
                      <div className="booking-account space-y-5">
                        {authMode === "register" && (
                          <label className="block text-sm">
                            Full Name
                            <input
                              className={inputClass}
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              autoComplete="name"
                              maxLength={120}
                            />
                          </label>
                        )}
                        <label className="block text-sm">
                          {authMode === "register"
                            ? "Email Address"
                            : "Registered Email Address"}
                          <input
                            className={inputClass}
                            type="email"
                            autoComplete="email"
                            value={accountEmail}
                            onChange={(e) => setAccountEmail(e.target.value)}
                          />
                        </label>
                        <label className="block text-sm">
                          Password
                          <input
                            className={inputClass}
                            type="password"
                            autoComplete={
                              authMode === "register"
                                ? "new-password"
                                : "current-password"
                            }
                            value={accountPassword}
                            onChange={(e) => setAccountPassword(e.target.value)}
                          />
                        </label>
                        {authMode === "register" && (
                          <>
                            <label className="block text-sm">
                              Confirm Password
                              <input
                                className={inputClass}
                                type="password"
                                autoComplete="new-password"
                                value={confirmPassword}
                                onChange={(e) =>
                                  setConfirmPassword(e.target.value)
                                }
                              />
                            </label>
                          </>
                        )}
                        {authMode === "signin" && (
                          <button
                            type="button"
                            disabled={authBusy}
                            className="min-h-11 underline"
                            onClick={async () => {
                              setAuthBusy(true);
                              try {
                                await sendPasswordResetEmail(
                                  auth,
                                  accountEmail.trim(),
                                );
                                setError(
                                  "Password recovery requested. Check your inbox.",
                                );
                              } catch (e) {
                                showError(
                                  e instanceof Error
                                    ? e.message
                                    : "Could not request recovery.",
                                );
                              } finally {
                                setAuthBusy(false);
                              }
                            }}
                          >
                            Forgot Password?
                          </button>
                        )}
                        <label className="flex min-h-11 items-start gap-3 text-sm">
                          <input
                            type="checkbox"
                            checked={accountConsent}
                            onChange={(e) =>
                              setAccountConsent(e.target.checked)
                            }
                          />
                          I accept the required privacy and account consent for
                          account creation or Google sign-in.
                        </label>
                        <button
                          type="button"
                          disabled={authBusy}
                          className="min-h-11 w-full rounded-xl bg-[#C9A47C] p-3 font-semibold text-[#171410]"
                          onClick={() => void authenticate()}
                        >
                          {authBusy
                            ? "Please wait…"
                            : authMode === "register"
                              ? "Create Account & Continue"
                              : "Sign In & Continue"}
                        </button>
                        <button
                          type="button"
                          disabled={authBusy}
                          className="min-h-11 w-full rounded-xl border border-[#C9A47C] p-3 text-[#303030]"
                          onClick={async () => {
                            setAuthBusy(true);
                            setError("");
                            try {
                              await authService.signInWithGoogle(
                                accountConsent,
                              );
                            } catch (e) {
                              showError(
                                e instanceof Error
                                  ? e.message
                                  : "Google sign-in failed.",
                              );
                            } finally {
                              setAuthBusy(false);
                            }
                          }}
                        >
                          Continue with Google
                        </button>
                        {authMode === "register" && (
                          <p className="text-xs text-[#73736C]">
                            Use at least 8 characters for your password.
                          </p>
                        )}
                        <div>
                          <button
                            type="button"
                            disabled
                            className="booking-apple"
                            aria-describedby="apple-unavailable"
                          >
                            Continue with Apple
                          </button>
                          <p
                            id="apple-unavailable"
                            className="mt-2 text-xs text-[#687078]"
                          >
                            Apple sign-in is currently unavailable.
                          </p>
                        </div>
                        <button
                          type="button"
                          className="min-h-11 text-sm underline underline-offset-4"
                          onClick={() => {
                            setAuthMode(
                              authMode === "register" ? "signin" : "register",
                            );
                            setAccountPassword("");
                            setConfirmPassword("");
                            setError("");
                          }}
                        >
                          {authMode === "register"
                            ? "Already have an account? Sign in"
                            : "New to PurvaPhalguni? Create an account."}
                        </button>
                      </div>
                    )}
                    {user?.email && (
                      <div className="booking-contact space-y-5">
                        <label className="block text-sm">
                          Full name
                          <input
                            autoComplete="name"
                            maxLength={120}
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="block text-sm">
                          Signed-in email (linked to your account)
                          <input
                            type="email"
                            readOnly
                            aria-readonly="true"
                            value={user?.email || ""}
                            placeholder="Sign in to display your email"
                            className={inputClass}
                          />
                          <span className="mt-1 block text-xs text-[#73736C]">
                            {user.emailVerified
                              ? "Email verified"
                              : "Email verification required before submission"}
                          </span>
                        </label>
                        <label className="block text-sm">
                          Phone (optional; include + and country code)
                          <input
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            maxLength={14}
                            placeholder="+91…"
                            value={phone}
                            onChange={(event) => {
                              const cleaned = event.target.value
                                .replace(/[^+\d]/g, "")
                                .replace(/(?!^)\+/g, "");
                              const prefix = cleaned.startsWith("+") ? "+" : "";
                              setPhone(
                                prefix +
                                  cleaned.replace(/\D/g, "").slice(0, 13),
                              );
                            }}
                            className={inputClass}
                          />
                        </label>
                      </div>
                    )}
                  </>
                )}
                {step === 4 && (
                  <>
                    <p className="text-sm text-[#73736C]">
                      Enter known birth details. Coordinates and birth timezone
                      are not resolved automatically.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        Date of birth
                        <input
                          type="date"
                          max={new Date().toISOString().slice(0, 10)}
                          onClick={(event) => {
                            try {
                              event.currentTarget.showPicker?.();
                            } catch {
                              /* Keyboard entry remains available. */
                            }
                          }}
                          value={birthDate}
                          onChange={(event) => setBirthDate(event.target.value)}
                          className={inputClass}
                        />
                      </label>
                      <div className="block text-sm">
                        <span>Birth time (12-hour clock, AM/PM)</span>
                        <button
                          type="button"
                          onClick={openBirthClock}
                          aria-haspopup="dialog"
                          aria-expanded={birthClockOpen}
                          className={`${inputClass} flex items-center justify-between text-left`}
                        >
                          <span>{formatBirthTime(birthTime)}</span>
                          <Clock aria-hidden="true" className="h-5 w-5 text-[#73736C]" />
                        </button>
                      </div>
                    </div>
                    <fieldset className="mt-4">
                      <legend className="text-sm">Gender</legend>
                      <div className="mt-2 flex gap-3">
                        {(["Male", "Female"] as const).map((option) => (
                          <label key={option} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-3 text-sm ${birthGender === option ? "border-[#D9A87B] bg-[#F4E7D8]" : "border-[#E6E5E1] bg-white"}`}>
                            <input type="radio" name="birthGender" value={option} checked={birthGender === option}
                              onChange={() => setBirthGender(option)} />
                            {option}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        Birth city
                        <input
                          maxLength={120}
                          value={birthCity}
                          onChange={(event) => setBirthCity(event.target.value)}
                          className={inputClass}
                        />
                      </label>
                      <label className="block text-sm">
                        Birth country
                        <input
                          autoComplete="country-name"
                          maxLength={60}
                          value={birthCountry}
                          onChange={(event) =>
                            setBirthCountry(event.target.value)
                          }
                          className={inputClass}
                        />
                      </label>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        Latitude (−90 to 90)
                        <input
                          type="number"
                          step="any"
                          min={-90}
                          max={90}
                          value={latitude}
                          onChange={(event) =>
                            setLatitude(
                              event.target.value === ""
                                ? ""
                                : Number(event.target.value),
                            )
                          }
                          className={inputClass}
                        />
                      </label>
                      <label className="block text-sm">
                        Longitude (−180 to 180)
                        <input
                          type="number"
                          step="any"
                          min={-180}
                          max={180}
                          value={longitude}
                          onChange={(event) =>
                            setLongitude(
                              event.target.value === ""
                                ? ""
                                : Number(event.target.value),
                            )
                          }
                          className={inputClass}
                        />
                      </label>
                    </div>
                  </>
                )}
                {step === 4 && (
                  <label className="block text-sm">
                    Question or intention (optional)
                    <textarea
                      maxLength={1000}
                      rows={5}
                      value={intention}
                      onChange={(event) => setIntention(event.target.value)}
                      className={inputClass}
                    />
                    <span className="mt-1 block text-xs text-[#73736C]">
                      {intention.length}/1000 characters. Spiritual and
                      educational reflection only.
                    </span>
                  </label>
                )}
                {step === 5 && (
                  <>
                    <p className="rounded-lg border border-[#E6E5E1] bg-[#FAF9F6] p-4 text-sm text-[#514B40]">
                      {settings.requiredDisclaimer}
                    </p>
                    <p className="text-xs text-[#73736C]">
                      Consent version {PUBLISHED_CONSENT_VERSION}. You can
                      withdraw consent in your client portal; withdrawn requests
                      cannot be confirmed using older consent.
                    </p>
                    <label className="flex min-h-11 items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={nonMedical}
                        onChange={(event) =>
                          setNonMedical(event.target.checked)
                        }
                        className="mt-1 h-5 w-5 shrink-0"
                      />
                      <span>
                        I understand this reading is for spiritual and
                        educational reflection only, not medical, diagnostic or
                        therapeutic advice.
                      </span>
                    </label>
                    <label className="flex min-h-11 items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(event) => setConsent(event.target.checked)}
                        className="mt-1 h-5 w-5 shrink-0"
                      />
                      <span>
                        I consent to storing and using my supplied birth details
                        for my consultation. I retain the right to withdraw
                        consent.
                      </span>
                    </label>
                  </>
                )}
                {step === 5 && (
                  <>
                    <dl className="space-y-3 rounded-lg border border-[#E8E2D8] bg-[#FAF8F5] p-4 text-sm">
                      {[
                        ["Service", service?.name || "Unavailable"],
                        [
                          "Service price",
                          service
                            ? formatVisionINR(service.price)
                            : "Unavailable",
                        ],
                        ["Practitioner", "Anurag Mishra"],
                        ["Requested time", `${date} ${time} IST (unconfirmed)`],
                        ["Account email", user?.email || "Not signed in"],
                        ["Name", name],
                        ["Phone", phone || "Not supplied"],
                        [
                          "Birth date & time",
                          `${birthDate} ${birthTime} (local birth time)`,
                        ],
                        ["Birthplace", birthplace],
                        ["Gender", birthGender || "Not selected"],
                        ["Coordinates", `${latitude}, ${longitude}`],
                        ["Consultation intention", intention || "Not supplied"],
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className="grid min-w-0 gap-1 sm:grid-cols-2"
                        >
                          <dt className="text-[#73736C]">{label}</dt>
                          <dd className="min-w-0 break-words font-medium">
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <div
                      className="booking-review-edits"
                      aria-label="Edit consultation request"
                    >
                      {[
                        "Service",
                        "Date & time",
                        "Contact",
                        "Consultation details",
                      ].map((label, index) => (
                        <button
                          type="button"
                          key={label}
                          onClick={() => {
                            setStep(index + 1);
                            setError("");
                          }}
                        >
                          Edit {label.toLowerCase()}
                        </button>
                      ))}
                    </div>
                    {user?.emailVerified && (
                      <p role="status" className="text-sm text-[#73736C]">
                        Email verified: {user.email}
                      </p>
                    )}
                    {user && !user.emailVerified && (
                      <div className="space-y-3 rounded-xl border border-[#C9A47C] bg-[#FAF3E3] p-4 text-sm text-[#4B371F]">
                        <strong>Verify your email before submitting</strong>
                        <p>
                          You can review your booking now, but submission
                          requires a verified email.
                        </p>
                        <button
                          type="button"
                          disabled={cooldown > 0}
                          className="min-h-11 underline disabled:opacity-50"
                          onClick={async () => {
                            try {
                              setCooldown(60);
                              await sendEmailVerification(user);
                              setVerificationSent(true);
                              setError("");
                            } catch (e) {
                              showError(
                                e instanceof Error
                                  ? e.message
                                  : "Could not send verification email.",
                              );
                            }
                          }}
                        >
                          {cooldown
                            ? `Resend in ${cooldown}s`
                            : verificationSent
                              ? "Resend verification email"
                              : "Send verification email"}
                        </button>
                        {verificationSent && (
                          <p role="status">
                            Verification email sent. Check your inbox.
                          </p>
                        )}
                        <button
                          type="button"
                          className="ml-4 min-h-11 underline"
                          onClick={async () => {
                            try {
                              await user.reload();
                              await user.getIdToken(true);
                              if (!user.emailVerified) {
                                showError(
                                  "Your email is not verified yet. Check your inbox and try again.",
                                );
                                return;
                              }
                              setUser(
                                auth.currentUser
                                  ? ({
                                      ...auth.currentUser,
                                      emailVerified:
                                        auth.currentUser.emailVerified,
                                    } as FirebaseUser)
                                  : null,
                              );
                              setError("");
                            } catch (e) {
                              showError(
                                e instanceof Error
                                  ? e.message
                                  : "Could not refresh verification.",
                              );
                            }
                          }}
                        >
                          I've verified my email
                        </button>
                      </div>
                    )}
                    <label className="flex min-h-11 items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={whatsappConsent}
                        onChange={(event) =>
                          setWhatsappConsent(event.target.checked)
                        }
                        className="mt-1 h-5 w-5 shrink-0"
                      />
                      <span>
                        I consent to manual WhatsApp follow-up at the supplied
                        international phone number (optional).
                      </span>
                    </label>
                    <p className="rounded-xl border border-[#E6E5E1] bg-[#FAF9F6] p-4 text-sm text-[#514B40]">
                      {service?.price === 0
                        ? "₹0 request: the administrator must verify that the service is still legitimately free and reserve an available slot."
                        : "No payment is collected here. A paid service requires independent payment verification before confirmation."}{" "}
                      Submitting does not confirm an appointment.
                    </p>
                  </>
                )}
                <div className="booking-actions flex flex-col-reverse gap-3 pt-4 sm:flex-row sm:justify-end">
                  {step > 1 && (
                    <MagneticButton
                      type="button"
                      variant="ghost"
                      reducedMotion={true}
                      onClick={() => {
                        setStep((previous) => previous - 1);
                        setError("");
                      }}
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </MagneticButton>
                  )}
                  {(step !== 3 || user?.email) && (
                    <MagneticButton
                      type="submit"
                      variant="gold"
                      className="!bg-[#C9A47C] !text-[#303030] hover:!bg-[#BA946D]"
                      reducedMotion={true}
                      disabled={
                        busy ||
                        uncertain ||
                        authBusy ||
                        (step === 5 &&
                          (!user?.emailVerified || !consent || !nonMedical))
                      }
                    >
                      {step === 5 ? (
                        <>
                          <Lock className="h-4 w-4" />
                          Submit Consultation Request
                        </>
                      ) : (
                        <>
                          Continue
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </MagneticButton>
                  )}
                </div>
              </fieldset>
              <p className="mt-4 text-xs text-[#73736C]">
                Submitting a request does not confirm an appointment, reserve a
                time or collect payment.
              </p>
              {busy && (
                <p role="status" className="mt-3 text-sm">
                  Submitting your request…
                </p>
              )}
              {uncertain && (
                <div className="mt-4 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
                  <p>
                    The server may have received the original request. Your
                    original details are kept for a safe retry. Do not start a
                    second request or change accounts until the outcome is
                    known.
                  </p>
                  <MagneticButton
                    type="button"
                    disabled={busy}
                    variant="gold"
                    className="!bg-[#C9A47C] !text-[#303030] hover:!bg-[#BA946D]"
                    reducedMotion={true}
                    onClick={() => void submit()}
                  >
                    Retry original request
                  </MagneticButton>
                </div>
              )}
            </form>
          )}
          {receipt && (
            <div className="space-y-5 text-sm">
              <CheckCircle2 className="h-12 w-12 text-[#A87F32]" />
              {receipt.paymentStatus === "paid" && (
                <PaymentReceiptActions bookingId={receipt.id} />
              )}
              <p>{receiptText!.description}</p>
              <dl className="space-y-3 rounded-lg border border-[#E8E2D8] bg-[#FAF8F5] p-4">
                {[
                  ["Reference", receipt.id],
                  ["Status", receipt.status.replaceAll("_", " ")],
                  ["Service", receipt.serviceName],
                  [
                    "Requested time",
                    `${receipt.date} ${receipt.timeSlot} ${receipt.appointmentTimezone}`,
                  ],
                  ["Payment", receiptText!.payment],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="grid min-w-0 gap-1 sm:grid-cols-2"
                  >
                    <dt className="text-[#73736C]">{label}</dt>
                    <dd className="min-w-0 break-all font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <MagneticButton
                type="button"
                variant="gold"
                className="!bg-[#C9A47C] !text-[#303030] hover:!bg-[#BA946D]"
                onClick={onCancel}
                reducedMotion={true}
              >
                Return home
              </MagneticButton>
            </div>
          )}
        </section>
        {!receipt && (
          <aside className="booking-summary">
            <details
              open={summaryExpanded}
              onToggle={(event) => setSummaryExpanded(event.currentTarget.open)}
            >
              <summary className="booking-summary-header">
                <span>Booking Summary</span>
                <span className="booking-draft">Draft</span>
                <ChevronDown className="booking-summary-chevron h-4 w-4" />
              </summary>
              {!service ? (
                <div className="booking-summary-empty">
                  <FileText size={24} aria-hidden="true" />
                  <p>Select a service to begin building your consultation.</p>
                </div>
              ) : (
                <div className="booking-summary-body">
                  <dl className="booking-summary-values">
                    {[
                      ["Service", service?.name],
                      ["Duration", service?.duration],
                      ["Price", service ? formatVisionINR(service.price) : ""],
                      ["Practitioner", service ? "Anurag Mishra" : ""],
                      [
                        "Preferred date and time",
                        [date, time ? `${time} IST` : ""]
                          .filter(Boolean)
                          .join(" · "),
                      ],
                      ["Customer", user ? name : ""],
                      ["Email", user?.email],
                      ["Phone", user ? phone : ""],
                      ["Birth date", birthDate],
                      ["Birth time", birthTime],
                      ["Birthplace", birthplace],
                      ["Latitude", latitude === "" ? "" : String(latitude)],
                      ["Longitude", longitude === "" ? "" : String(longitude)],
                      ["Intention", intention],
                      [
                        "Consultation consent",
                        step === 5
                          ? consent && nonMedical
                            ? "Accepted"
                            : "Required"
                          : "",
                      ],
                      [
                        "WhatsApp consent",
                        step === 5
                          ? whatsappConsent
                            ? "Accepted"
                            : "Not requested"
                          : "",
                      ],
                    ]
                      .filter(([, value]) => value)
                      .map(([label, value]) => (
                        <div
                          key={label}
                          className={
                            label === "Price"
                              ? "booking-summary-price min-w-0"
                              : "min-w-0"
                          }
                        >
                          <dt className="text-xs text-[#687078]">{label}</dt>
                          <dd className="mt-1 whitespace-pre-wrap break-words font-medium text-[#303030]">
                            {value}
                          </dd>
                        </div>
                      ))}
                  </dl>

                  <p className="mt-3 text-xs text-[#687078]">
                    Your preferred time is subject to availability and your
                    acceptance of any alternative. No payment is collected and
                    no appointment is confirmed here.
                  </p>
                </div>
              )}
            </details>
          </aside>
        )}
      </div>
    </div>
  );
}
