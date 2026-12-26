import { appHref } from '../../shared/appNavigation';
import { servicePriceAcknowledgement } from '../../shared/publicServiceCatalog';
import { birthIssue, birthTime24, calendarToday, type BirthField } from "../../shared/birthValidation";
import { bookingReferenceQuery } from "../../shared/bookingPayment";
import { BookingPaymentFlow } from "./payments/BookingPaymentFlow";
import { loadBookingDraft, saveBookingDraft, newBookingReference, DraftSaveError, type BookingDraftFields } from "../../services/studio/bookingDrafts";
import {
  paymentRecoveryKey,
  paymentRequest,
  type ResumableBooking,
} from "../../services/studio/customerPayments";
import { IndiaBirthLocation, type IndiaBirthPlace } from "./IndiaBirthLocation";
import { PUBLISHED_CONSENT_VERSION } from "../../shared/consentPolicy";
import { requestEmailVerification, requestPasswordReset } from "../../services/authEmailActions";
import { IdentityAccessService } from "../../services/identityAccessService";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  Info,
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
} from "../../services/studio/bookingRequests";
import {
  BOOKING_STEPS,
  firstWizardError,
  requestableService,
  wizardStepError,
  preferredTimeIsPast,
} from "../../shared/bookingWizard";
import { ServicePrice } from "./ServicePrice";
import { MagneticButton } from "../MagneticButton";

interface BookingWizardProps {
  services: ServicePlan[];
  practitioners: UserProfile[];
  settings: WebsiteSettings;
  preselectedService?: ServicePlan | null;
  initialClientProfile?: UserProfile | null;
  cancelLabel?: string;
  onBookingCompleted: (booking: RequestReceipt) => void;
  onCancel: () => void;
  onSignIn?: () => void;
  reducedMotion?: boolean;
}
const inputClass =
  "booking-input block mt-2 min-h-12 w-full min-w-0 rounded-lg border border-[#E6E5E1] bg-white p-3 text-sm text-[#30302C] focus:outline-2 focus:outline-[#C9A47C]";
const formatBirthTime = (value: string) => {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return "Select birth time";
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
};

