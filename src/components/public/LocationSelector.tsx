import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Search, X } from 'lucide-react';
import { getLocationSuggestions, type LocationResult } from '../../services/locationService';

const POPULAR_CITIES: LocationResult[] = [
  { place: 'New Delhi, India', latitude: 28.6139, longitude: 77.209, timezone: 5.5, source: 'manual' },
  { place: 'Mumbai, India', latitude: 19.076, longitude: 72.8777, timezone: 5.5, source: 'manual' },
  { place: 'London, UK', latitude: 51.5074, longitude: -0.1278, timezone: 0, source: 'manual' },
  { place: 'New York, USA', latitude: 40.7128, longitude: -74.006, timezone: -5, source: 'manual' },
];

/** Manual selection never requests browser geolocation or IP-location consent. */
export const LocationSelector: React.FC<{
  currentLocation: LocationResult | null;
  onLocationChange: (location: LocationResult) => void;
  onClose: () => void;
}> = ({ currentLocation, onLocationChange, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key === 'Tab') {
        const elements = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),a[href]') ?? []);
        if (!elements.length) return;
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', onKeyDown); };
  }, []);

  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) { setResults([]); setSearching(false); setSearchFailed(false); return; }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const locations = await getLocationSuggestions(value, 8);
        if (active) { setResults(locations); setSearchFailed(locations.length === 0); }
      } catch { if (active) { setResults([]); setSearchFailed(true); } }
      finally { if (active) setSearching(false); }
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);

  const matchingPopular = POPULAR_CITIES.filter(city => city.place.toLowerCase().includes(query.trim().toLowerCase()));
  const choices = query.trim() ? [...matchingPopular, ...results.filter(city => !matchingPopular.some(popular => popular.place === city.place))] : POPULAR_CITIES;
  const choose = (location: LocationResult) => { onLocationChange({ ...location, source: 'manual' }); onClose(); };

  // Portal escapes Observatory's transformed/stacked containers, which could
  // previously cover the dialog and make Select Location appear blank.
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="location-dialog-title" className="my-auto max-h-[min(90dvh,750px)] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D9A87B]/40 bg-[#FAF8F5] p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[#7A5B20]">Celestial Observatory</p><h2 id="location-dialog-title" className="mt-1 font-serif text-3xl text-[#0F172A]">Choose your location</h2></div>
          <button type="button" onClick={onClose} aria-label="Close location selector" className="rounded-lg p-2 text-[#526071] hover:bg-[#E8E2D8] focus-visible:outline-2 focus-visible:outline-[#7A5B20]"><X size={20} /></button>
        </div>
        <p className="mt-3 text-sm leading-6 text-[#526071]">Select a city to calculate the current sky. You don't need to allow browser location access.</p>
        {currentLocation && <p className="mt-4 flex items-center gap-2 rounded-lg border border-[#E8E2D8] bg-white px-3 py-2 text-xs text-[#526071]"><MapPin size={15} className="text-[#7A5B20]" /> Current: {currentLocation.place}</p>}
        <label htmlFor="sky-location-search" className="mt-6 block text-sm font-semibold text-[#0F172A]">Search for a city</label>
        <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#C9BBA9] bg-white px-3 focus-within:border-[#7A5B20] focus-within:ring-2 focus-within:ring-[#D9A87B]/30"><Search size={18} className="text-[#7A5B20]" aria-hidden="true" /><input ref={inputRef} id="sky-location-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="e.g. Mumbai, Jaipur, London" autoComplete="off" className="min-w-0 w-full bg-transparent py-3 text-sm text-[#0F172A] outline-none placeholder:text-[#78716C]" /></div>
        <div className="mt-5 flex items-center justify-between gap-3"><h3 className="text-xs font-semibold uppercase tracking-wider text-[#7A5B20]">{query.trim() ? 'Matching locations' : 'Popular cities'}</h3>{searching && <span role="status" className="text-xs text-[#526071]">Searching…</span>}</div>
        <div className="mt-3 grid max-h-[40dvh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
          {choices.map((city, index) => <button key={city.place + index} type="button" onClick={() => choose(city)} className="flex items-center gap-2 rounded-xl border border-[#E8E2D8] bg-white px-4 py-3 text-left text-sm text-[#0F172A] transition-colors hover:border-[#C59B4B] hover:bg-[#FAF3E3] focus-visible:outline-2 focus-visible:outline-[#7A5B20]"><MapPin size={15} className="shrink-0 text-[#7A5B20]" aria-hidden="true" />{city.place}</button>)}
        </div>
        {query.trim().length >= 2 && !searching && choices.length === 0 && <p role="status" className="mt-4 text-sm text-[#526071]">{searchFailed ? 'No matching city found. Try a different spelling or choose a popular city.' : 'No matches yet.'}</p>}
        <p className="mt-5 text-xs leading-5 text-[#78716C]">Manual selection uses the chosen city's coordinates. Your residential address is never needed.</p>
      </div>
    </div>, document.body
  );
};
