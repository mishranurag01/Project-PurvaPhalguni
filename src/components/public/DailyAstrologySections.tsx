import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FREE_HOROSCOPE_ATTRIBUTION, getHoroscope, getPanchang, ZODIAC_SIGNS, type ZodiacSign } from '../../services/freeHoroscopeApi';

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
  return <svg aria-hidden="true" viewBox="0 0 48 48" width="38" height="38" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d={zodiacPaths[sign]} /></svg>;
}

const mumbai = { lat: 19.076, lng: 72.878 };
const asObject = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function Attribution() {
  return <a className="text-xs underline underline-offset-4 text-amber-700" href={FREE_HOROSCOPE_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer">{FREE_HOROSCOPE_ATTRIBUTION.label}</a>;
}

export default function DailyAstrologySections() {
  const [sign, setSign] = useState<ZodiacSign>('aries');
  const [firstVisible, setFirstVisible] = useState(0);
  const [reading, setReading] = useState<string | null>(null);
  const [horoscopeError, setHoroscopeError] = useState('');
  const [horoscopeLoading, setHoroscopeLoading] = useState(true);
  const [panchang, setPanchang] = useState<unknown>(null);
  const [panchangError, setPanchangError] = useState('');
  const [panchangLoading, setPanchangLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setHoroscopeLoading(true);
    setHoroscopeError('');
    setReading(null);
    getHoroscope('daily', sign, controller.signal)
      .then(data => setReading(data.horoscope))
      .catch(error => { if (!controller.signal.aborted) setHoroscopeError(error instanceof Error ? error.message : 'Horoscope unavailable'); })
      .finally(() => { if (!controller.signal.aborted) setHoroscopeLoading(false); });
    return () => controller.abort();
  }, [sign, retry]);

  useEffect(() => {
    const controller = new AbortController();
    setPanchangLoading(true);
    setPanchangError('');
    setPanchang(null);
    getPanchang(mumbai.lat, mumbai.lng, undefined, controller.signal)
      .then(setPanchang)
      .catch(error => { if (!controller.signal.aborted) setPanchangError(error instanceof Error ? error.message : 'Panchang unavailable'); })
      .finally(() => { if (!controller.signal.aborted) setPanchangLoading(false); });
    return () => controller.abort();
  }, [retry]);

  const panchangRoot = asObject(panchang);
  const panchangData = asObject(panchangRoot?.data) ?? panchangRoot;
  const fields = ['date', 'tithi', 'nakshatra', 'yoga', 'karana', 'sunrise', 'sunset'];
  const visibleFields = fields.filter(field => {
    const value = panchangData?.[field];
    return typeof value === 'string' || typeof value === 'number';
  });

  return <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-8 space-y-8" aria-label="Daily astrology">
    <section aria-labelledby="daily-horoscope-title" className="rounded-3xl border border-amber-200 bg-white/95 p-6 shadow-sm sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">Daily celestial reflection</p>
      <h2 id="daily-horoscope-title" className="mt-2 font-serif text-3xl text-slate-900">Your Daily Horoscope</h2>
      <div className="mt-5 flex items-center gap-2" aria-label="Zodiac signs">
        <button type="button" aria-label="Previous zodiac signs" disabled={firstVisible === 0} onClick={() => setFirstVisible(n => Math.max(0, n - 5))} className="rounded-full border border-amber-300 p-2 text-amber-800 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"><ChevronLeft size={20} /></button>
        <div className="grid min-w-0 flex-1 grid-cols-5 gap-1 sm:gap-3" role="group" aria-label="Select your zodiac sign">
          {ZODIAC_SIGNS.slice(firstVisible, firstVisible + 5).map(value => <button key={value} type="button" aria-pressed={sign === value} onClick={() => setSign(value)} className={`flex min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border px-1 py-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 ${sign === value ? 'border-amber-600 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700 hover:border-amber-400'}`}>
            <ZodiacIcon sign={value} />
            <span className="text-[10px] font-semibold capitalize sm:text-sm">{value}</span>
          </button>)}
        </div>
        <button type="button" aria-label="Next zodiac signs" disabled={firstVisible >= ZODIAC_SIGNS.length - 5} onClick={() => setFirstVisible(n => Math.min(ZODIAC_SIGNS.length - 5, n + 5))} className="rounded-full border border-amber-300 p-2 text-amber-800 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"><ChevronRight size={20} /></button>
      </div>
      <div className="mt-5 min-h-20 text-slate-700" role="status" aria-live="polite">
        {horoscopeLoading ? 'Loading today’s horoscope…' : horoscopeError ? 'Today’s horoscope is temporarily unavailable.' : reading}
      </div>
      {horoscopeError && <button type="button" onClick={() => setRetry(n => n + 1)} className="mb-4 rounded-lg border border-amber-500 px-4 py-2 text-sm text-slate-800">Try again</button>}
      <Attribution />
    </section>
    <section aria-labelledby="daily-panchang-title" className="rounded-3xl border border-amber-200 bg-white/95 p-6 shadow-sm sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">Vedic calendar</p>
      <h2 id="daily-panchang-title" className="mt-2 font-serif text-3xl text-slate-900">Today's Panchang</h2>
      <p className="mt-2 text-sm text-slate-600">Location: Mumbai, India (sample location). Not linked to your birth-chart calculations.</p>
      <div className="mt-5" role="status" aria-live="polite">
        {panchangLoading ? <p>Loading Panchang…</p> : panchangError ? <p>Panchang is temporarily unavailable.</p> : visibleFields.length ? (
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleFields.map(field => <div key={field} className="rounded-xl bg-amber-50 p-4"><dt className="text-xs font-semibold uppercase tracking-wide text-amber-800">{field}</dt><dd className="mt-2 text-sm text-slate-900">{String(panchangData?.[field])}</dd></div>)}
          </dl>
        ) : <p>Panchang data could not be displayed in the expected format.</p>}
      </div>
      {panchangError && <button type="button" onClick={() => setRetry(n => n + 1)} className="my-4 rounded-lg border border-amber-500 px-4 py-2 text-sm text-slate-800">Try again</button>}
      <div className="mt-5"><Attribution /></div>
    </section>
  </div>;
}
