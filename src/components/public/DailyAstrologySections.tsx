import React, { useEffect, useState } from 'react';
import { FREE_HOROSCOPE_ATTRIBUTION, getHoroscope, getPanchang, ZODIAC_SIGNS, type ZodiacSign } from '../../services/freeHoroscopeApi';

const mumbai = { lat: 19.076, lng: 72.878 };
const asObject = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function Attribution() {
  return <a className="text-xs underline underline-offset-4 text-amber-700" href={FREE_HOROSCOPE_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer">{FREE_HOROSCOPE_ATTRIBUTION.label}</a>;
}

export default function DailyAstrologySections() {
  const [sign, setSign] = useState<ZodiacSign>('virgo');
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
      <p className="mt-2 text-sm text-slate-600">General zodiac guidance for reflection, not a personalized birth-chart prediction.</p>
      <label htmlFor="daily-horoscope-sign" className="mt-5 block text-sm font-medium text-slate-800">Choose a zodiac sign</label>
      <select id="daily-horoscope-sign" value={sign} onChange={event => setSign(event.target.value as ZodiacSign)} className="mt-2 w-full max-w-xs rounded-xl border border-slate-300 bg-white p-3 text-slate-900">
        {ZODIAC_SIGNS.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
      </select>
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
