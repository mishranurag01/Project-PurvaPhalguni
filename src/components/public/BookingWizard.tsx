import { PUBLISHED_CONSENT_VERSION } from '../../shared/consentPolicy';
import { sendEmailVerification } from 'firebase/auth';
import { authService } from '../../services/api/authService';
import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Lock, ShieldCheck, User } from 'lucide-react';
import type { ServicePlan, UserProfile, WebsiteSettings } from '../../types/practice';
import { auth } from '../../services/firebase';
import {
  submitConsultationRequest,
  RequestSubmissionError,
  type RequestReceipt,
  requestReceiptText,
} from '../../services/studio/bookingRequests';
import {
  BOOKING_STEPS,
  firstWizardError,
  requestableService,
  wizardStepError,
} from '../../shared/bookingWizard';
import { formatVisionINR } from '../../utils/visionPricing';
import { MagneticButton } from '../MagneticButton';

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
  'block mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] p-3 text-sm text-[#0F172A] focus:outline-2 focus:outline-[#C59B4B]';
const times = ['09:30', '11:00', '14:00', '16:30', '19:00'];
export function BookingWizard({
  services,
  practitioners,
  settings,
  preselectedService = null,
  onBookingCompleted,
  onCancel,
  onSignIn,
  reducedMotion = false,
}: BookingWizardProps) {
  const [step, setStep] = useState(1);
  const [serviceId, setServiceId] = useState(
    preselectedService?.id || services.find(requestableService)?.id || ''
  );
  const service = services.find((s) => s.id === serviceId);
  const [practitionerId, setPractitionerId] = useState('');
  const practitioner = practitioners.find((p) => p.id === practitionerId);
  const [user, setUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [name, setName] = useState(auth.currentUser?.displayName || '');
  const [phone, setPhone] = useState('');
  const [authMode, setAuthMode] = useState<'register' | 'signin'>('register');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountConsent, setAccountConsent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthTime, setBirthTime] = useState('');
  const [birthCity, setBirthCity] = useState('');
  const [latitude, setLatitude] = useState<number | ''>('');
  const [longitude, setLongitude] = useState<number | ''>('');
  const [intention, setIntention] = useState('');
  const [consent, setConsent] = useState(false);
  const [nonMedical, setNonMedical] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<RequestReceipt | null>(null);
  const submission = useRef<{ payload: string; key: string; uid: string } | null>(null);
  const submitting = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(
    () =>
      onAuthStateChanged(auth, (current) => {
        setUser(current);
        if (current?.displayName) setName((previous) => previous || current.displayName || '');
      }),
    []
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
    birthCity,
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
    if (step === 4 && !user?.email) { showError('Create an account or sign in to continue.'); return; }
    if (busy || uncertain) return;
    const message = wizardStepError(step, fields);
    if (message) {
      showError(message);
      return;
    }
    setError('');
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
      showError('Sign in before submitting or retrying your request.');
      return;
    }
    if (submission.current && submission.current.uid !== auth.currentUser.uid) {
      showError('Sign back into the account used for this request before retrying.');
      return;
    }
    await auth.currentUser.reload();
    if (!auth.currentUser.emailVerified) {
      showError('Verify your email before submitting your request.');
      return;
    }
    const payload = {
      workflow: 'unpaid_request',
      serviceId: serviceId,
      clientName: name,
      clientPhone: phone,
      practitionerPreference: practitioner?.name || '',
      whatsappConsent,
      date,
      time,
      timezone: 'Etc/UTC',
      consentVersion: PUBLISHED_CONSENT_VERSION,
      consentAccepted: consent,
      nonMedicalConfirmed: nonMedical,
      clientIntention: intention,
      birthDetails: { date: birthDate, time: birthTime, city: birthCity, latitude, longitude },
    };
    if (!submission.current)
      submission.current = {
        payload: JSON.stringify(payload),
        key: crypto.randomUUID(),
        uid: auth.currentUser.uid,
      };
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await submitConsultationRequest({
        ...JSON.parse(submission.current.payload),
        idempotencyKey: submission.current.key,
      });
      setReceipt(result);
      setUncertain(false);
      onBookingCompleted(result);
    } catch (error) {
      const canCorrect = error instanceof RequestSubmissionError && error.canCorrect;
      if (canCorrect) submission.current = null;
      setUncertain(!canCorrect);
      showError(
        error instanceof Error
          ? error.message
          : 'Request outcome is unknown. Retry the original submission.'
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const receiptText = receipt ? requestReceiptText(receipt) : null;
  const title = receipt ? 'Request received' : `${step}. ${BOOKING_STEPS[step - 1]}`;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E8E2D8] bg-white px-4 text-sm text-[#171B2D]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to home
      </button>
      <header className="mb-6 min-w-0 rounded-3xl border border-[#E8E2D8] bg-white p-4 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#A87F32]">
          Confidential consultation request
        </p>
        <h1 className="mt-1 text-2xl font-serif font-bold text-[#0F172A]">
          Your <em className="text-[#A66C4E]">Consultation</em>
        </h1>
        <p className="mt-2 text-sm text-[#526071]" role="status">
          {receipt
            ? receiptText!.heading
            : `Step ${step} of ${BOOKING_STEPS.length}: ${BOOKING_STEPS[step - 1]}`}
        </p>
        {!receipt && (
          <nav
            aria-label="Request progress"
            className="mt-4 flex max-w-full gap-2 overflow-x-auto pb-2"
          >
            {BOOKING_STEPS.map((label, index) => (
              <button
                type="button"
                key={label}
                aria-current={step === index + 1 ? 'step' : undefined}
                aria-label={`Step ${index + 1}: ${label}`}
                disabled={busy || uncertain || index + 1 >= step}
                onClick={() => {
                  setStep(index + 1);
                  setError('');
                }}
                className={`min-h-11 min-w-20 shrink-0 rounded-xl border px-2 py-2 text-xs ${step === index + 1 ? 'border-[#C59B4B] bg-[#FAF3E3] font-bold text-[#0F172A]' : 'border-[#E8E2D8] text-[#526071] disabled:opacity-60'}`}
              >
                <span className="block font-mono">{index + 1}</span>
                {label}
              </button>
            ))}
          </nav>
        )}
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-[#E2D8C3] bg-[#F8F6F0] p-3 text-xs text-[#526071]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#A87F32]" />
          Submitting a request does not confirm an appointment, reserve a time or collect payment.
        </p>
      </header>
      <section className="min-w-0 rounded-3xl border border-[#E8E2D8] bg-white p-4 shadow-sm sm:p-8">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="mb-4 text-xl font-serif font-bold text-[#0F172A] outline-none"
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
              if (step < BOOKING_STEPS.length) advance();
              else void submit();
            }}
          >
            <fieldset disabled={busy || uncertain} className="min-w-0 space-y-5">
              {step === 1 && (
                <>
                  <p className="text-sm text-[#526071]">
                    Choose an enabled service. Prices shown here are checked again by the server.
                  </p>
                  {services.length === 0 && (
                    <p role="status">No services available. Please return later.</p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {services.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        disabled={!requestableService(item)}
                        aria-pressed={serviceId === item.id}
                        onClick={() => setServiceId(item.id)}
                        className={`min-h-28 rounded-2xl border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${serviceId === item.id ? 'border-[#C59B4B] bg-[#FAF3E3] ring-1 ring-[#C59B4B]' : 'border-[#E8E2D8] bg-[#FCFBF9]'}`}
                      >
                        <span className="font-serif font-semibold text-[#0F172A]">{item.name}</span>
                        <span className="mt-2 block text-sm">
                          {formatVisionINR(item.price)} · {item.duration}
                        </span>
                        <span className="mt-1 block text-xs">
                          {requestableService(item)
                            ? 'Available for requests'
                            : 'Coming soon · unavailable'}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {step === 2 && (
                <>
                  <p className="text-sm text-[#526071]">
                    A preference is optional. Assignment is reviewed separately and is not reserved
                    here.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[{ id: '', name: 'No preference' }, ...practitioners].map((person) => (
                      <button
                        type="button"
                        key={person.id}
                        aria-pressed={practitionerId === person.id}
                        onClick={() => setPractitionerId(person.id)}
                        className={`flex min-h-16 items-center gap-3 rounded-2xl border p-4 text-left ${practitionerId === person.id ? 'border-[#C59B4B] bg-[#FAF3E3]' : 'border-[#E8E2D8] bg-[#FCFBF9]'}`}
                      >
                        <User className="h-5 w-5 text-[#A87F32]" />
                        {person.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {step === 3 && (
                <>
                  <p className="text-sm text-[#526071]">
                    Choose a preferred date and time in UTC/GMT (India time is UTC +05:30). These
                    are preferences, not live availability.
                  </p>
                  <label className="block text-sm">
                    Preferred date (UTC)
                    <input
                      type="date"
                      min={new Date().toISOString().slice(0, 10)}
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <fieldset>
                    <legend className="mb-2 text-sm">Preferred time (UTC/GMT)</legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {times.map((value) => (
                        <button
                          type="button"
                          key={value}
                          aria-pressed={time === value}
                          onClick={() => setTime(value)}
                          className={`flex min-h-11 items-center gap-2 rounded-xl border p-3 text-sm ${time === value ? 'border-[#C59B4B] bg-[#FAF3E3]' : 'border-[#E8E2D8]'}`}
                        >
                          <Clock className="h-4 w-4" />
                          {value}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}
              {step === 4 && (
                <>
                  {!user?.email && (
                    <div className="space-y-4 rounded-2xl border border-[#6B5133] bg-[#171410] p-5 text-[#F5E7D2]">
                      <h3 className="font-serif text-xl text-[#D9A87B]">Your journey begins here</h3>
                      <div className="flex gap-3">
                        <button type="button" aria-pressed={authMode === 'register'} onClick={() => setAuthMode('register')} className="min-h-11 underline">Create account</button>
                        <button type="button" aria-pressed={authMode === 'signin'} onClick={() => setAuthMode('signin')} className="min-h-11 underline">Already have an account? Sign in</button>
                      </div>
                      {authMode === 'register' && <label className="block text-sm">Full name
                        <input className={inputClass} value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={120} />
                      </label>}
                      <label className="block text-sm">Email address
                        <input className={inputClass} type="email" autoComplete="email" value={accountEmail} onChange={e => setAccountEmail(e.target.value)} />
                      </label>
                      <label className="block text-sm">Password
                        <input className={inputClass} type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} value={accountPassword} onChange={e => setAccountPassword(e.target.value)} />
                      </label>
                      {authMode === 'register' && <>
                        <label className="block text-sm">Confirm password
                          <input className={inputClass} type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
                        </label>
                      </>}
                      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={accountConsent} onChange={e => setAccountConsent(e.target.checked)} />I accept the required privacy and account consent for account creation or Google sign-in.</label>
                      <button type="button" disabled={authBusy} className="min-h-11 w-full rounded-xl bg-[#D9A87B] p-3 font-semibold text-[#171410]" onClick={async () => {
                        if (authMode === 'register' && accountPassword !== confirmPassword) { showError('Passwords do not match.'); return; }
                        setAuthBusy(true); setError('');
                        try {
                          if (authMode === 'register') await authService.registerClient({ name, email: accountEmail, password: accountPassword, consentAccepted: accountConsent });
                          else await authService.signInWithCredentials(accountEmail, accountPassword, 'client');
                          setAccountPassword(''); setConfirmPassword('');
                        } catch (e) { showError(e instanceof Error ? e.message : 'Authentication failed.'); }
                        finally { setAuthBusy(false); }
                      }}>{authBusy ? 'Please wait…' : authMode === 'register' ? 'Create account & continue' : 'Sign in & continue'}</button>
                      <button type="button" disabled={authBusy} className="min-h-11 w-full rounded-xl border border-[#D9A87B] p-3 text-[#F5E7D2]" onClick={async () => {
                        setAuthBusy(true); setError('');
                        try { await authService.signInWithGoogle(accountConsent); }
                        catch (e) { showError(e instanceof Error ? e.message : 'Google sign-in failed.'); }
                        finally { setAuthBusy(false); }
                      }}>Continue with Google</button>
                      <p className="text-xs text-[#D9A87B]">For Google sign-in, accept the consent checkbox above before continuing.</p>
                    </div>
                  )}
                  {user?.email && <label className="block text-sm">
                    Full name
                    <input
                      autoComplete="name"
                      maxLength={120}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      className={inputClass}
                    />
                  </label>}
                  <label className="block text-sm">
                    Signed-in email (linked to your account)
                    <input type="email" readOnly aria-readonly="true" value={user?.email || ''} placeholder="Sign in to display your email" className={inputClass} />
                    <span className="mt-1 block text-xs text-[#526071]">This email belongs to your account and cannot be edited here. If it is blank, sign in above.</span>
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
                        const cleaned = event.target.value.replace(/[^+\d]/g, '').replace(/(?!^)\+/g, '');
                        const prefix = cleaned.startsWith('+') ? '+' : '';
                        setPhone(prefix + cleaned.replace(/\D/g, '').slice(0, 13));
                      }}
                      className={inputClass}
                    />
                  </label>
                </>
              )}
              {step === 5 && (
                <>
                  <p className="text-sm text-[#526071]">
                    Enter known birth details. Coordinates and birth timezone are not resolved
                    automatically.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      Date of birth
                      <input
                        type="date"
                        max={new Date().toISOString().slice(0, 10)}
                        value={birthDate}
                        onChange={(event) => setBirthDate(event.target.value)}
                        className={inputClass}
                      />
                    </label>
                    <label className="block text-sm">
                      Birth time (24-hour local birth time)
                      <input
                        type="time"
                        value={birthTime}
                        onChange={(event) => setBirthTime(event.target.value)}
                        className={inputClass}
                      />
                    </label>
                  </div>
                  <label className="block text-sm">
                    Birth city and country
                    <input
                      maxLength={120}
                      value={birthCity}
                      onChange={(event) => setBirthCity(event.target.value)}
                      className={inputClass}
                    />
                  </label>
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
                          setLatitude(event.target.value === '' ? '' : Number(event.target.value))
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
                          setLongitude(event.target.value === '' ? '' : Number(event.target.value))
                        }
                        className={inputClass}
                      />
                    </label>
                  </div>
                </>
              )}
              {step === 6 && (
                <label className="block text-sm">
                  Question or intention (optional)
                  <textarea
                    maxLength={1000}
                    rows={5}
                    value={intention}
                    onChange={(event) => setIntention(event.target.value)}
                    className={inputClass}
                  />
                  <span className="mt-1 block text-xs text-[#526071]">
                    {intention.length}/1000 characters. Spiritual and educational reflection only.
                  </span>
                </label>
              )}
              {step === 7 && (
                <>
                  <p className="rounded-2xl border border-[#EBDAB5] bg-[#FAF3E3] p-4 text-sm text-[#7A5B20]">
                    {settings.requiredDisclaimer}
                  </p>
                  <p className="text-xs text-[#526071]">
                    Consent version {PUBLISHED_CONSENT_VERSION}. You can withdraw consent in your client portal; withdrawn
                    requests cannot be confirmed using older consent.
                  </p>
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={nonMedical}
                      onChange={(event) => setNonMedical(event.target.checked)}
                      className="mt-1 h-5 w-5 shrink-0"
                    />
                    <span>
                      I understand this reading is for spiritual and educational reflection only,
                      not medical, diagnostic or therapeutic advice.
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
                      I consent to storing and using my supplied birth details for my consultation.
                      I retain the right to withdraw consent.
                    </span>
                  </label>
                </>
              )}
              {step === 8 && (
                <>
                  <dl className="space-y-3 rounded-2xl border border-[#E8E2D8] bg-[#FAF8F5] p-4 text-sm">
                    {[
                      ['Service', service?.name || 'Unavailable'],
                      ['Service price', service ? formatVisionINR(service.price) : 'Unavailable'],
                      ['Practitioner preference', practitioner?.name || 'No preference'],
                      ['Requested time', `${date} ${time} UTC/GMT (unconfirmed)`],
                      ['Account email', user?.email || 'Not signed in'],
                      ['Name', name],
                      ['Phone', phone || 'Not supplied'],
                    ].map(([label, value]) => (
                      <div key={label} className="grid min-w-0 gap-1 sm:grid-cols-2">
                        <dt className="text-[#526071]">{label}</dt>
                        <dd className="min-w-0 break-words font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {user && !user.emailVerified && (
                    <div className="space-y-3 rounded-xl border border-[#D9A87B] bg-[#FAF3E3] p-4 text-sm text-[#4B371F]">
                      <strong>Verify your email before submitting</strong>
                      <p>You can review your booking now, but submission requires a verified email.</p>
                      <button type="button" className="min-h-11 underline" onClick={async () => {
                        try { await sendEmailVerification(user); setVerificationSent(true); setError(''); }
                        catch (e) { showError(e instanceof Error ? e.message : 'Could not send verification email.'); }
                      }}>Send verification email</button>
                      {verificationSent && <p role="status">Verification email sent. Check your inbox.</p>}
                      <button type="button" className="ml-4 min-h-11 underline" onClick={async () => {
                        try { await user.reload(); setUser(auth.currentUser ? { ...auth.currentUser, emailVerified: auth.currentUser.emailVerified } as FirebaseUser : null); setError(''); }
                        catch (e) { showError(e instanceof Error ? e.message : 'Could not refresh verification.'); }
                      }}>I've verified my email</button>
                    </div>
                  )}
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={whatsappConsent}
                      onChange={(event) => setWhatsappConsent(event.target.checked)}
                      className="mt-1 h-5 w-5 shrink-0"
                    />
                    <span>
                      I consent to manual WhatsApp follow-up at the supplied international phone
                      number (optional).
                    </span>
                  </label>
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                    {service?.price === 0
                      ? '₹0 request: the administrator must verify that the service is still legitimately free and reserve an available slot.'
                      : 'No payment is collected here. A paid service requires independent payment verification before confirmation.'}{' '}
                    Submitting does not confirm an appointment.
                  </p>
                </>
              )}
              <div className="flex flex-col-reverse gap-3 pt-4 sm:flex-row sm:justify-between">
                {step > 1 && (
                  <MagneticButton
                    type="button"
                    variant="ghost"
                    reducedMotion={reducedMotion}
                    onClick={() => {
                      setStep((previous) => previous - 1);
                      setError('');
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </MagneticButton>
                )}
                <MagneticButton
                  type="submit"
                  variant={step === 8 ? 'gold' : 'primary'}
                  reducedMotion={reducedMotion}
                  disabled={busy || uncertain}
                >
                  {step === 8 ? (
                    <>
                      <Lock className="h-4 w-4" />
                      Submit consultation request
                    </>
                  ) : (
                    <>
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </MagneticButton>
              </div>
            </fieldset>
            {busy && (
              <p role="status" className="mt-3 text-sm">
                Submitting your request…
              </p>
            )}
            {uncertain && (
              <div className="mt-4 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
                <p>
                  The server may have received the original request. Your original details are kept
                  for a safe retry. Do not start a second request or change accounts until the
                  outcome is known.
                </p>
                <MagneticButton
                  type="button"
                  disabled={busy}
                  reducedMotion={reducedMotion}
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
            <p>
              {receiptText!.description}
            </p>
            <dl className="space-y-3 rounded-2xl border border-[#E8E2D8] bg-[#FAF8F5] p-4">
              {[
                ['Reference', receipt.id],
                ['Status', receipt.status.replaceAll('_',' ')],
                ['Service', receipt.serviceName],
                [
                  'Requested time',
                  `${receipt.date} ${receipt.timeSlot} ${receipt.appointmentTimezone}`,
                ],
                [
                  'Payment',
                  receiptText!.payment,
                ],
              ].map(([label, value]) => (
                <div key={label} className="grid min-w-0 gap-1 sm:grid-cols-2">
                  <dt className="text-[#526071]">{label}</dt>
                  <dd className="min-w-0 break-all font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <MagneticButton type="button" onClick={onCancel} reducedMotion={reducedMotion}>
              Return home
            </MagneticButton>
          </div>
        )}
      </section>
    </div>
  );
}
