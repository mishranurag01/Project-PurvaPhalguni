import React, { useEffect, useState } from 'react';
import type { LocationResult } from '../../services/locationService';
import { FREE_HOROSCOPE_ATTRIBUTION, getHoroscope, getPanchang, getSunMoonTimes, ZODIAC_SIGNS, type ZodiacSign } from '../../services/freeHoroscopeApi';

const zodiacPaths: Record<ZodiacSign, string> = {
  aries: 'M7 25 C8 8 19 8 24 23 C29 8 40 8 41 25 M24 23 L24 41',
  taurus: 'M9 11 C9 23 39 23 39 11 M24 20 C11 20 9 27 9 33 C9 43 39 43 39 33 C39 27 37 20 24 20',
  gemini: 'M9 10 Q24 17 39 10 M9 38 Q24 31 39 38 M16 13 L16 35 M32 13 L32 35',
  cancer: 'M8 17 C16 9 32 9 40 17 M8 31 C16 39 32 39 40 31 M16 17 A5 5 0 1 0 16 27 A5 5 0 1 0 16 17 M32 21 A5 5 0 1 0 32 31 A5 5 0 1 0 32 21',
  leo: 'M12 31 C7 22 12 12 22 13 C34 14 29 31 33 36 C39 42 45 33 40 28 M22 13 C14 8 8 15 12 22',
  virgo: 'M7 13 L7 36 M7 17 C12 9 17 12 17 20 L17 36 M17 17 C22 9 27 12 27 20 L27 36 M27 20 C35 12 42 18 39 27 Q35 37 27 41',
  libra: 'M6 39 L42 39 M6 31 L42 31 M13 27 C13 10 35 10 35 27',
  scorpio: 'M7 13 L7 36 M7 17 C12 9 17 12 17 20 L17 36 M17 17 C22 9 27 12 27 20 L27 36 M27 20 L27 38 Q34 44 40 35 M35 35 L40 35 L40 40',
  sagittarius: 'M9 39 L39 9 M24 9 L39 9 L39 24 M9 24 L24 39',
  capricorn: 'M7 14 L14 27 L19 16 L24 31 C29 46 43 37 39 27 C36 20 27 24 29 31',
  aquarius: 'M6 19 L13 13 L20 19 L27 13 L34 19 L42 13 M6 35 L13 29 L20 35 L27 29 L34 35 L42 29',
  pisces: 'M10 12 C22 17 22 31 10 36 M38 12 C26 17 26 31 38 36 M7 24 L41 24',
};
function ZodiacIcon({ sign }: { sign: ZodiacSign }) {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" style={{ color: "#B8860B", stroke: "#B8860B", opacity: 1, filter: "none" }} fill="none" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d={zodiacPaths[sign]} /></svg>;
}

const fallbackLocation: LocationResult = { latitude: 19.076, longitude: 72.878, place: 'Mumbai, India', timezone: 5.5, source: 'ip', accuracy: 'approximate' };
const asObject = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;


