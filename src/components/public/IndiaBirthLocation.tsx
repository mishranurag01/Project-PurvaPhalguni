import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";

export type IndiaBirthPlace = {
  name: string;
  district: string;
  state: string;
  postalCode: string;
  latitude?: number;
  longitude?: number;
  accuracy: string;
};
export type IndiaLocationRow = [string, string, string, string, number, number, string];
type Row = IndiaLocationRow;
const cached = new Map<string, Row[]>();
const inFlight = new Map<string, Promise<Row[]>>();
function normalize(value: string) {
  return value.toLocaleLowerCase("en").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}
export async function loadIndiaLocationLetter(letter: string): Promise<Row[]> {
  if (cached.has(letter)) return cached.get(letter)!;
  if (!inFlight.has(letter)) {
    inFlight.set(letter, fetch(`/locations/india/${letter}.json`)
      .then(async response => {
        if (!response.ok) throw new Error("Location directory unavailable");
        const data = await response.json() as Row[];
        if (!Array.isArray(data)) throw new Error("Invalid location directory");
        const valid = data.filter(row => Array.isArray(row) && row.length === 7 && row.slice(0,4).every(v => typeof v === "string") && typeof row[4] === "number" && Number.isFinite(row[4]) && Math.abs(row[4]) <= 90 && typeof row[5] === "number" && Number.isFinite(row[5]) && Math.abs(row[5]) <= 180);
        // Keep the displayed district and selected district consistent. The raw
        // source asset remains unchanged for provenance (see the audit report).
        for (const row of valid) {
          if (row[0] === "Jaunapur" && row[2] === "Delhi" && row[3] === "110047") row[1] = "South Delhi";
        }
        cached.set(letter, valid);
        return valid;
      }).finally(() => inFlight.delete(letter)));
  }
  return inFlight.get(letter)!;
}
export function IndiaBirthLocation({ value, onChange, error, initialQuery = "" }: {
  value: IndiaBirthPlace | null;
  onChange: (place: IndiaBirthPlace | null) => void;
  error?: string;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [open, setOpen] = useState(false);
  const term = normalize(query);
  const letter = term.replace(/[^a-z]/g, "")[0] ?? "";
  useEffect(() => {
    if (!open || term.length < 2 || !/^[a-z]$/.test(letter)) {
      setRows([]); setLoading(false); return;
    }
    let active = true;
    setLoading(true); setFailed(false);
    loadIndiaLocationLetter(letter).then(data => { if (active) setRows(data); })
      .catch(() => { if (active) { setFailed(true); setRows([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [letter, open, term.length, retryCount]);
  const matches = useMemo(() => {
    if (term.length < 2) return [];
    return rows.filter(row => {
      // Do not offer the known low-confidence Jaunapur postal row: it has no
      // verified coordinates and therefore cannot satisfy booking validation.
      const uncertainJaunapur = row[0] === "Jaunapur" && row[2] === "Delhi" && row[3] === "110047";
      return !uncertainJaunapur && (
        normalize(row[0]).startsWith(term) ||
        normalize(row[1]).startsWith(term) ||
        normalize(row[0] + ", " + row[1] + ", " + row[2]).includes(term)
      );
    }).slice(0, 12);
  }, [rows, term]);
  return (
    <div className="relative" onBlur={event => {if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);}}>
      <label htmlFor="india-birth-location" className="block text-sm">Birth Location</label>
      <div className="relative mt-2">
      <input id="india-birth-location" type="text" autoComplete="off"
        aria-invalid={!!error} aria-describedby={error ? "birthCity-error" : undefined}
        role="combobox" aria-expanded={open && term.length >= 2}
        aria-controls="india-birth-suggestions"
        placeholder="Search city, district or town in India"
        maxLength={120}
        value={open ? query : value ? [value.name, value.district, value.state, "India"].filter(Boolean).join(", ") : query}
        onFocus={() => { setQuery(value ? value.name : query); setOpen(true); }}
        onChange={event => { setQuery(event.target.value); onChange(null); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === "Escape") setOpen(false);
          if (event.key === "ArrowDown") { event.preventDefault(); document.querySelector<HTMLButtonElement>("#india-birth-suggestions [role=option]")?.focus(); }
        }}
        className="booking-input block min-h-12 w-full min-w-0 rounded-lg border border-[#E6E5E1] bg-white py-3 pl-3 pr-12 text-sm text-[#30302C] focus:outline-2 focus:outline-[#C9A47C]" />
      <button type="button" aria-label={open ? "Close birth location suggestions" : "Open birth location suggestions"}
        aria-controls="india-birth-suggestions" aria-expanded={open}
        onMouseDown={event => event.preventDefault()}
        onClick={() => { setQuery(value ? value.name : query); setOpen(previous => !previous); }}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-[#A77E4B] hover:bg-[#FFF7EC] focus-visible:outline-2 focus-visible:outline-[#C9A47C]">
        <ChevronDown size={20} aria-hidden="true" className={open ? "rotate-180 transition-transform" : "transition-transform"} />
      </button>
      </div>
      {open && term.length >= 2 && (
        <div id="india-birth-suggestions" role="listbox" aria-label="Birth location suggestions"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-[#D9A87B] bg-white shadow-lg">
          {loading && <p className="p-3 text-sm text-[#73736C]">Searching Indian locations…</p>}
          {failed && <div className="p-3 text-sm text-[#9A493D]">
            <p>Location data could not be loaded. Check your connection and retry.</p>
            <button type="button" className="mt-2 min-h-11 underline" onClick={() => setRetryCount(value => value + 1)}>Retry location search</button>
          </div>}
          {!loading && !failed && matches.map((row, i) => (
            <button key={`${row[3]}-${row[0]}-${i}`} type="button" role="option" aria-selected={false}
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                // GeoNames postal points are not exact birthplace fixes. This low-confidence
                // Delhi row is retained by identity without unverified coordinates.
                const uncertainJaunapur = row[0] === "Jaunapur" && row[2] === "Delhi" && row[3] === "110047";
                onChange({ name: row[0], district: uncertainJaunapur ? "South Delhi" : row[1], state: row[2], postalCode: row[3], ...(uncertainJaunapur ? {} : {latitude:row[4],longitude:row[5]}), accuracy:row[6] });
                setQuery(row[0]); setOpen(false);
              }}
              className="block min-h-11 w-full border-b border-[#EEE9E1] px-3 py-2 text-left text-sm text-[#30302C] hover:bg-[#FFF7EC] focus:bg-[#FFF7EC]">
              <span className="font-medium">{row[0]}</span>
              <span className="block text-xs text-[#73736C]">{[row[1], row[2], "India"].filter(Boolean).join(", ")} · PIN {row[3]}</span>
            </button>
          ))}
          {!loading && !failed && !matches.length && <p className="p-3 text-sm text-[#73736C]">No matching Indian location found.</p>}
        </div>
      )}
      {error && <p id="birthCity-error" className="booking-field-error">{error}</p>}
      {!value && initialQuery && <p className="mt-2 text-xs text-[#73736C]">Saved profile city: {initialQuery}. Select the matching suggestion to confirm the birthplace and its approximate coordinates.</p>}
      <p className="mt-2 text-xs text-[#73736C]">
        Currently available for India only. More countries may be added later.
        Location data © <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline">GeoNames</a> (CC BY 4.0). Coordinates may be approximate.
      </p>
      {value && <p className="mt-1 text-xs text-[#496A43]">{value.latitude === undefined ? "Location selected. Exact coordinates need practitioner review; no postal centroid will be substituted." : "Location selected. Approximate postal coordinates recorded; confirm the named place is correct."}</p>}
    </div>
  );
}