type WheelColumnProps = {
  label: string;
  options: number[];
  value: number;
  onChange: (value: number) => void;
  onValidityChange: (valid: boolean) => void;
};
function WheelColumn({ label, options, value, onChange, onValidityChange }: WheelColumnProps) {
  const wheelElement = useRef<HTMLDivElement>(null);
  const lastWheel = useRef(0);
  const wheelAction = useRef<(delta: number) => void>(() => {});
  const startY = useRef<number | null>(null);
  const wheelRemainder = useRef(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  const validEntry = (text: string) => text.trim() !== "" && Number.isInteger(Number(text)) && options.includes(Number(text));
  const [motionKey, setMotionKey] = useState(0);
  const index = Math.max(0, options.indexOf(value));
  const wrap = (offset: number) => {
    setInvalid(false); setEditing(false); onValidityChange(true);
    const next =
      (index + (offset % options.length) + options.length) % options.length;
    setMotionKey((previous) => previous + 1);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const reel = wheelElement.current?.firstElementChild as HTMLElement | null;
      reel?.getAnimations().forEach(animation => animation.cancel());
      const rowHeight = (wheelElement.current?.clientHeight || 168) / 3;
      reel?.animate([{transform:`translateY(${offset > 0 ? rowHeight : -rowHeight}px)`}, {transform:"translateY(0)"}], {duration:160, easing:"ease-out"});
    }
    onChange(options[next]);
  };
  wheelAction.current = (delta) => {
    if (editing) return;
    wheelRemainder.current += delta;
    if (Math.abs(wheelRemainder.current) < 35) return;
    const direction = Math.sign(wheelRemainder.current);
    wheelRemainder.current = 0;
    if (performance.now() - lastWheel.current < 100) return;
    lastWheel.current = performance.now();
    wrap(direction);
  };
  useEffect(() => {
    const element = wheelElement.current;
    const wheel = (event: WheelEvent) => {
      event.preventDefault(); event.stopPropagation();
      wheelAction.current(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 168 : 1));
    };
    element?.addEventListener("wheel", wheel, {passive:false});
    return () => element?.removeEventListener("wheel", wheel);
  }, []);
  const finishEdit = () => {
    if (!validEntry(draft)) {
      setInvalid(true); onValidityChange(false);
      return;
    }
    onChange(Number(draft));
    setInvalid(false); onValidityChange(true); setEditing(false);
  };
  return (
    <div className="min-w-0 text-center">
      <div className="mb-3 text-xs font-medium text-[#73736C]">{label}</div>
      <div
        role="group"
        aria-label={label}
        ref={wheelElement}
        onTouchStart={(event) => {
          event.stopPropagation();
          startY.current = event.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(event) => event.stopPropagation()}
        onTouchEnd={(event) => {
          event.stopPropagation();
          if (editing || startY.current === null) return;
          const distance =
            startY.current -
            (event.changedTouches[0]?.clientY ?? startY.current);
          if (Math.abs(distance) > 14)
            wrap(
              Math.sign(distance) *
                1,
            );
          startY.current = null;
        }}
        className="select-none touch-none overflow-hidden rounded-lg overscroll-contain"
      >
        <div
          data-motion={motionKey}
        >
        {[-1, 0, 1].map((offset) => {
          const option =
            options[(index + offset + options.length) % options.length];
          return offset === 0 && editing ? (
            <input
              key={offset}
              autoFocus
              inputMode="numeric"
              type="number"
              min={options[0]}
              max={options[options.length - 1]}
              aria-label={`Enter ${label.toLowerCase()}`}
              value={draft}
              aria-invalid={invalid}
              aria-describedby={invalid ? `clock-${label}-error` : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                const valid = validEntry(event.target.value);
                setInvalid(!valid); onValidityChange(valid);
              }}
              onBlur={finishEdit}
              onKeyDown={(event) => {
                if (event.key === "Enter") finishEdit();
                if (event.key === "Escape") { event.stopPropagation(); setEditing(false); setInvalid(false); onValidityChange(true); }
              }}
              className="h-14 w-full border-y-2 border-[#D9A87B] bg-[#FFF9F1] text-center text-xl font-semibold text-[#30302C] outline-none"
            />
          ) : (
            <button
              key={offset}
              type="button"
              aria-label={
                offset === 0
                  ? `Edit ${label.toLowerCase()}: ${String(value).padStart(2, "0")}`
                  : `Select ${label.toLowerCase()} ${String(option).padStart(2, "0")}`
              }
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  wrap(1);
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  wrap(-1);
                }
              }}
              onClick={() => {
                if (offset) wrap(offset);
                else {
                  setDraft(String(value));
                  setEditing(true);
                }
              }}
              className={`flex h-14 w-full items-center justify-center text-xl ${offset === 0 ? "border-y-2 border-[#D9A87B] bg-[#FFF9F1] font-semibold text-[#30302C]" : "text-[#9B9993]"}`}
            >
              {String(option).padStart(2, "0")}
            </button>
          );
        })}
        </div>
      </div>
      {invalid && <p id={`clock-${label}-error`} role="alert" className="booking-field-error">Enter {options[0]}–{options[options.length - 1]}.</p>}
    </div>
  );
}
export function BookingWizard({
  services,
  settings,
  preselectedService = null,
  initialClientProfile = null,
  cancelLabel = "Back to home",
  onBookingCompleted,
  onCancel,
}: BookingWizardProps) {
  const [step, setStep] = useState(() =>
    typeof window !== "undefined" &&
    bookingReferenceQuery(window.location.search)
      ? 3
      : 1,
  );
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [preferenceInfoOpen, setPreferenceInfoOpen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setSummaryExpanded(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [consultationMode, setConsultationMode] = useState<"in_person" | "online_text" | "">("");
  const [communicationChannel, setCommunicationChannel] = useState<"whatsapp" | "telegram" | "email" | "">("");
  const [serviceId, setServiceId] = useState(
    preselectedService?.id ?? "",
  );
  const service = services.find((s) => s.id === serviceId);
  const [user, setUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [name, setName] = useState(initialClientProfile?.name || auth.currentUser?.displayName || "");
  const [phone, setPhone] = useState(initialClientProfile?.phone || "");
  const [authMode, setAuthMode] = useState<"register" | "signin">(() =>
    typeof window !== "undefined" &&
    bookingReferenceQuery(window.location.search)
      ? "signin"
      : "register",
  );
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
  const [birthDate, setBirthDate] = useState(initialClientProfile?.birthDate || "");
  const [birthTime, setBirthTime] = useState(initialClientProfile?.birthTime || "");
  const [birthClockOpen, setBirthClockOpen] = useState(false);
  const [birthClockHour, setBirthClockHour] = useState(12);
  const [birthClockMinute, setBirthClockMinute] = useState(0);
  const [birthClockPeriod, setBirthClockPeriod] = useState<"AM" | "PM">("AM");
  const [clockHoursValid, setClockHoursValid] = useState(true);
  const [clockMinutesValid, setClockMinutesValid] = useState(true);
  const openBirthClock = () => {
    setClockHoursValid(true); setClockMinutesValid(true);
    const match = /^(\d{2}):(\d{2})$/.exec(birthTime);
    if (match) {
      const hour = Number(match[1]);
      setBirthClockHour(hour % 12 || 12);
      setBirthClockMinute(Number(match[2]));
      setBirthClockPeriod(hour >= 12 ? "PM" : "AM");
    } else { setBirthClockHour(12); setBirthClockMinute(0); setBirthClockPeriod("AM"); }
    setBirthClockOpen(true);
  };
  const clockDialog = useRef<HTMLDialogElement>(null);
  // A modal clock must isolate page scrolling, including mobile touch scrolling.
  useEffect(() => {
    if (!birthClockOpen) return;
    const dialog = clockDialog.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    const x = window.scrollX, y = window.scrollY;
    const previousBody = {position:document.body.style.position, top:document.body.style.top, left:document.body.style.left, width:document.body.style.width, overflow:document.body.style.overflow};
    const previousHtmlOverflow = document.documentElement.style.overflow;
    Object.assign(document.body.style, {position:"fixed", top:`-${y}px`, left:`-${x}px`, width:"100%", overflow:"hidden"});
    document.documentElement.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      Object.assign(document.body.style, previousBody);
      document.documentElement.style.overflow = previousHtmlOverflow;
      window.scrollTo({top:y,left:x,behavior:"instant"});
      previousFocus?.focus({preventScroll:true});
    };
  }, [birthClockOpen]);

  const saveBirthClock = () => {
    if (!clockHoursValid || !clockMinutesValid) return;
    setBirthTime(birthTime24(birthClockHour, birthClockMinute, birthClockPeriod));
    setBirthError(null); setError("");
    setBirthClockOpen(false);
  };

  const [birthLocation, setBirthLocation] = useState<IndiaBirthPlace | null>(
    null,
  );
  const birthplace = birthLocation
    ? [birthLocation.name, birthLocation.district, birthLocation.state, "India"]
        .filter(Boolean)
        .join(", ")
    : "";
  const [intention, setIntention] = useState(initialClientProfile?.primaryIntention || "");
  const [consent, setConsent] = useState(false);
  const [nonMedical, setNonMedical] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [errorFocusRequest, setErrorFocusRequest] = useState(0);
  const [birthError, setBirthError] = useState<{field:BirthField;message:string}|null>(null);
  const [paymentBookingId, setPaymentBookingId] = useState("");
  const [issuedPublicReference, setIssuedPublicReference] = useState("");
  const [draftReference, setDraftReference] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [draftExpiry, setDraftExpiry] = useState("");
  const [draftCopyNotice, setDraftCopyNotice] = useState("");
  const [draftExpired, setDraftExpired] = useState(false);
  const [validationField, setValidationField] = useState<"name" | "phone" | "date" | null>(null);
  const draftRevision = useRef(0);
  const draftQueue = useRef<Promise<void>>(Promise.resolve());
  const draftBlocked = useRef(false);
  const draftRetryAttempts = useRef(0);
  const draftSavedFields = useRef("");
  const latestDraft = useRef("");
  const draftGeneration = useRef(0);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftSaveError, setDraftSaveError] = useState("");
  const [recoverableBookings, setRecoverableBookings] = useState<
    ResumableBooking[]
  >([]);
  const resumeBooking = (id: string, resolvedReference?: string) => {
    const publicRef = resolvedReference || recoverableBookings.find(b=>b.id===id)?.publicReference;
    if (publicRef) setIssuedPublicReference(publicRef);
    else {
      try { setIssuedPublicReference(localStorage.getItem("purva-public-reference:" + user?.uid + ":" + id) || ""); } catch {}
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return;
    setPaymentBookingId(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("booking", id);
      window.history.replaceState(window.history.state, "", url);
    } catch {}
    setStep(5);
    setError("");
    setUncertain(false);
    if (auth.currentUser) {
      try {
        localStorage.setItem(paymentRecoveryKey(auth.currentUser.uid), id);
        if (publicRef) localStorage.setItem("purva-public-reference:"+auth.currentUser.uid+":"+id,publicRef);
      } catch {}
    }
  };
  useEffect(() => {
    if (!user?.uid) {
      setPaymentBookingId("");
      setRecoverableBookings([]);
      return;
    }
    if (authBusy) return;
    let active = true;
    try {
      const id =
        bookingReferenceQuery(window.location.search) ||
        localStorage.getItem(paymentRecoveryKey(user.uid));
      if (id) resumeBooking(id);
    } catch {}
    void paymentRequest<ResumableBooking[]>("payment-requests")
      .then((records) => {
        if (active) setRecoverableBookings(records);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid,authBusy]);
  useEffect(()=>{
    const reference=recoverableBookings.find(b=>b.id===paymentBookingId)?.publicReference;
    if (reference) setIssuedPublicReference(reference);
  },[recoverableBookings,paymentBookingId]);
  // Restore before autosaving; expiry is fixed at first server registration.
  useEffect(() => {
    setDraftReady(false);
    setDraftReference(""); setDraftExpiry("");
    setDraftCopyNotice("");
    setDraftExpired(false); setDraftSaveError(""); setDraftSaving(false);
    draftGeneration.current++;
    draftRevision.current=0; draftBlocked.current=false; draftSavedFields.current="";
    draftRetryAttempts.current=0;
    draftQueue.current=Promise.resolve();
    if (!user?.uid || paymentBookingId || authBusy) return;
    let active=true;
    setDraftReady(false);
    void loadBookingDraft().then(saved=>{
      if (!active) return;
      if (saved) {
        const f=saved.fields;
        setDraftReference(saved.publicReference); setDraftExpiry(saved.expiresAt);
        draftRevision.current=saved.revision;
        draftSavedFields.current=JSON.stringify(saved.fields);
        setConsultationMode(f.consultationMode === "in_person" || f.consultationMode === "online_text" ? f.consultationMode : "");
        setCommunicationChannel(f.communicationChannel === "whatsapp" || f.communicationChannel === "telegram" || f.communicationChannel === "email" ? f.communicationChannel : "");
        setServiceId(f.serviceId || ""); setName(f.name || ""); setPhone(f.phone || "");
        setDate(f.date || ""); setTime(f.time || "");
        // Birth details and personal intention are persisted only after the
        // visitor explicitly accepts the consultation-specific data consent.
        setBirthDate(f.consent ? (f.birthDate || "") : "");
        setBirthTime(f.consent ? (f.birthTime || "") : "");
        setBirthLocation(f.consent ? (f.birthLocation as IndiaBirthPlace | null) : null);
        setIntention(f.consent ? (f.intention || "") : ""); setWhatsappConsent(!!f.whatsappConsent);
        setConsent(!!f.consent); setNonMedical(!!f.nonMedical);
        setStep(Math.max(1,Math.min(4,Number(f.step)||1)));
      } else {
        setDraftReference(newBookingReference()); setDraftExpiry("");
      }
      setDraftReady(true);
    }).catch(()=>{if(active){
      // Draft recovery is best-effort. A failed GET must never disable the booking
      // form: start with a fresh reference and let the normal autosave attempt a
      // server registration. Submission remains server-gated until that succeeds.
      setDraftReference(newBookingReference());
      setDraftExpiry("");
      setDraftSaveError("We couldn't restore your previous draft. You can continue; we'll try to save a fresh draft automatically.");
      setDraftReady(true);
    }});
    return ()=>{active=false;};
  },[user?.uid,paymentBookingId,authBusy]);

  useEffect(() => {
    if (!draftExpiry || paymentBookingId) return;
    const remaining = Date.parse(draftExpiry) - Date.now();
    const expire = () => {
      // The shown deadline gates the form; the server independently rejects any save
      // or conversion after it, so this clock only decides when to show the panel.
      draftBlocked.current = true;
      setDraftExpired(true);
      setDraftSaving(false);
    };
    if (remaining <= 0) { expire(); return; }
    const timer = window.setTimeout(expire, remaining);
    return () => window.clearTimeout(timer);
  }, [draftExpiry, paymentBookingId]);

  const draftFields:BookingDraftFields={consultationMode,communicationChannel,serviceId,name,phone,date,time,
    // Do not write birth data or free-text intention to the server before the
    // visitor has explicitly consented to storing consultation details.
    birthDate:consent ? birthDate : "", birthTime:consent ? birthTime : "", birthplace:consent ? birthplace : "",
    birthLocation:consent && birthLocation ? {name:birthLocation.name,district:birthLocation.district,state:birthLocation.state,postalCode:birthLocation.postalCode,accuracy:birthLocation.accuracy,latitude:birthLocation.latitude,longitude:birthLocation.longitude} : null,
    intention:consent ? intention : "",whatsappConsent,consent,nonMedical,step:Math.min(step,4)};
  const serializedDraft=JSON.stringify(draftFields);
  latestDraft.current=serializedDraft;
  const persistDraft = (serialized:string, reference:string, uid:string) => {
    const generation=draftGeneration.current;
    const save=draftQueue.current.then(async()=>{
      if (generation!==draftGeneration.current || auth.currentUser?.uid!==uid) throw new Error("Account changed. Reload before continuing.");
      if (draftBlocked.current) throw new Error("Draft save needs recovery. Reload before continuing.");
      if (serialized!==latestDraft.current) return; // Discard a timer/visibility callback from an older render.
      if (draftSavedFields.current===serialized) {setDraftSaving(serialized!==latestDraft.current); return;}
      try {
        const saved=await saveBookingDraft(reference,JSON.parse(serialized),draftRevision.current,uid);
        if (generation!==draftGeneration.current) return;
        draftRevision.current=saved.revision;
        draftSavedFields.current=serialized;
        draftRetryAttempts.current=0;
        setDraftExpiry(saved.expiresAt); setDraftSaveError(""); setDraftSaving(serialized!==latestDraft.current);
      } catch(e) {
        if (generation===draftGeneration.current) {
          // An expired draft is final and needs a fresh one; a revision clash or
          // signed-out session needs a reload. A transient network/5xx failure must not
          // strand the form: retry briefly instead.
          const expired=e instanceof DraftSaveError && e.status===410;
          const terminal=e instanceof DraftSaveError && [400,401,409].includes(e.status);
          if (expired) {
            draftBlocked.current=true; setDraftSaving(false);
            setDraftExpired(true); setDraftSaveError("");
          } else if (terminal || (e instanceof Error && e.message.startsWith("Account changed"))) {
            draftBlocked.current=true; setDraftSaving(false);
            setDraftSaveError((e instanceof Error ? e.message : "Save failed.") + " Reload to recover the saved draft before continuing.");
          } else if (!draftBlocked.current && draftRetryAttempts.current < 4 && serialized===latestDraft.current) {
            draftRetryAttempts.current+=1;
            setDraftSaving(true);
            window.setTimeout(()=>{void persistDraft(serialized,reference,uid).catch(()=>{});},2000);
          } else if (!draftBlocked.current) {
            draftBlocked.current=true; setDraftSaving(false);
            setDraftSaveError("Draft saving is unavailable. Check your connection, then reload to recover the saved draft before continuing.");
          } else {
            setDraftSaving(false);
          }
        }
        throw e;
      }
    });
    draftQueue.current=save.catch(()=>{});
    return save;
  };
  // Expiry is final, but the form must not dead-end: register a fresh 24-hour
  // draft while preserving the answers already entered.
  const restartDraft = async (): Promise<string | null> => {
    const uid=user?.uid;
    if (!uid || busy || uncertain) return null;
    const generation=++draftGeneration.current;
    const fields=JSON.parse(serializedDraft) as BookingDraftFields;
    const fresh=newBookingReference();
    let activeReference=fresh;
    draftQueue.current=Promise.resolve();
    draftBlocked.current=true;
    draftRevision.current=0; draftSavedFields.current=""; draftRetryAttempts.current=0;
    setDraftExpired(false); setDraftSaveError(""); setDraftCopyNotice(""); setDraftSaving(true);
    setDraftReference(fresh); setDraftExpiry("");
    try {
      let saved;
      try {
        saved=await saveBookingDraft(fresh,fields,0,uid);
      } catch(e) {
        // A draft the server still holds as valid (browser clock skew) is resumed.
        if (!(e instanceof DraftSaveError && e.status===409)) throw e;
        const current=await loadBookingDraft();
        if (!current) throw e;
        activeReference=current.publicReference;
        setDraftReference(activeReference);
        draftRevision.current=current.revision;
        draftSavedFields.current=JSON.stringify(current.fields);
        setDraftExpiry(current.expiresAt);
        saved=await saveBookingDraft(activeReference,fields,current.revision,uid);
      }
      if (generation!==draftGeneration.current) return null;
      draftRevision.current=saved.revision;
      draftSavedFields.current=serializedDraft;
      draftBlocked.current=false;
      setDraftExpiry(saved.expiresAt);
      setDraftCopyNotice("Fresh draft registered. It is valid for 24 hours.");
      return activeReference;
    } catch(e) {
      if (generation!==draftGeneration.current) return null;
      draftBlocked.current=true;
      setDraftSaveError((e instanceof Error ? e.message : "Could not register a fresh draft.")+" Try again when your connection is stable.");
      return null;
    } finally {
      if (generation===draftGeneration.current) setDraftSaving(false);
    }
  };
  useEffect(()=>{
    if (!user?.uid || !draftReady || !draftReference || paymentBookingId || busy || uncertain) return;
    if (draftBlocked.current || draftExpired) { setDraftSaving(false); return; }
    setDraftSaving(draftSavedFields.current!==serializedDraft);
    const save=()=>{void persistDraft(serializedDraft,draftReference,user.uid).catch(()=>{});};
    const timer=window.setTimeout(save,1000);
    const hide=()=>{if(document.visibilityState==="hidden") save();};
    const unload=(event:BeforeUnloadEvent)=>{
      if(draftSavedFields.current!==serializedDraft) {event.preventDefault(); event.returnValue="";}
    };
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("beforeunload",unload);
    return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",hide);window.removeEventListener("beforeunload",unload);};
  },[user?.uid,draftReady,draftReference,paymentBookingId,serializedDraft,busy,uncertain,draftExpired]);

  const submission = useRef<{
    payload: string;
    key: string;
    uid: string;
  } | null>(null);
  const submitting = useRef(false);
  const paymentOwnerUid = useRef(auth.currentUser?.uid || "");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(
    () =>
      onAuthStateChanged(auth, (current) => {
        if (paymentOwnerUid.current !== (current?.uid || "")) {
          setPaymentBookingId(""); setIssuedPublicReference("");
          setRecoverableBookings([]); setBirthClockOpen(false);
          setDraftReady(false); draftGeneration.current++;
          submission.current=null;
          setUncertain(false);
          // Clear private fields on sign-out/account switch; keep anonymous inputs on first sign-in.
          if (paymentOwnerUid.current) {
            setName(""); setPhone(""); setDate(""); setTime(""); setAccountEmail("");
            setBirthDate(""); setBirthTime(""); setBirthLocation(null); setIntention("");
            setConsultationMode(""); setCommunicationChannel("");
            setConsent(false); setNonMedical(false); setWhatsappConsent(false); setStep(1);
          }
        }
        paymentOwnerUid.current = current?.uid || "";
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
  useLayoutEffect(() => {
    // Steps replace content in place; the previous step's scroll offset is invalid.
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({block:"start", behavior:"instant"});
  }, [step, paymentBookingId, authMode, !!user?.email]);
  const fields = {
    consultationMode,
    communicationChannel,
    service,
    signedIn: !!user?.email,
    name,
    phone,
    date,
    time,
    birthDate,
    birthTime,
    birthCity: birthplace,
    birthLocationSelected: !!birthLocation,
    latitude: birthLocation?.latitude,
    longitude: birthLocation?.longitude,
    intention,
    consent,
    nonMedical,
    whatsappConsent,
  };
  const showError = (message: string) => {
    setError(message);
    setValidationField(message === wizardStepError(2, fields) ? "date" :
      message === wizardStepError(3, fields) && user?.email ?
        (!name.trim() || name.length > 120 ? "name" : "phone") : null);
    const issue = birthIssue({date:birthDate,time:birthTime,city:birthplace,selected:!!birthLocation,latitude:birthLocation?.latitude,longitude:birthLocation?.longitude});
    const field = issue?.message === message ? issue.field : null;
    setBirthError(field ? issue : null);
    setErrorFocusRequest(previous => previous + 1);
  };
  useLayoutEffect(() => {
    if (!error) return;
    const field = birthError?.field;
    const target = field ? document.getElementById(field === "birthCity" ? "india-birth-location" : field) : validationField ? document.getElementById("booking-" + validationField) : errorRef.current;
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:"center",behavior:"instant"});
  }, [errorFocusRequest, error, birthError, validationField, step]);
  const advance = () => {
    if (step === 3 && !user?.email) {
      showError("Create an account or sign in to continue.");
      return;
    }
    if (busy || uncertain) return;
    const message = wizardStepError(step, fields);
    if (message) {
      showError(message);
      return;
    }
    setError("");
    setStep((previous) => Math.min(previous + 1, BOOKING_STEPS.length));
  };
  const submit = async () => {
    if (submitting.current || paymentBookingId) return;
    let activeDraftReference=draftReference;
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
    if (!uncertain && (!draftReady || !draftReference)) {
      showError("Your booking is still preparing. Please wait a moment and try again."); return;
    }
    if (!uncertain && (draftBlocked.current || draftExpired)) {
      // Register a fresh server draft while preserving the current answers.
      // Submission remains blocked unless the server confirms that registration.
      activeDraftReference=await restartDraft() || "";
      if (!activeDraftReference || draftBlocked.current || draftExpired) {
        showError(draftSaveError || "We couldn't save your draft yet. Check your connection and retry.");
        return;
      }
    }
    const submittingUid=auth.currentUser.uid;
    submitting.current = true;
    setBusy(true);
    try {
      if (!uncertain) await persistDraft(serializedDraft,activeDraftReference,submittingUid);
      if (auth.currentUser?.uid!==submittingUid) throw new Error("Account changed.");
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
    } catch (failure) {
      submitting.current = false;
      setBusy(false);
      showError(draftBlocked.current
        ? (failure instanceof Error ? failure.message : "Draft saving failed. Reload to recover before continuing.")
        : failure instanceof DraftSaveError
          ? failure.message + " Check your connection and try submitting again."
          : "Could not refresh your account. Try again before submitting.");
      return;
    }
    if (auth.currentUser?.uid!==submittingUid || !auth.currentUser?.emailVerified) {
      submitting.current = false;
      setBusy(false);
      showError("Verify your email before submitting your request.");
      return;
    }
    const payload = {
      workflow: "unpaid_request",
      priceAcknowledgement: servicePriceAcknowledgement(service!),
      consultationMode,
      communicationChannel: consultationMode === "online_text" ? communicationChannel : "",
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
        ...(birthLocation
          ? {
              latitude: birthLocation.latitude,
              longitude: birthLocation.longitude,
            }
          : {}),
      },
    };
    if (!submission.current) {
      const publicReference = activeDraftReference;
      submission.current = {
        payload: JSON.stringify({ ...payload, publicReference, draftRevision:draftRevision.current }),
        key: (() => {
          try {
            return (
              localStorage.getItem(
                "purva-booking-key:" + auth.currentUser!.uid,
              ) || crypto.randomUUID()
            );
          } catch {
            return crypto.randomUUID();
          }
        })(),
        uid: auth.currentUser.uid,
      };
    }
    const attempt=submission.current;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(
          submittingUid + ":" + attempt.key,
        ),
      );
      const anticipatedId =
        "request-" +
        Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
      try {
        localStorage.setItem(
          paymentRecoveryKey(submittingUid),
          anticipatedId,
        );
        localStorage.setItem(
          "purva-booking-key:" + submittingUid,
          attempt.key,
        );
      } catch {}
      if (auth.currentUser?.uid!==submittingUid) return;
      const result = await submitConsultationRequest({
        ...JSON.parse(attempt.payload),
        idempotencyKey: attempt.key,
      });
      if (auth.currentUser?.uid!==submittingUid) return;
      if (result.publicReference) {
        try { localStorage.setItem("purva-public-reference:"+submittingUid+":"+result.id,result.publicReference); } catch {}
      }
      setDraftReady(false);
      resumeBooking(result.id);
      setIssuedPublicReference(result.publicReference || "");
      try {
        localStorage.removeItem("purva-booking-key:" + submittingUid);
      } catch {}
      setUncertain(false);
      onBookingCompleted(result);
    } catch (error) {
      if (auth.currentUser?.uid!==submittingUid) return;
      const canCorrect =
        error instanceof RequestSubmissionError && error.canCorrect;
      if (canCorrect) {
        if(error instanceof RequestSubmissionError && error.catalogChanged)setStep(4);
        submission.current = null;
        try {
          localStorage.removeItem(paymentRecoveryKey(submittingUid));
          localStorage.removeItem("purva-booking-key:" + submittingUid);
        } catch {}
      }
      if (error instanceof RequestSubmissionError && error.status===410) {
        // The server refuses expired drafts; switch the form to a restartable state.
        draftBlocked.current=true;
        setDraftExpired(true); setDraftSaveError("");
        submission.current = null;
        showError("This draft expired before submission. Start a fresh booking to keep what you have typed, then submit again.");
        setUncertain(false);
        return;
      }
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
        await IdentityAccessService.registerClient({
          name,
          email: accountEmail,
          password: accountPassword,
          consentAccepted: accountConsent,
        });
      else
        await IdentityAccessService.signInWithCredentials(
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
  const todayInIndia = calendarToday();
  useEffect(() => {
    if (preferredTimeIsPast(date, time)) setTime("");
  }, [date, time]);
  const title = [
    "Choose Your Consultation",
    "Choose Your Date & Time Preference",
    user?.email
      ? "Your Contact Details"
      : authMode === "register"
        ? "Create Your Account"
        : "Welcome Back",
    "Consultation Details & Consent",
    "Payment",
    "Receipt / Confirmation",
  ][step - 1];
  return (
    <div className="booking-page">
      <header className="booking-heading">
        <button
          type="button"
          onClick={() => {
            if (!user && !paymentBookingId && (consultationMode || serviceId || date || time)) {
              if (window.confirm("Your selections have not been saved. Leave this booking page anyway?")) onCancel();
              return;
            }
            if (user && draftReady && draftReference && !paymentBookingId && draftSavedFields.current !== serializedDraft) {
              setBusy(true);
              void persistDraft(serializedDraft,draftReference,user.uid)
                .then(onCancel)
                .catch(() => {
                  const leave = window.confirm("Your latest booking changes could not be saved. Leave this page anyway? Unsaved changes will be lost.");
                  if (leave) onCancel();
                  else showError("Your changes are still here. Check your connection and try saving again.");
                })
                .finally(() => setBusy(false));
            } else onCancel();
          }}
          disabled={busy}
          className="booking-home"
        >
          <ArrowLeft className="h-4 w-4" /> {cancelLabel}
        </button>
        <h1>Your Consultation</h1>
        <p>Submitting a request does not confirm an appointment. Your booking is confirmed only after the payment provider confirms your payment.</p>
        {
          <nav aria-label="Request progress" className="booking-progress">
            <p className="sr-only" role="status">
              Step {step} of 6: {BOOKING_STEPS[step - 1]}
            </p>
            {BOOKING_STEPS.map((label, index) => (
              <button
                type="button"
                key={String(label)}
                aria-current={step === index + 1 ? "step" : undefined}
                aria-label={`Step ${index + 1}: ${label}`}
                disabled={
                  busy || uncertain || (!!user && !draftReady && !paymentBookingId) || !!paymentBookingId || index + 1 >= step
                }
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
                    [
                      "Service",
                      "Date & Time",
                      "Account",
                      "Details",
                      "Payment",
                      "Receipt",
                    ][index]
                  }
                </span>
              </button>
            ))}
          </nav>
        }
      </header>
      {user?.email && recoverableBookings.length > 0 && !paymentBookingId && (
        <details className="booking-payment-recovery">
          <summary>Resume a saved booking or payment</summary>
          <ul>
            {recoverableBookings.map((booking) => (
              <li key={booking.id}>
                <button type="button" onClick={() => resumeBooking(booking.id)}>
                  {booking.serviceName} — {booking.publicReference || "Saved booking"} — {booking.paymentStatus}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {paymentBookingId && step === 6 && (
        <button
          type="button"
          className="payment-start-new"
          onClick={() => {
            try {
              if (user) localStorage.removeItem(paymentRecoveryKey(user.uid));
            } catch {}
            setPaymentBookingId("");
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete("booking");
              window.history.replaceState(window.history.state, "", url);
            } catch {}
            submission.current = null;
            setServiceId("");
            setDate("");
            setTime("");
            setBirthDate("");
            setBirthTime("");
            setBirthLocation(null);
            setIntention("");
            setConsent(false);
            setNonMedical(false);
            setWhatsappConsent(false);
            setStep(1);
            setError("");
          }}
        >
          Start a new consultation
        </button>
      )}
      {birthClockOpen && createPortal(
        <dialog ref={clockDialog} aria-label="Select birth time" className="birth-clock-modal"
          onCancel={(event) => { event.preventDefault(); setBirthClockOpen(false); }}
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), [tabindex='0']")].filter(e=>e.getClientRects().length);
            const first=controls[0], last=controls.at(-1);
            if (event.shiftKey && document.activeElement === first) {event.preventDefault();last?.focus();}
            else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();first?.focus();}
          }}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) setBirthClockOpen(false);
          }}>
          <div className="p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <Clock className="h-6 w-6 text-[#B98A55]" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-semibold text-[#30302C]">
                  Select birth time
                </h3>
                <p className="text-sm text-[#73736C]">
                  {String(birthClockHour).padStart(2, "0")}:
                  {String(birthClockMinute).padStart(2, "0")} {birthClockPeriod}
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <WheelColumn
                label="Hours"
                options={Array.from({ length: 12 }, (_, i) => i + 1)}
                value={birthClockHour}
                onChange={setBirthClockHour}
                onValidityChange={setClockHoursValid}
              />
              <WheelColumn
                label="Minutes"
                options={Array.from({ length: 60 }, (_, i) => i)}
                value={birthClockMinute}
                onChange={setBirthClockMinute}
                onValidityChange={setClockMinutesValid}
              />
              <div className="min-w-0 text-center">
                <div className="mb-3 text-xs font-medium text-[#73736C]">
                  AM / PM
                </div>
                <div className="flex h-[168px] flex-col justify-center gap-2">
                  {(["AM", "PM"] as const).map((period) => (
                    <button
                      key={period}
                      type="button"
                      aria-pressed={birthClockPeriod === period}
                      onClick={() => setBirthClockPeriod(period)}
                      className={`rounded-lg border px-3 py-3 text-lg ${birthClockPeriod === period ? "border-[#D9A87B] bg-[#FFF9F1] font-semibold text-[#30302C]" : "border-[#E6E0D6] text-[#73736C]"}`}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setBirthClockOpen(false)}
                className="rounded-lg px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveBirthClock}
                disabled={!clockHoursValid || !clockMinutesValid}
                className="rounded-lg bg-[#D9A87B] px-5 py-2 text-sm font-semibold text-[#292620]"
              >
                Set time
              </button>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
      <div className="booking-columns">
        <section className="booking-stage" aria-busy={!!user && !draftReady && !paymentBookingId}>
          {user && !draftReady && !paymentBookingId && <p role="status">{draftSaveError || "Restoring your saved booking draft…"}</p>}
          <fieldset disabled={busy || (!!user && !draftReady && !paymentBookingId)} className="min-w-0 border-0 p-0 m-0 w-full">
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
          {!paymentBookingId && (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (step === 3 && !user?.email) void authenticate();
                else if (step < 4) advance();
                else void submit();
              }}
            >
              <fieldset
                disabled={busy || uncertain}
                className="min-w-0 space-y-5"
              >
                {step === 1 && (
                  <>
                    <div className="booking-practitioner">
                      <span className="booking-monogram" aria-hidden="true">
                        AM
                      </span>
                      <div>
                        <p>
                          Your Practitioner: <strong>Anurag Mishra</strong>
                        </p>
                      </div>
                    </div>
                    <fieldset className="rounded-xl border border-[#E6E5E1] p-4">
                      <legend className="px-2 text-sm font-semibold text-[#30302C]">How would you like to consult?</legend>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className={`flex min-h-20 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${consultationMode === "in_person" ? "border-[#C9A47C] bg-[#FFF9F1]" : "border-[#E6E5E1]"}`}>
                          <input type="radio" name="consultationMode" value="in_person" checked={consultationMode === "in_person"} onChange={() => { setConsultationMode("in_person"); setCommunicationChannel(""); }} className="mt-1 h-4 w-4 accent-[#A77B4B]" />
                          <span><strong className="block">In-person consultation</strong><span className="mt-1 block text-xs text-[#73736C]">Meet in person at the arranged consultation location</span></span>
                        </label>
                        <label className={`flex min-h-20 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${consultationMode === "online_text" ? "border-[#C9A47C] bg-[#FFF9F1]" : "border-[#E6E5E1]"}`}>
                          <input type="radio" name="consultationMode" value="online_text" checked={consultationMode === "online_text"} onChange={() => setConsultationMode("online_text")} className="mt-1 h-4 w-4 accent-[#A77B4B]" />
                          <span><strong className="block">Online consultation — Text</strong><span className="mt-1 block text-xs text-[#73736C]">Continue through your preferred messaging channel</span></span>
                        </label>
                        <label className="flex min-h-20 cursor-not-allowed items-start gap-3 rounded-lg border border-dashed border-[#D8D5CF] bg-[#F7F6F3] p-3 text-sm opacity-70 sm:col-span-2">
                          <input type="radio" name="consultationMode" value="online_video" disabled className="mt-1 h-4 w-4" />
                          <span><strong className="block">Online consultation — Video call</strong><span className="mt-1 block text-xs text-[#73736C]">Currently unavailable · cannot be selected</span></span>
                        </label>
                      </div>
                      {consultationMode === "online_text" && (
                        <fieldset className="mt-4 border-t border-[#E6E5E1] pt-4">
                          <legend className="text-sm font-semibold text-[#30302C]">Preferred communication channel</legend>
                          <div className="mt-2 flex flex-wrap gap-4">
                            {(["whatsapp", "telegram", "email"] as const).map(channel => (
                              <label key={channel} className="flex min-h-11 items-center gap-2 text-sm capitalize">
                                <input type="radio" name="communicationChannel" value={channel} checked={communicationChannel === channel} onChange={() => setCommunicationChannel(channel)} className="h-4 w-4 accent-[#A77B4B]" />
                                {channel}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}
                    </fieldset>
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
                          aria-pressed={serviceId === item.id}
                          aria-disabled={!requestableService(item)}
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
                            <ServicePrice service={item} />
                          </span>
                          <span className="booking-service-status">
                            {requestableService(item)
                              ? "• Available for requests"
                              : "Coming soon · unavailable"}
                          </span>
                        </button>
                      ))}
                    </div>
                    {service && !requestableService(service) && (
                      <div role="status" className="mt-4 rounded-xl border border-[#E8E2D8] bg-[#FAF8F5] p-4 text-sm text-[#526071]">
                        <strong className="block text-[#7A5B20]">Coming Soon — Currently Unavailable</strong>
                        <span className="mt-1 block">You can explore this service, but new booking requests and payments are not open yet. Choose Astrology or Cartomancy to continue with a booking.</span>
                      </div>
                    )}
                  </>
                )}
                {step === 2 && (
                  <>
                    <div className="mb-5 flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-medium">Date &amp; Time Preference</h3>
                      <button type="button" aria-label="About appointment preferences" aria-expanded={preferenceInfoOpen} aria-controls="booking-preference-info" onClick={() => setPreferenceInfoOpen((open) => !open)} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#D8D5CF] text-[#8A765D] hover:bg-[#FAF3E3]">
                        <Info className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {preferenceInfoOpen && (
                      <div id="booking-preference-info" role="note" className="mb-5 max-w-xl rounded-lg border border-[#E6E5E1] bg-white p-4 text-sm leading-relaxed text-[#55534E] shadow-sm">
                        <strong className="mb-1 block text-[#30302C]">Your preferred appointment time</strong>
                        The date and time you select are preferences, not a confirmed appointment. Your practitioner will review your request and allocate the final appointment time based on availability. You will be notified once your appointment is confirmed.
                      </div>
                    )}
                    <label className="block text-sm">
                      Preferred date (IST)
                      <input type="date" id="booking-date" aria-invalid={validationField === "date" && !!error} aria-describedby={validationField === "date" && error ? "booking-date-error" : undefined} min={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())} onClick={(event) => { try { event.currentTarget.showPicker?.(); } catch { /* Native keyboard entry remains available. */ } }} value={date} onChange={(event) => { const nextDate = event.target.value; setDate(nextDate); if (preferredTimeIsPast(nextDate, time)) setTime(""); }} className={inputClass} />
                    </label>
                    {validationField === "date" && error && <p id="booking-date-error" className="booking-field-error">{error}</p>}
                    <label className="mt-5 block text-sm">
                      Preferred time (IST · UTC +05:30)
                      <input type="time" id="booking-time" value={time} onChange={(event) => setTime(event.target.value)} className={inputClass} />
                    </label>
                    <p className="mt-3 text-xs text-[#73736C]">Choose the date and time that work best for you. These are preferences only; your practitioner will allocate and confirm the final appointment time.</p>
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
                                await requestPasswordReset(accountEmail.trim());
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
                          <span>I accept the required privacy and account consent for account creation or Google sign-in.</span>
                        </label>
                        <p className="ml-8 -mt-1 text-xs text-[#64748B]">
                          Read the <a href={appHref('/privacy-policy')} target="_blank" rel="noopener noreferrer" className="underline">Privacy Policy</a>{' '}and{' '}
                          <a href={appHref('/terms-and-conditions')} target="_blank" rel="noopener noreferrer" className="underline">Terms and Conditions</a>.
                        </p>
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
                              await IdentityAccessService.signInWithGoogle(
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
                            id="booking-name"
                            aria-invalid={validationField === "name" && !!error}
                            aria-describedby={validationField === "name" && error ? "booking-name-error" : undefined}
                            maxLength={120}
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            className={inputClass}
                          />
                        </label>
                        {validationField === "name" && error && <p id="booking-name-error" className="booking-field-error">{error}</p>}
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
                            id="booking-phone"
                            aria-invalid={validationField === "phone" && !!error}
                            aria-describedby={validationField === "phone" && error ? "booking-phone-error" : undefined}
                            maxLength={40}
                            placeholder="+91…"
                            value={phone}
                            onChange={(event) => setPhone(event.target.value)}
                            className={inputClass}
                          />
                        </label>
                      </div>
                    )}
                    {validationField === "phone" && error && <p id="booking-phone-error" className="booking-field-error">{error}</p>}
                  </>
                )}
                {step === 4 && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        Date of birth
                        <input
                          type="date"
                          max={calendarToday()}
                          id="birthDate"
                          aria-invalid={birthError?.field === "birthDate"}
                          aria-describedby={birthError?.field === "birthDate" ? "birthDate-error" : undefined}
                          onClick={(event) => {
                            try {
                              event.currentTarget.showPicker?.();
                            } catch {
                              /* Keyboard entry remains available. */
                            }
                          }}
                          value={birthDate}
                          onChange={(event) => {
                            const next = event.target.value;
                            setBirthDate(next);
                            if (next && next > calendarToday()) {
                              setBirthError({ field: "birthDate", message: "Date of birth cannot be in the future." });
                              setError("Date of birth cannot be in the future.");
                              return;
                            }
                            setBirthError(null);
                            setError("");
                          }}
                          className={inputClass}
                        />
                        {birthError?.field === "birthDate" && <p id="birthDate-error" className="booking-field-error">{birthError.message}</p>}
                      </label>
                      <div className="block text-sm">
                        <span>Birth time (12-hour clock, AM/PM)</span>
                        <button
                          type="button"
                          id="birthTime"
                          aria-invalid={birthError?.field === "birthTime"}
                          aria-describedby={birthError?.field === "birthTime" ? "birthTime-error" : undefined}
                          onClick={openBirthClock}
                          aria-haspopup="dialog"
                          aria-expanded={birthClockOpen}
                          className={`${inputClass} flex items-center justify-between text-left`}
                        >
                          <span>{formatBirthTime(birthTime)}</span>
                          <Clock
                            aria-hidden="true"
                            className="h-5 w-5 text-[#73736C]"
                          />
                        </button>
                      </div>
                    </div>
                    {birthError?.field === "birthTime" && <p id="birthTime-error" className="booking-field-error">{birthError.message}</p>}
                    <IndiaBirthLocation
                      value={birthLocation}
                      initialQuery={initialClientProfile?.birthCity || ""}
                      error={birthError?.field === "birthCity" ? birthError.message : undefined}
                      onChange={(place) => {setBirthLocation(place); setBirthError(null); setError("");}}
                    />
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
                {step === 4 && (
                  <>
                    <p className="rounded-lg border border-[#E6E5E1] bg-[#FAF9F6] p-4 text-sm text-[#514B40]">
                      {settings.requiredDisclaimer}{' '}
                      <a href={appHref('/medical-disclaimer')} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Read the full Medical Disclaimer</a>.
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
                {step === 4 && (
                  <>
                    <dl className="space-y-3 rounded-lg border border-[#E8E2D8] bg-[#FAF8F5] p-4 text-sm">
                      {[
                        ["Service", service?.name || "Unavailable"],
                        [
                          "Service price",
                          service
                            ? <ServicePrice service={service} />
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
                        ["Birth Location", birthplace],
                        ["Consultation intention", intention || "Not supplied"],
                      ].map(([label, value]) => (
                        <div
                          key={String(label)}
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
                          key={String(label)}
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
                              await requestEmailVerification(user);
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
                      <span className="block mb-2">Saving confirms the current service price shown above. If pricing changes, review it and save again.</span>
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
                        (step === 4 &&
                          (!user?.emailVerified || !consent || !nonMedical || !draftReady || !draftReference))
                      }
                    >
                      {step === 4 ? (
                        <>
                          <Lock className="h-4 w-4" />
                          {service?.price === 0 ? "Save Free Booking" : "Save Booking & Continue to Payment"}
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
          {paymentBookingId && (
            <BookingPaymentFlow
              key={paymentBookingId}
              bookingId={paymentBookingId}
              issuedPublicReference={issuedPublicReference}
              stage={step}
              onStageChange={setStep}
              onBookingResolved={resumeBooking}
              onMissingBooking={() => {
                try {
                  if (user)
                    localStorage.removeItem(paymentRecoveryKey(user.uid));
                } catch {}
                setPaymentBookingId("");
                try {const url=new URL(window.location.href);url.searchParams.delete("booking");window.history.replaceState(window.history.state,"",url);}catch{}
                setStep(1);
              }}
            />
          )}
          </fieldset>
        {!paymentBookingId && user?.uid && (
          <div className="booking-draft-notice" role="status">
            <strong>Private booking draft · 24 hours</strong>
            <p>Once the server confirms saving, your unfinished booking is kept for up to 24 hours from registration. Editing does not extend expiry. Return signed in to resume. A draft never reserves a consultation slot or blocks other clients, and expiry is enforced by the server, not your device clock.</p>
            <p>Choosing Save Booking &amp; Continue to Payment converts this draft into a booking with the same reference. Payment is confirmed only when the payment provider confirms it; no transaction reference or screenshot is accepted.</p>
            {draftReference && draftExpiry && <>
              <p>Draft reference: <strong>{draftReference}</strong></p>
              <button type="button" className="underline min-h-11" onClick={async () => {
                try { await navigator.clipboard.writeText(draftReference); setDraftCopyNotice("Draft reference copied."); }
                catch { setDraftCopyNotice("Could not copy. Select and copy the draft reference above."); }
              }}>Copy draft reference</button>
              {draftCopyNotice && <p>{draftCopyNotice}</p>}
            </>}
            {draftExpiry && <p>Expires: {new Date(draftExpiry).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"})} IST</p>}
            {!draftExpiry && !draftSaveError && <p>Waiting for secure server registration. You can continue editing while we retry.</p>}
            {draftExpired && <p role="alert">This draft has expired. Nothing was reserved and no slot is held. Start a fresh booking to keep what you have typed and open a new 24-hour window.</p>}
            {!draftExpired && draftExpiry && !draftSaving && !draftSaveError && <p>All changes saved.</p>}
            {draftSaving && !draftExpired && <p>Saving latest changes… Keep this page open until saving finishes.</p>}
            {draftSaveError && <p role="alert">Save warning: {draftSaveError}</p>}
            {(draftSaveError || draftExpired) && <button type="button" className="underline min-h-11" onClick={()=>{void restartDraft();}} disabled={draftSaving || uncertain}>{draftExpired ? "Start a fresh booking (keeps your details, 24 hours)" : "Start a fresh booking with a new draft"}</button>}
            {draftSaveError && <button type="button" className="underline min-h-11" onClick={() => window.location.reload()}>Reload saved progress (unsaved changes will be lost)</button>}
          </div>
        )}
        </section>
        {!paymentBookingId && (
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
                      ["Consultation mode", consultationMode === "in_person" ? "In-person" : consultationMode === "online_text" ? "Online · Text" : ""],
                      ["Preferred channel", consultationMode === "online_text" ? communicationChannel : ""],
                      ["Price", service ? <ServicePrice service={service} /> : ""],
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
                      ["Birth Location", birthplace],
                      ["Intention", intention],
                      [
                        "Consultation consent",
                        step >= 4
                          ? consent && nonMedical
                            ? "Accepted"
                            : "Required"
                          : "",
                      ],
                      [
                        "WhatsApp consent",
                        step >= 4
                          ? whatsappConsent
                            ? "Accepted"
                            : "Not requested"
                          : "",
                      ],
                    ]
                      .filter(([, value]) => value)
                      .map(([label, value]) => (
                        <div
                          key={String(label)}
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
                    Your selected date and time are preferences only. Your
                    practitioner will allocate the final appointment time
                    based on availability and notify you once it is confirmed.
                    No appointment is confirmed at this stage.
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