type PanchangRow = { label: string; value: string; detail?: string };
const readable = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value : null;
function localTime(value: unknown, timezone: string): string | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: true }).format(date);
}
function limbRows(data: Record<string, unknown>, key: string, label: string, timezone: string): PanchangRow[] {
  const limb = asObject(data[key]);
  const first = asObject(limb?.at_start);
  if (!first || !readable(first.name)) return [];
  const transitions = Array.isArray(limb?.transitions) ? limb.transitions : [];
  const values = [first, ...transitions.map(item => asObject(asObject(item)?.to)).filter((item): item is Record<string, unknown> => item !== null)];
  const names = values.map(item => readable(item.name)).filter((item): item is string => item !== null);
  const timings = transitions.map(item => {
    const event = asObject(item);
    const to = asObject(event?.to);
    const time = localTime(event?.datetime, timezone);
    return time && readable(to?.name) ? `${readable(to?.name)} begins ${time}` : null;
  }).filter((item): item is string => item !== null);
  return [{ label, value: names.join(' → '), detail: timings.join(' · ') || undefined }];
}
function DetailTable({ heading, rows }: { heading: string; rows: PanchangRow[] }) {
  if (!rows.length) return null;
  return <div className="overflow-hidden rounded-2xl border border-[#E8E2D8] bg-white">
    <h3 className="border-b border-[#E8E2D8] bg-[#FCFBF9] px-4 py-3 font-serif text-xl text-[#0F172A] sm:px-6">{heading}</h3>
    <dl className="divide-y divide-[#E8E2D8]">
      {rows.map(row => <div key={row.label} className="grid grid-cols-[minmax(90px,1fr)_minmax(0,2fr)] gap-3 px-4 py-3 text-sm sm:grid-cols-[minmax(130px,1fr)_minmax(0,2fr)] sm:px-6">
        <dt className="font-medium text-[#526071]">{row.label}</dt>
        <dd className="min-w-0 text-[#0F172A]"><span>{row.value}</span>{row.detail && <p className="mt-1 text-xs text-[#7A5B20]">{row.detail}</p>}</dd>
      </div>)}
    </dl>
  </div>;
}

