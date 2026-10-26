import React, { useEffect, useState } from 'react';
import { ServicePlan, UserProfile, BookingSession, WebsiteSettings } from '../../types/practice';

interface BookingWizardProps {
  services: ServicePlan[];
  practitioners: UserProfile[];
  settings: WebsiteSettings;
  preselectedService?: ServicePlan | null;
  onBookingCompleted: (booking: BookingSession) => void;
  onCancel: () => void;
  reducedMotion?: boolean;
}
type Place = { id: number; name: string; country: string; admin1?: string; latitude: number; longitude: number; timezone?: string };
const stages = ['Service', 'Schedule', 'Details', 'Consent', 'Review'];
const freeCartomancy = (s: ServicePlan) => s.code === 'C' || s.code === 'M+C';
const priceOf = (s: ServicePlan) => freeCartomancy(s) ? 0 : s.price;

export const BookingWizard: React.FC<BookingWizardProps> = ({ services, settings, preselectedService, onCancel, reducedMotion = false }) => {
  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState(preselectedService?.id || services.find(s => s.isActive)?.id || '');
  const service = services.find(s => s.id === serviceId) || services.find(s => s.isActive) || services[0];
  const [mode, setMode] = useState<'online' | 'in_person'>('online');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthTime, setBirthTime] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [results, setResults] = useState<Place[]>([]);
  const [placeLoading, setPlaceLoading] = useState(false);
  const [intention, setIntention] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [consent, setConsent] = useState(false);
  const [searchError, setSearchError] = useState('');
  const needsBirthData = service?.code !== 'C' && service?.code !== 'M+C';

  useEffect(() => {
    if (place || placeQuery.trim().length < 3) { setResults([]); return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPlaceLoading(true); setSearchError('');
      try {
        // Open-Meteo geocoding: selected suggestions provide verified coordinates.
        // Historical timezone offsets must be resolved server-side before natal calculations.
        const url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(placeQuery.trim()) + '&count=10&language=en&format=json';
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Location search is temporarily unavailable.');
        const data = await response.json();
        setResults((data.results || []).filter((p: Place) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)));
      } catch (error) {
        if (!controller.signal.aborted) setSearchError('Could not load places. Please retry.');
      } finally { if (!controller.signal.aborted) setPlaceLoading(false); }
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [placeQuery, place]);

  const validDetails = name.trim().length > 1 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    (!needsBirthData || (Boolean(birthDate) && Boolean(birthTime) && Boolean(place)));
  const canAdvance = step === 0 ? Boolean(service) : step === 1 ? Boolean(date && slot) :
    step === 2 ? validDetails : step === 3 ? acknowledged && consent : false;
  const next = () => { if (canAdvance) setStep(s => Math.min(s + 1, 4)); };
  const today = new Date().toLocaleDateString('en-CA');
  const field = 'w-full rounded-xl border border-[#DED8CA] bg-white px-3 py-3 text-sm text-[#172033] outline-none focus:border-[#B48C43] focus:ring-2 focus:ring-[#B48C43]/15';
  const label = 'block text-xs font-semibold text-[#475569] mb-2';
  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 text-[#172033]">
      <header className="mb-6 rounded-2xl border border-[#E8E2D8] bg-white p-5 sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#A47B33]">Reservation</p>
        <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold">Book a consultation</h2>
        <div className="mt-6 flex items-start justify-between" aria-label={`Step ${step + 1} of five`}>
          {stages.map((title, index) => (
            <React.Fragment key={title}>
              {index > 0 && <div className="mt-4 h-0.5 flex-1 bg-[#E8E2D8] overflow-hidden"><div className={`h-full bg-[#B48C43] ${reducedMotion ? '' : 'transition-all duration-500'}`} style={{ width: index <= step ? '100%' : '0%' }} /></div>}
              <button type="button" disabled={index > step} onClick={() => setStep(index)} className="flex min-w-0 flex-col items-center gap-2" aria-current={index === step ? 'step' : undefined}>
                <span className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-semibold ${index < step ? 'border-[#B48C43] bg-[#B48C43] text-white' : index === step ? 'border-[#B48C43] bg-[#FBF5E8] text-[#76541B]' : 'border-[#D8D3C9] bg-white text-[#8A8986]'}`}>{index < step ? '✓' : index + 1}</span>
                <span className="text-[10px] sm:text-xs text-center">{title}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      </header>
      <div className="rounded-2xl border border-[#E8E2D8] bg-white p-5 sm:p-8 space-y-5">
        {step === 0 && <>
          <h3 className="font-serif text-lg font-semibold">Choose your service</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{services.filter(s => s.isActive).map(s =>
            <button type="button" key={s.id} onClick={() => setServiceId(s.id)} className={`rounded-xl border p-4 text-left transition-colors ${serviceId === s.id ? 'border-[#B48C43] bg-[#FBF5E8]' : 'border-[#E8E2D8] bg-[#FCFBF9] hover:border-[#B48C43]'}`}>
              <div className="flex justify-between gap-2 text-sm font-semibold"><span>{s.name}</span><span>{priceOf(s) === 0 ? 'Free' : '₹' + priceOf(s).toLocaleString('en-IN')}</span></div>
              <p className="mt-2 text-xs text-[#64748B]">{s.duration} · {s.shortDesc}</p>
            </button>)}</div>
        </>}
        {step === 1 && <>
          <h3 className="font-serif text-lg font-semibold">Choose how and when to meet</h3>
          <div className="grid grid-cols-2 gap-3">{(['online', 'in_person'] as const).map(value =>
            <button type="button" key={value} onClick={() => { setMode(value); setSlot(''); }} className={`rounded-xl border p-4 text-left text-sm ${mode === value ? 'border-[#B48C43] bg-[#FBF5E8]' : 'border-[#E8E2D8]'}`}>
              <span className="font-semibold">{value === 'online' ? 'Online consultation' : 'In-person consultation'}</span>
              <p className="mt-1 text-xs text-[#64748B]">{value === 'online' ? 'Private video session' : 'Visit our consultation location'}</p>
            </button>)}</div>
          {mode === 'in_person' && <p className="rounded-xl bg-[#FBF5E8] p-4 text-sm">After confirmation, you will receive the consultation address and arrival instructions through WhatsApp and the email you provided. Notifications will be configured later; they are not active yet.</p>}
          <div className="grid gap-4 sm:grid-cols-2"><div><label className={label} htmlFor="consultation-date">Preferred date</label><input id="consultation-date" type="date" min={today} value={date} onChange={e => { setDate(e.target.value); setSlot(''); }} className={field} /></div>
          <div><label className={label} htmlFor="consultation-time">Preferred time (India Standard Time)</label><select id="consultation-time" value={slot} onChange={e => setSlot(e.target.value)} className={field}><option value="">Select a time</option>{['09:30','11:00','14:00','16:30','19:00'].map(t => <option key={t} value={t}>{t} IST</option>)}</select></div></div>
          <p className="text-xs text-[#9A6700]">Times are preferences, not verified availability. Final confirmation requires a connected scheduling backend.</p>
          <p className="text-xs text-[#64748B]">A qualified practitioner will be assigned based on availability. You do not need to select one.</p>
        </>}
        {step === 2 && <>
          <h3 className="font-serif text-lg font-semibold">Your details</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="booking-name" className={label}>Full name *</label><input id="booking-name" autoComplete="name" className={field} value={name} onChange={e => setName(e.target.value)} /></div>
            <div><label htmlFor="booking-email" className={label}>Email *</label><input id="booking-email" type="email" autoComplete="email" className={field} value={email} onChange={e => setEmail(e.target.value)} /></div>
            <div><label htmlFor="booking-phone" className={label}>WhatsApp number (optional)</label><input id="booking-phone" type="tel" autoComplete="tel" className={field} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91…" /></div>
          </div>
          {needsBirthData && <>
            <h4 className="font-semibold text-sm">Birth details for astrology</h4>
            <div className="grid gap-4 sm:grid-cols-2"><div><label className={label} htmlFor="birth-date">Date of birth *</label><input id="birth-date" type="date" className={field} max={today} value={birthDate} onChange={e => setBirthDate(e.target.value)} /></div><div><label className={label} htmlFor="birth-time">Time of birth *</label><input id="birth-time" type="time" className={field} value={birthTime} onChange={e => setBirthTime(e.target.value)} /></div></div>
            <div><label className={label} htmlFor="birth-place">Birth city or town *</label><input id="birth-place" className={field} autoComplete="off" value={placeQuery} onChange={e => { setPlaceQuery(e.target.value); setPlace(null); }} placeholder="Search city and choose a result" aria-describedby="birthplace-help" />
              <p id="birthplace-help" className="mt-1 text-xs text-[#64748B]">Only a selected result is accepted. Some villages and historical place names may not be listed.</p>
              {placeLoading && <p className="text-xs mt-2">Searching locations…</p>}
              {searchError && <p role="alert" className="text-xs mt-2 text-red-700">{searchError}</p>}
              {results.length > 0 && <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-[#E8E2D8]" role="listbox">{results.map(p => <li key={p.id}><button type="button" className="w-full border-b border-[#E8E2D8] p-3 text-left text-sm hover:bg-[#FBF5E8]" onClick={() => { setPlace(p); setPlaceQuery([p.name,p.admin1,p.country].filter(Boolean).join(', ')); setResults([]); }}>{p.name}{p.admin1 ? ', ' + p.admin1 : ''}, {p.country}</button></li>)}</ul>}
              {place && <p className="mt-2 text-xs text-green-700">Selected: {place.latitude.toFixed(4)}°, {place.longitude.toFixed(4)}° · {place.timezone || 'Timezone pending'}</p>}
            </div>
          </>}
          <div><label className={label} htmlFor="booking-intention">Your question or intention (optional)</label><textarea id="booking-intention" className={field} rows={3} value={intention} onChange={e => setIntention(e.target.value)} /></div>
          <p className="text-xs text-[#64748B]">Accounts and secure record storage will be handled by the production authentication service; no password is collected by this form.</p>
        </>}
        {step === 3 && <>
          <h3 className="font-serif text-lg font-semibold">Consent and acknowledgment</h3>
          <p className="text-sm leading-relaxed text-[#475569]">{settings.requiredDisclaimer}</p>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} className="mt-1" /><span>I understand the scope and limitations of the selected service and that spiritual readings do not replace professional medical care.</span></label>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-1" /><span>I consent to processing my booking and applicable birth information for this consultation, subject to the published privacy and consent terms.</span></label>
          <p className="text-xs text-[#9A6700]">Production release requires a versioned, server-stored consent record and finalized policies.</p>
        </>}
        {step === 4 && <>
          <h3 className="font-serif text-lg font-semibold">Review your request</h3>
          <dl className="grid gap-3 rounded-xl bg-[#FCFBF9] p-4 text-sm">
            <div className="flex justify-between gap-4"><dt>Service</dt><dd className="text-right font-semibold">{service?.name}</dd></div>
            <div className="flex justify-between gap-4"><dt>Price</dt><dd className="font-semibold">{service && priceOf(service) === 0 ? 'Free' : '₹' + (service ? priceOf(service).toLocaleString('en-IN') : '0')}</dd></div>
            <div className="flex justify-between gap-4"><dt>Format</dt><dd>{mode === 'online' ? 'Online' : 'In person'}</dd></div>
            <div className="flex justify-between gap-4"><dt>Preferred schedule</dt><dd>{date} · {slot} IST</dd></div>
            <div className="flex justify-between gap-4"><dt>Client</dt><dd>{name} · {email}</dd></div>
            <div className="flex justify-between gap-4"><dt>Practitioner</dt><dd>Assigned after availability check</dd></div>
          </dl>
          {mode === 'in_person' && <p className="text-sm text-[#475569]">Your consultation location and arrival instructions will be sent via WhatsApp and email after confirmation, once notifications are configured.</p>}
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="status">
            Reservations are not yet open. Real-time availability, secure booking storage, verified payments, and notifications must be connected before you can submit this request. No payment will be taken and no booking will be recorded.
          </div>
          <button type="button" disabled className="rounded-xl bg-[#E8E2D8] px-5 py-3 text-sm font-semibold text-[#64748B] cursor-not-allowed">Booking temporarily unavailable</button>
        </>}
        <footer className="flex items-center justify-between border-t border-[#E8E2D8] pt-5">
          <button type="button" onClick={step === 0 ? onCancel : () => setStep(s => s - 1)} className="rounded-xl border border-[#E8E2D8] px-5 py-2.5 text-sm">{step === 0 ? 'Cancel' : 'Back'}</button>
          {step < 4 && <button type="button" onClick={next} disabled={!canAdvance} className="rounded-xl bg-[#172033] px-5 py-2.5 text-sm text-white disabled:opacity-40">Continue</button>}
        </footer>
      </div>
    </section>
  );
};
