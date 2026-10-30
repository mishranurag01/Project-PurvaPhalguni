import { formatVisionINR } from '../../utils/visionPricing';
import React, { useState, useEffect, useRef } from 'react';
import { ServicePlan, UserProfile, WebsiteSettings } from '../../types/practice';
import { submitConsultationRequest, RequestSubmissionError, type RequestReceipt } from '../../services/studio/bookingRequests';
import { auth } from '../../services/firebase';
import { MagneticButton } from '../MagneticButton';
import {
  CheckCircle2,
  Calendar,
  Clock,
  User,
  ShieldCheck,
  CreditCard,
  Download,
  Mail,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  HeartPulse,
  MapPin,
  Lock,
  AlertCircle
} from 'lucide-react';
import { soundSynth } from '../../utils/soundAmbience';

interface BookingWizardProps {
  services: ServicePlan[];
  practitioners: UserProfile[];
  settings: WebsiteSettings;
  preselectedService?: ServicePlan | null;
  onBookingCompleted: (booking: RequestReceipt) => void;
  onCancel: () => void;
  reducedMotion?: boolean;
}

export const BookingWizard: React.FC<BookingWizardProps> = ({
  services,
  practitioners,
  settings,
  preselectedService = null,
  onBookingCompleted,
  onCancel,
  reducedMotion = false
}) => {
  // Step 1 to 9
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Form State
  const [selectedService, setSelectedService] = useState<ServicePlan>(preselectedService || services[0]);
  const [selectedPractitioner, setSelectedPractitioner] = useState<UserProfile>(practitioners[0] || null);
  const [bookingDate, setBookingDate] = useState<string>('');
  const [bookingTime, setBookingTime] = useState<string>('');

  // Contact information; identity email comes from Firebase Authentication.
  const [clientName, setClientName] = useState<string>(auth.currentUser?.displayName || '');
  const clientEmail = auth.currentUser?.email || '';
  const [clientPhone, setClientPhone] = useState<string>('');

  // Birth details are explicitly supplied by the client.
  const [birthDate, setBirthDate] = useState<string>('');
  const [birthTime, setBirthTime] = useState<string>('');
  const [birthCity, setBirthCity] = useState<string>('');
  const [birthLat, setBirthLat] = useState<number | ''>('');
  const [birthLon, setBirthLon] = useState<number | ''>('');

  // Question/Intention
  const [clientIntention, setClientIntention] = useState<string>(
    ''
  );

  // Consent
  const [consentAcknowledged, setConsentAcknowledged] = useState<boolean>(false);
  const [nonMedicalConfirmed, setNonMedicalConfirmed] = useState<boolean>(false);

  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const submission = useRef<{ payload: string; key: string } | null>(null);
  const submitting = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Completed booking reference
  const [createdBooking, setCreatedBooking] = useState<RequestReceipt | null>(null);

  useEffect(() => {
    if (selectedService) {
      const match = services.find((s) => s.id === selectedService.id);
      if (
        match &&
        (match.price !== selectedService.price ||
          match.duration !== selectedService.duration ||
          match.name !== selectedService.name)
      ) {
        setSelectedService(match);
      }
    }
  }, [services, selectedService]);

  // Illustrative only: never represent these as real-time availability.
  const availableTimeSlots = [
    '09:30 GMT (Morning Quiet)',
    '11:00 GMT (Solar Ascent)',
    '14:00 GMT (Midday Zenith)',
    '16:30 GMT (Twilight Pacing)',
    '19:00 GMT (Evening Haven)'
  ];

  const handleNext = () => {
    soundSynth.playSoftTap();
    setCurrentStep((prev) => Math.min(prev + 1, 9));
  };

  const handleBack = () => {
    soundSynth.playSoftTap();
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleSubmitRequest = async () => {
    if (submitting.current || createdBooking) return;
    const payload = {
      workflow: 'unpaid_request', serviceId: selectedService.id, clientName, clientPhone,
      practitionerPreference: selectedPractitioner?.name || '',
      whatsappConsent, date: bookingDate, time: bookingTime.slice(0, 5), timezone: 'Etc/UTC',
      consentVersion: 'v2.4', consentAccepted: consentAcknowledged, nonMedicalConfirmed,
      clientIntention, birthDetails: { date: birthDate, time: birthTime, city: birthCity, latitude: birthLat === '' ? null : birthLat, longitude: birthLon === '' ? null : birthLon },
    };
    const serialized = JSON.stringify(payload);
    // Keep the same key across network retries; changed details start a new request.
    if (submission.current && submission.current.payload !== serialized) {
      setSubmitError('A previous submission may have reached the server. Retry its original details or check with the administrator before starting a different request.');
      return;
    }
    if (!submission.current) submission.current = { payload: serialized, key: crypto.randomUUID() };
    submitting.current = true; setIsSubmitting(true); setSubmitError('');
    try {
      const receipt = await submitConsultationRequest({ ...payload, idempotencyKey: submission.current.key });
      setCreatedBooking(receipt); setCurrentStep(9); onBookingCompleted(receipt);
    } catch (error) {
      if (error instanceof RequestSubmissionError && error.canCorrect) submission.current = null;
      setSubmitError(error instanceof Error ? error.message : 'Request could not be recorded.');
    }
    finally { submitting.current = false; setIsSubmitting(false); }
  };

  return (
    <div className="py-12 px-4 sm:px-6 lg:px-8 xl:px-12 max-w-6xl xl:max-w-7xl mx-auto">
      {/* Obvious return path for visitors exploring the booking flow. */}
      <div className="mb-5 flex items-center justify-start">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Back to home page"
          className="group inline-flex min-h-11 items-center gap-2.5 rounded-full border border-[#E8E2D8] bg-white px-4 py-2.5 text-sm font-medium text-[#171B2D] shadow-sm transition-colors hover:border-[#A66C4E]/50 hover:bg-[#F4ECE4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A66C4E]"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" aria-hidden="true" />
          <span>Back to home</span>
        </button>
      </div>
      {/* Wizard Header Progress */}
      <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E8E2D8]">
          <div>
            <span className="text-xs uppercase tracking-widest text-[#C59B4B] font-semibold">
              Reservation Flow
            </span>
            <h2 className="text-2xl font-serif font-bold text-[#0F172A] mt-0.5">
              Book a <em className="text-[#A66C4E]">Confidential Consultation</em>
            </h2>
          </div>
          <div className="text-xs font-mono text-[#78716C] bg-[#FAF8F5] px-3 py-1.5 rounded-lg border border-[#E8E2D8]">
            Step {currentStep} of 9
          </div>
        </div>

        {/* 9 Step Square Tabs Progress Navigation */}
        <div className="mt-5 grid grid-cols-9 gap-1 sm:gap-2.5">
          {[
            { num: 1, label: 'Modality' },
            { num: 2, label: 'Practitioner' },
            { num: 3, label: 'Schedule' },
            { num: 4, label: 'Profile' },
            { num: 5, label: 'Birth Data' },
            { num: 6, label: 'Intention' },
            { num: 7, label: 'Consent' },
            { num: 8, label: 'Request' },
            { num: 9, label: 'Sanctuary' }
          ].map((step) => {
            const isCurrent = currentStep === step.num;
            const isCompleted = currentStep > step.num;
            const isAccessible = step.num <= currentStep;

            return (
              <button
                key={step.num}
                type="button"
                disabled={!isAccessible}
                onClick={() => {
                  if (isAccessible) {
                    soundSynth.playSoftTap();
                    setCurrentStep(step.num);
                    window.scrollTo({ top: 100, behavior: 'smooth' });
                  }
                }}
                className={`py-2.5 px-1 rounded-xl text-center flex flex-col items-center justify-center transition-all duration-300 transform select-none ${
                  isCurrent
                    ? 'bg-[#FAF3E3] text-[#0F172A] font-bold border border-[#C59B4B] scale-105 shadow-md ring-2 ring-[#C59B4B]/30 z-10'
                    : isCompleted
                    ? 'bg-white text-[#C59B4B] border border-[#E8E2D8] hover:border-[#C59B4B] hover:scale-105 cursor-pointer shadow-2xs'
                    : 'bg-[#F5F2EB]/50 text-[#A8A29E] border border-transparent cursor-not-allowed opacity-60'
                }`}
                title={`Step ${step.num}: ${step.label}`}
              >
                <span className={`text-xs font-mono font-bold leading-none ${isCurrent ? 'text-[#C59B4B]' : ''}`}>
                  0{step.num}
                </span>
                <span className="hidden sm:inline text-[9px] md:text-[10px] truncate max-w-full mt-1 tracking-tight">
                  {step.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Encrypted Sanctuary Intake Assurance */}
        <div className="mt-4 p-3 rounded-2xl bg-[#F8F6F0] border border-[#E2D8C3] text-xs text-[#526071] flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#C59B4B] shrink-0" />
          <span><strong>Secure Consultation Intake:</strong> Your request is private. Submitting it does not confirm an appointment or collect payment.</span>
        </div>
      </div>

      {/* Main Wizard Form Container */}
      <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-10 shadow-sm relative">
        {/* Step 1: Select Service */}
        {currentStep === 1 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              1. Select Your Reading Modality
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              Choose the depth of celestial chronobiology and cartomantic inquiry that serves your current inquiry.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {services.filter(s => s.isActive).map((s) => (
                <div
                  key={s.id}
                  onClick={() => setSelectedService(s)}
                  className={`p-5 rounded-2xl border cursor-pointer transition-all duration-300 transform active:scale-95 ${
                    selectedService.id === s.id
                      ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/80 scale-[1.03] shadow-md -translate-y-1'
                      : 'bg-[#FCFBF9] border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.015] hover:shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#A87F32] font-semibold">{s.code}</span>
                    <span className="text-lg font-serif font-bold text-[#0F172A]">{formatVisionINR(s.price)}</span>
                  </div>
                  <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-2">{s.name}</h4>
                  <div className="flex items-center gap-1 text-[11px] text-[#78716C] mt-2">
                    <Clock className="w-3 h-3 text-[#C59B4B]" />
                    <span>{s.duration}</span>
                  </div>
                  <p className="text-xs text-[#526071] mt-3 line-clamp-3 leading-relaxed">
                    {s.shortDesc}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-6 flex justify-end">
              <MagneticButton variant="primary" onClick={handleNext} reducedMotion={reducedMotion}>
                <span>Continue to Practitioner Selection</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 2: Select Practitioner */}
        {currentStep === 2 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              2. Select Assigned Practitioner
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              Choose a practitioner preference for review. This does not reserve a practitioner; assignment is confirmed separately.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {practitioners.map((practitioner) => (
                <div
                  key={practitioner.id}
                  onClick={() => setSelectedPractitioner(practitioner)}
                  className={`p-6 rounded-2xl border cursor-pointer transition-all duration-300 transform active:scale-95 ${
                    selectedPractitioner?.id === practitioner.id
                      ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/80 scale-[1.03] shadow-md -translate-y-1'
                      : 'bg-[#FCFBF9] border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.015] hover:shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#E8E2D8] flex items-center justify-center text-[#C59B4B]">
                      <User className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-serif text-lg font-bold text-[#0F172A]">
                        {practitioner.name}
                      </h4>
                      <p className="text-xs text-[#A87F32] font-medium">{practitioner.specialty}</p>
                    </div>
                  </div>
                  <p className="text-xs text-[#526071] mt-3 leading-relaxed">{practitioner.bio}</p>
                </div>
              ))}
            </div>

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton variant="primary" onClick={handleNext} reducedMotion={reducedMotion}>
                <span>Select Calendar Window</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 3: Date & Time */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              3. Select Date & Time Slot
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              Consultations are conducted in our private video sanctuary. Choose your preferred arrival time.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-2 text-[10px]">
                  Preferred Calendar Date (request only)
                </label>
                <input
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] text-xs font-mono focus:border-[#C59B4B] focus:outline-none"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-2 text-[10px]">
                  Preferred time (unverified)
                </label>
                <div className="space-y-2">
                  {availableTimeSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setBookingTime(slot)}
                      className={`w-full text-left p-3 rounded-xl border text-xs transition-all duration-200 transform cursor-pointer active:scale-95 flex items-center justify-between ${
                        bookingTime === slot
                          ? 'bg-[#FAF3E3] border-[#C59B4B] ring-1 ring-[#C59B4B] scale-[1.02] shadow-xs font-semibold text-[#0F172A]'
                          : 'bg-[#FCFBF9] border-[#E8E2D8] hover:bg-white hover:scale-[1.01] text-[#526071]'
                      }`}
                    >
                      <span>{slot}</span>
                      {bookingTime === slot && <CheckCircle2 className="w-3.5 h-3.5 text-[#C59B4B]" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton variant="primary" onClick={handleNext} reducedMotion={reducedMotion}>
                <span>Account & Profile</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 4: Account / Authentication */}
        {currentStep === 4 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              4. Your Contact Details
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              Your consultation records, birth chart calculations, and reading summaries will be securely preserved in your Client Portal.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  Full Name
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  Confidential Email
                </label>
                <input
                  type="email"
                  value={clientEmail}
                  readOnly
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  Phone (optional; include + and country code)
                </label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  Portal Password
                </label>
                <input
                  type="password"
                  defaultValue="••••••••••••"
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>
            </div>

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton variant="primary" onClick={handleNext} reducedMotion={reducedMotion}>
                <span>Enter Birth Coordinates</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 5: Birth Details */}
        {currentStep === 5 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              5. Enter Exact Birth Coordinates
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              Required for Sidereal Lahiri astronomical ephemeris calculation. Please reference your birth certificate for exact minute.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  Exact Minute of Birth (24h)
                </label>
                <input
                  type="time"
                  value={birthTime}
                  onChange={(e) => setBirthTime(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider font-semibold text-[#0F172A] mb-1 text-[10px]">
                  City & Country of Birth
                </label>
                <input
                  type="text"
                  value={birthCity}
                  onChange={(e) => setBirthCity(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] focus:outline-none focus:border-[#C59B4B]"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FCFBF9] border border-[#E8E2D8] text-xs text-[#64748B]">
              <strong className="text-[#0F172A]">Birth coordinates:</strong> Enter known coordinates; no automatic location or timezone lookup is performed.
              <label className="block mt-2">Latitude<input type="number" min="-90" max="90" step="any" value={birthLat} onChange={event => setBirthLat(event.target.value === '' ? '' : Number(event.target.value))} className="block border rounded p-2" /></label>
              <label className="block mt-2">Longitude<input type="number" min="-180" max="180" step="any" value={birthLon} onChange={event => setBirthLon(event.target.value === '' ? '' : Number(event.target.value))} className="block border rounded p-2" /></label>
            </div>

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton variant="primary" onClick={handleNext} reducedMotion={reducedMotion}>
                <span>Reading Intention</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 6: Question or Intention */}
        {currentStep === 6 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              6. Your Question or Reflective Intention
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              What questions or life themes are asking for your attention? Please note: this is a spiritual inquiry, not a symptom diagnostic.
            </p>

            <textarea
              rows={5}
              value={clientIntention}
              onChange={(e) => setClientIntention(e.target.value)}
              placeholder="e.g. Exploring mental hypervigilance, creative pacing, or preparing for an upcoming vocational transition..."
              className="w-full p-4 rounded-2xl border border-[#E8E2D8] bg-[#FCFBF9] text-xs sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#C59B4B] leading-relaxed"
            />

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton variant="primary" onClick={handleNext} reducedMotion={reducedMotion}>
                <span>Review Ethical Consent</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 7: Review Consent */}
        {currentStep === 7 && (
          <div className="space-y-6">
            <h3 className="text-xl font-serif font-bold text-[#0F172A]">
              7. Informed Consent & Ethical Acknowledgment
            </h3>
            <p className="text-xs sm:text-sm text-[#526071]">
              Please review and check our ethical boundaries before submitting your request.
            </p>

            <div className="p-5 rounded-2xl bg-[#FAF3E3] border border-[#EBDAB5] text-xs text-[#7A5B20] leading-relaxed">
              <div className="flex items-center gap-2 font-bold mb-1">
                <HeartPulse className="w-4 h-4 text-[#C59B4B]" />
                <span>Mandatory Legal Policy:</span>
              </div>
              <p>{settings.requiredDisclaimer}</p>
            </div>

            <div className="space-y-3 pt-2">
              <label className="flex items-start gap-3 cursor-pointer text-xs text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={nonMedicalConfirmed}
                  onChange={(e) => setNonMedicalConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-[#E8E2D8] text-[#C59B4B] focus:ring-[#C59B4B]"
                />
                <span>
                  I understand that this reading is for spiritual and educational reflection only and does not provide medical, diagnostic, or therapeutic advice.
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer text-xs text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={consentAcknowledged}
                  onChange={(e) => setConsentAcknowledged(e.target.checked)}
                  className="mt-0.5 rounded border-[#E8E2D8] text-[#C59B4B] focus:ring-[#C59B4B]"
                />
                <span>
                  I give consent for my birth details to be calculated via the Sidereal Lahiri astronomical engine and stored in my client sanctuary. I retain the right to withdraw consent at any time.
                </span>
              </label>
            </div>

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton
                variant="primary"
                onClick={handleNext}
                disabled={!consentAcknowledged || !nonMedicalConfirmed}
                className={!consentAcknowledged || !nonMedicalConfirmed ? 'opacity-50 cursor-not-allowed' : ''}
                reducedMotion={reducedMotion}
              >
                <span>Review Request</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 8: Unpaid request submission */}
        {currentStep === 8 && (
          <div className="space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8E2D8]">
              <div>
                <h3 className="text-xl font-serif font-bold text-[#0F172A]">
                  8. Submit Consultation Request
                </h3>
                <p className="text-xs text-[#64748B]">Request only — no appointment confirmation, purchase, or payment.</p>
              </div>
              <div className="text-right">
                <span className="text-xs text-[#78716C]">Service price (INR):</span>
                <div className="text-2xl font-serif font-bold text-[#0F172A]">
                  {formatVisionINR(selectedService.price)}
                </div>
              </div>
            </div>

            {/* Booking Summary Box */}
            <div className="bg-[#FAF8F5] p-4 rounded-xl border border-[#E8E2D8] text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Service:</span>
                <span className="font-semibold text-[#0F172A]">{selectedService.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Practitioner preference:</span>
                <span className="font-semibold text-[#0F172A]">{selectedPractitioner?.name || 'Pending assignment'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Date & Slot:</span>
                <span className="font-semibold text-[#0F172A]">{bookingDate} at {bookingTime}</span>
              </div>
            </div>

            <label className="flex items-start gap-3 text-xs"><input type="checkbox" checked={whatsappConsent} onChange={event => setWhatsappConsent(event.target.checked)} />I consent to manual WhatsApp follow-up about this request at the phone number I provided (optional; include + and country code).</label>
            {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
            <p className="text-xs text-[#64748B]">Sign in using the website Sign In link before submitting. The request uses your signed-in account email.</p>
            {/*
              RELEASE SAFETY MASK — TODO(remove only after verified payment integration):
              The temporary ₹9 UPI QR, recipient details and deep link are intentionally
              NOT rendered. Keep payment collection disabled until Razorpay (or an
              independently verified, persistent manual UPI backend) is connected,
              admin reconciliation and consent/booking checks pass, and production
              tests confirm no unverified booking can be marked paid or confirmed.
              Do not remove this mask merely because VISION is merged or deployed.
            */}
            {selectedService.code === 'A' && selectedService.price === 9 && (
              <section className="rounded-2xl border border-[#C59B4B]/50 bg-[#FAF8F5] p-5 space-y-3" aria-label="Astrology preview payment temporarily unavailable">
                <h4 className="font-serif text-lg text-[#0F172A]">Astrology preview · ₹9</h4>
                <p className="text-sm text-[#526071]">Payment is temporarily unavailable while secure verification is being prepared. Please do not send a UPI transfer for this booking.</p>
                <p className="text-xs text-[#64748B]">This is a preview only. No appointment is confirmed and no payment is collected here.</p>
              </section>
            )}

            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="status">
              Submit an unpaid consultation request for administrator review. Times are preferences, not confirmed availability. No appointment is confirmed and no payment is collected. The server validates the current service price.
            </div>

            <div className="pt-6 flex items-center justify-between">
              <MagneticButton variant="ghost" onClick={handleBack} reducedMotion={reducedMotion}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </MagneticButton>
              <MagneticButton
                variant="gold"
                onClick={handleSubmitRequest}
                disabled={isSubmitting || !!createdBooking || !bookingDate || !bookingTime || !selectedService.isActive || !consentAcknowledged || !nonMedicalConfirmed}
                reducedMotion={reducedMotion}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Submitting Request…' : 'Submit Unpaid Request'}</span>
              </MagneticButton>
            </div>
          </div>
        )}

        {/* Step 9: Confirmation & Calendar Reminder */}
        {currentStep === 9 && createdBooking && (
          <div className="text-center py-6 space-y-6">
            <div className="w-16 h-16 mx-auto rounded-full bg-[#FAF3E3] border border-[#C59B4B] flex items-center justify-center text-[#C59B4B]">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <span className="text-xs uppercase tracking-widest text-[#C59B4B] font-semibold">
                Request Received
              </span>
              <h3 className="text-3xl font-serif font-bold text-[#0F172A] mt-1">
                Your Consultation Request Was Received
              </h3>
              <p className="text-xs sm:text-sm text-[#526071] mt-2 max-w-md mx-auto leading-relaxed">
                Your appointment is not confirmed. No email or calendar invitation was sent to <strong>{clientEmail}</strong>.
              </p>
            </div>

            {/* Voucher Box */}
            <div className="bg-[#FAF8F5] p-6 rounded-2xl border border-[#E8E2D8] text-left text-xs max-w-lg mx-auto space-y-2.5">
              <div className="flex justify-between border-b border-[#E8E2D8]/60 pb-2">
                <span className="text-[#64748B]">Booking Ref:</span>
                <span className="font-mono font-semibold text-[#0F172A]">{createdBooking.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Service:</span>
                <span className="font-semibold text-[#0F172A]">{createdBooking.serviceName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Practitioner:</span>
                <span className="font-semibold text-[#0F172A]">Pending assignment</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Requested date & time (unconfirmed):</span>
                <span className="font-semibold text-[#0F172A]">{createdBooking.date} at {createdBooking.timeSlot} {createdBooking.appointmentTimezone}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E8E2D8]/60">
                <span className="text-[#64748B]">Payment:</span>
                <span className="text-[#C59B4B]">Pending · No payment collected</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <MagneticButton
                variant="primary"
                onClick={onCancel}
                reducedMotion={reducedMotion}
              >
                <span>Return to Sanctuary</span>
              </MagneticButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