function Attribution() {
  return <a className="text-xs underline underline-offset-4 text-amber-700" href={FREE_HOROSCOPE_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer">{FREE_HOROSCOPE_ATTRIBUTION.label}</a>;
}

export default function DailyAstrologySections({
  active,
  location,
  locationDecisionComplete,
}: {
  active: boolean;
  location?: LocationResult;
  locationDecisionComplete: boolean;
}) {
  const activeLocation = location ?? fallbackLocation;
  const [resolvedPlace, setResolvedPlace] = useState<string | null>(null);
  const coordinateLabel = /^[-+]?\d/.test(activeLocation.place.trim()) || /°\s*[NS]/i.test(activeLocation.place);
  const locationLabel = resolvedPlace ?? (coordinateLabel ? 'Locating…' : activeLocation.place);
  useEffect(() => {
    setResolvedPlace(null);
    if (!active || !locationDecisionComplete || !coordinateLabel) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ latitude: String(activeLocation.latitude), longitude: String(activeLocation.longitude), localityLanguage: 'en' });
    fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Reverse geocoding unavailable'); return response.json(); })
      .then((result: { city?: string; locality?: string; principalSubdivision?: string; countryName?: string }) => {
        if (controller.signal.aborted) return;
        const place = result.city || result.locality || result.principalSubdivision;
        setResolvedPlace(place ? `${place}, ${result.countryName || 'India'}` : 'Location unavailable');
      })
      .catch(() => { if (!controller.signal.aborted) setResolvedPlace('Location unavailable'); });
    return () => controller.abort();
  }, [active, locationDecisionComplete, activeLocation.latitude, activeLocation.longitude, coordinateLabel]);
  const [sign, setSign] = useState<ZodiacSign>('aries');
  const [reading, setReading] = useState<string | null>(null);
  const [horoscopeError, setHoroscopeError] = useState('');
  const [horoscopeLoading, setHoroscopeLoading] = useState(true);
  const [panchang, setPanchang] = useState<unknown>(null);
  const [times, setTimes] = useState<unknown>(null);
  const [panchangError, setPanchangError] = useState('');
  const [partialDataError, setPartialDataError] = useState(false);
  const [panchangLoading, setPanchangLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setHoroscopeLoading(true);
    setHoroscopeError('');
    setReading(null);
    getHoroscope('daily', sign, controller.signal)
      .then(data => setReading(data.horoscope))
      .catch(error => { if (!controller.signal.aborted) setHoroscopeError(error instanceof Error ? error.message : 'Horoscope unavailable'); })
      .finally(() => { if (!controller.signal.aborted) setHoroscopeLoading(false); });
    return () => controller.abort();
  }, [active, sign, retry]);

  useEffect(() => {
    if (!active || !locationDecisionComplete) return;
    const controller = new AbortController();
    setPanchangLoading(true);
    setPanchangError('');
    setPartialDataError(false);
    setPanchang(null);
    setTimes(null);
    Promise.allSettled([getPanchang(activeLocation.latitude, activeLocation.longitude, undefined, controller.signal), getSunMoonTimes(activeLocation.latitude, activeLocation.longitude, undefined, controller.signal)])
      .then(results => {
        if (controller.signal.aborted) return;
        if (results[0].status === 'fulfilled') setPanchang(results[0].value);
        if (results[1].status === 'fulfilled') setTimes(results[1].value);
        if (results.every(result => result.status === 'rejected')) throw new Error('Panchang and solar data unavailable');
        if (results.some(result => result.status === 'rejected')) setPartialDataError(true);
      })
      .catch(error => { if (!controller.signal.aborted) setPanchangError(error instanceof Error ? error.message : 'Panchang unavailable'); })
      .finally(() => { if (!controller.signal.aborted) setPanchangLoading(false); });
    return () => controller.abort();
  }, [active, locationDecisionComplete, retry, activeLocation.latitude, activeLocation.longitude]);

  const panchangRoot = asObject(panchang);
  const panchangData = asObject(panchangRoot?.data) ?? panchangRoot;
  const timesData = asObject(times);
  const timezoneCandidate = readable(panchangData?.timezone) ?? readable(asObject(timesData?.data)?.timezone) ?? readable(timesData?.timezone);
  const timezone = (() => { try { new Intl.DateTimeFormat('en-IN', { timeZone: timezoneCandidate ?? 'UTC' }); return timezoneCandidate ?? 'UTC'; } catch { return 'UTC'; } })();
  const sunEvents = asObject(asObject(timesData?.sun)?.events);
  const moonEvents = asObject(timesData?.moon);
  const rahu = asObject(timesData?.rahukaalam);
  const date = readable(panchangData?.date) ?? readable(timesData?.date);
  const mainRows: PanchangRow[] = [
    ...limbRows(panchangData ?? {}, 'tithi', 'Tithi', timezone),
    ...limbRows(panchangData ?? {}, 'nakshatra', 'Nakshatra', timezone),
    ...limbRows(panchangData ?? {}, 'karana', 'Karana', timezone),
    ...(readable(asObject(asObject(panchangData?.tithi)?.at_start)?.paksha) ? [{ label: 'Paksha', value: String(asObject(asObject(panchangData?.tithi)?.at_start)?.paksha) }] : []),
    ...limbRows(panchangData ?? {}, 'yoga', 'Yoga', timezone),
    ...(readable(panchangData?.weekday) ? [{ label: 'Day', value: String(panchangData?.weekday) }] : []),
  ];
  const solarRows: PanchangRow[] = [
    { label: 'Sunrise', value: localTime(sunEvents?.sunrise, timezone) ?? 'Unavailable' },
    { label: 'Sunset', value: localTime(sunEvents?.sunset, timezone) ?? 'Unavailable' },
    { label: 'Moonrise', value: localTime(moonEvents?.moonrise, timezone) ?? 'Unavailable' },
    { label: 'Moonset', value: localTime(moonEvents?.moonset, timezone) ?? 'Unavailable' },
    ...(localTime(rahu?.start, timezone) && localTime(rahu?.end, timezone) ? [{ label: 'Rahu Kaal', value: `${localTime(rahu?.start, timezone)} – ${localTime(rahu?.end, timezone)}` }] : []),
  ];

  return <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 xl:px-12 space-y-8" aria-label="Daily astrology">
    <section aria-labelledby="daily-horoscope-title" className="rounded-3xl border border-amber-200 bg-white/95 p-6 shadow-sm sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">Daily celestial reflection</p>
      <h2 id="daily-horoscope-title" className="mt-2 font-serif text-3xl text-slate-900">Your Daily Horoscope</h2>
      <p className="mt-2 text-sm text-slate-700">Select your sign to see today's horoscope.</p>
      <div className="mt-5 flex gap-1 overflow-x-auto pb-2 sm:gap-2 md:gap-3" role="group" aria-label="Select your zodiac sign">
        {ZODIAC_SIGNS.map(value => <button key={value} type="button" aria-label={value[0].toUpperCase() + value.slice(1)} aria-pressed={sign === value} onClick={() => setSign(value)} style={{ border: sign === value ? "1px solid #B89552" : "1px solid #D8C8A8", opacity: 1, boxShadow: "none" }} className={`flex min-h-[76px] min-w-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-md px-2 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59B4B] sm:min-w-[88px] sm:rounded-lg ${sign === value ? 'bg-[#FAF3E3] text-slate-700 ring-1 ring-[#C59B4B]' : 'bg-white text-slate-700 hover:bg-[#FCFBF9]'}`}>
          <ZodiacIcon sign={value} />
          <span className="max-w-full text-xs font-medium capitalize leading-tight">{value}</span>
        </button>)}
      </div>
      <div className="mt-5 grid min-h-28 gap-4 rounded-xl border border-[#E8E2D8] bg-white p-4 text-slate-700 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-6 sm:p-5" role="status" aria-live="polite">
        <div>
          <h3 className="font-serif text-2xl capitalize text-slate-900">{sign}</h3>
          <p className="mt-2 text-xs text-[#526071]">{new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())}</p>
        </div>
        <div className="min-w-0 text-sm leading-relaxed text-slate-700 sm:text-base">
          {horoscopeLoading ? 'Loading today’s horoscope…' : horoscopeError ? (
            <div>
              <p>Today’s horoscope is temporarily unavailable.</p>
              <button type="button" onClick={() => setRetry(n => n + 1)} className="mt-3 rounded-lg border border-amber-500 px-4 py-2 text-sm text-slate-800">Try again</button>
            </div>
          ) : reading}
        </div>
      </div>
      <div className="mt-4"><Attribution /></div>
    </section>
    <section aria-labelledby="daily-panchang-title" className="rounded-3xl border border-amber-200 bg-white/95 p-6 shadow-sm sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">Vedic calendar</p>
      <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <h2 id="daily-panchang-title" className="min-w-0 font-serif text-3xl text-slate-900">Today's Panchang</h2>
        <div className="min-w-0 max-w-full text-left sm:max-w-[55%] sm:text-right">
          <p className="text-sm font-semibold text-[#7A5B20]">{date ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())}</p>
          <p className="mt-1 break-words text-xs leading-5 text-[#526071]">{locationLabel}</p>
        </div>
      </div>
      <div className="mt-5 space-y-5" role="status" aria-live="polite">
        {panchangLoading ? <p>Loading Panchang and Sun/Moon timings…</p> : panchangError ? <p>Panchang is temporarily unavailable.</p> : <>
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 lg:gap-6">
            <DetailTable heading="Panchang" rows={mainRows} />
            {timesData && <DetailTable heading="Sun and Moon Calculations" rows={solarRows} />}
          </div>
          {!mainRows.length && <p>Panchang details are currently unavailable. Please try again.</p>}
          {partialDataError && <p role="alert">Some daily calculations are temporarily unavailable. You can retry loading the missing data.</p>}
          <p className="text-xs text-[#64748B]">Astronomical Panchang (approximate Lahiri). Regional month/year conventions are not supplied by this provider.</p>
        </>}
      </div>
      {(panchangError || partialDataError) && <button type="button" onClick={() => setRetry(n => n + 1)} className="my-4 rounded-lg border border-amber-500 px-4 py-2 text-sm text-slate-800">Try again</button>}
      <div className="mt-5"><Attribution /></div>
    </section>
  </div>;
}
