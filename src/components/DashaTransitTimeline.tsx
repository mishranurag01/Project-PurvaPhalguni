import React, { useState, useEffect, useMemo } from 'react';
import { ChartCalculationResult, PlanetName } from '../types/astrology';
import { type ChartResult } from '../services/currentSkyChartService';
import { normalizeJHoraResponse, type NormalizedHoroscope } from '../services/jhoraNormalizer';
import { Clock, Orbit, ChevronRight, ChevronDown, Info } from 'lucide-react';

interface DashaTransitTimelineProps {
  data: ChartCalculationResult | ChartResult | any | null;
  reducedMotion?: boolean;
}

/**
 * Normalize the JHora Vimshottari dasha payload into the shape this UI renders.
 *
 * JHora returns dasha entries shaped roughly like:
 *   { mahadasha_lord, mahadasha_start, mahadasha_end,
 *     antardasha_lord, antardasha_start, antardasha_end,
 *     pratyantardasha_lord, ... }
 *
 * The legacy local-calculation shape this component was written against is:
 *   { mahadasha, antardasha, pratyantardasha, progressPercentage, timeline[] }
 *
 * We map between them here so the timeline renders real API data rather than
 * showing an empty state whenever dasha information is available.
 */
function normalizeDasha(raw: any): any | null {
  if (!raw) return null;

  // Already in the legacy shape
  if (raw.mahadasha && raw.antardasha && raw.pratyantardasha) {
    return { ...raw, timeline: raw.timeline || [] };
  }

  const mdLord = raw.mahadasha_lord || raw.mahadashaLord || raw.lord;
  const adLord = raw.antardasha_lord || raw.antardashaLord;
  const pdLord = raw.pratyantardasha_lord || raw.pratyantardashaLord;

  if (!mdLord) return null;

  const mdStart = raw.mahadasha_start || raw.mahadashaStart;
  const mdEnd = raw.mahadasha_end || raw.mahadashaEnd;

  // Build the 9-lord Mahadasha sequence from whatever the API gives us
  const sequence =
    raw.mahadasha_sequence ||
    raw.mahadashaSequence ||
    raw.dasha_sequence ||
    [];

  const timeline: any[] = Array.isArray(sequence)
    ? sequence.map((entry: any) => {
        const lord = entry.mahadasha_lord || entry.lord || entry.name;
        const start = entry.mahadasha_start || entry.start || entry.start_date || '';
        const end = entry.mahadasha_end || entry.end || entry.end_date || '';
        const startYear = parseInt(String(start).slice(0, 4), 10);
        const endYear = parseInt(String(end).slice(0, 4), 10);
        return {
          lord,
          isCurrent: lord === mdLord,
          startDate: String(start),
          endDate: String(end),
          durationYears:
            Number.isFinite(startYear) && Number.isFinite(endYear)
              ? endYear - startYear
              : 0,
        };
      })
    : [];

  // Progress through the current Mahadasha
  let progressPercentage = 0;
  if (mdStart && mdEnd) {
    const startMs = Date.parse(String(mdStart));
    const endMs = Date.parse(String(mdEnd));
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      const now = Date.now();
      progressPercentage = Math.max(
        0,
        Math.min(100, Math.round(((now - startMs) / (endMs - startMs)) * 100))
      );
    }
  }

  return {
    mahadasha: mdLord,
    antardasha: adLord || '—',
    pratyantardasha: pdLord || '—',
    progressPercentage,
    timeline,
  };
}

const DASHA_ORDER = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'] as const;
const DASHA_YEARS: Record<string, number> = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };

type PeriodNode = { lord: string; startDate: string; endDate: string };
function nestedPeriods(parent: PeriodNode): PeriodNode[] {
  const start = Date.parse(parent.startDate);
  const end = Date.parse(parent.endDate);
  const index = DASHA_ORDER.findIndex(lord => lord.toLowerCase() === String(parent.lord).toLowerCase());
  if (index < 0 || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  const result: PeriodNode[] = [];
  let cursor = start;
  for (let i = 0; i < 9; i++) {
    const lord = DASHA_ORDER[(index + i) % 9];
    // Subperiod duration is the parent's span weighted by Vimshottari years / 120.
    const boundary = i === 8 ? end : Math.min(end, cursor + (end - start) * DASHA_YEARS[lord] / 120);
    result.push({ lord, startDate: new Date(cursor).toISOString().slice(0, 10), endDate: new Date(boundary).toISOString().slice(0, 10) });
    cursor = boundary;
  }
  return result;
}

export const DashaTransitTimeline: React.FC<DashaTransitTimelineProps> = ({
  data,
  reducedMotion = false
}) => {
  const [activeTab, setActiveTab] = useState<'dasha' | 'transits'>('dasha');
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  // Normalize full chart payload via typed normalization layer
  const normalized: NormalizedHoroscope | null = useMemo(() => {
    if (!data) return null;
    if (data.normalized) return data.normalized;
    try {
      return normalizeJHoraResponse(data);
    } catch {
      return null;
    }
  }, [data]);

  // Resolve dasha data from whichever payload shape we received:
  //  1. Typed normalization layer (JHora horoscope.graha_dashas.vimsottari)
  //  2. Legacy ChartCalculationResult: data.currentDasha
  //  3. Raw JHoraChartResponse: data.horoscope.vimshottari_dasha
  const rawDasha = (data as any)?.currentDasha ?? (data as any)?.chart?.horoscope?.vimshottari_dasha ?? (data as any)?.horoscope?.vimshottari_dasha ?? null;

  const dasha = useMemo(() => {
    if (normalized?.dasha && normalized.dasha.currentMahadasha) {
      return normalized.dasha;
    }
    if (rawDasha?.mahadasha && rawDasha?.antardasha && rawDasha?.pratyantardasha) {
      return rawDasha;
    }
    return normalizeDasha(rawDasha);
  }, [normalized, rawDasha]);

  // Derive transits from normalized D1 planets if not explicitly provided
  const transits = useMemo(() => {
    if (Array.isArray((data as any)?.transits) && (data as any).transits.length > 0) {
      return (data as any).transits;
    }
    const d1Planets = normalized?.divisionalCharts?.d1?.planets || [];
    if (d1Planets.length === 0) return [];

    const keyOrder = ['Jupiter', 'Saturn', 'Rahu', 'Ketu', 'Mars', 'Sun', 'Mercury', 'Venus', 'Moon'];
    const sorted = [...d1Planets].sort((a, b) => {
      const idxA = keyOrder.indexOf(a.name);
      const idxB = keyOrder.indexOf(b.name);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });

    return sorted.map((p) => {
      const degText = p.degreesInSign != null ? `${p.degreesInSign.toFixed(1)}°` : '';
      return {
        planet: p.name,
        currentSign: `${p.sign} ${degText}`.trim(),
        transitHouse: p.house ?? '—',
        aspectsNatal: `${p.nakshatra} (Pada ${p.pada}) · ${p.nakshatraLord} lord`,
        theme: p.dignity && p.dignity !== 'Neutral'
          ? `${p.dignity} status · ${p.karaka}`
          : p.karaka || 'Planetary Transit Influence',
      };
    });
  }, [data, normalized]);

  const hasDasha = !!(dasha && dasha.mahadasha && dasha.antardasha && dasha.pratyantardasha);

  // Initialize selected lord from dasha if available
  const [selectedLord, setSelectedLord] = useState<PlanetName | null>(
    dasha?.mahadasha || null
  );

  const [selectedSubperiod, setSelectedSubperiod] = useState<string | null>(null);

  // Update selected lord when dasha changes
  useEffect(() => {
    if (dasha?.mahadasha) {
      setSelectedLord(dasha.mahadasha);
      setSelectedSubperiod(null);
    }
  }, [dasha?.mahadasha]);

  // Handle missing dasha gracefully
  if (!hasDasha) {
    return (
      <div className="bg-white rounded-2xl border border-[#E8E2D8] p-5 sm:p-7 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-xs uppercase tracking-wider text-[#C59B4B] font-semibold">
            Vedic Chronos & Planetary Weather
          </span>
        </div>
        <h3 className="text-xl sm:text-2xl font-serif font-medium text-[#0F172A] mb-4">
          Vimshottari Dasha Progression (120-Yr Cycle)
        </h3>
        <div className="bg-[#FAF8F5] rounded-xl border border-[#E8E2D8] p-6 text-center">
          <p className="text-sm text-[#526071] font-medium">Unable to get dasha info from current chart data</p>
          <p className="text-xs text-[#94A3B8] mt-1">Dasha calculation may not be available for this chart type or time.</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-3 px-4 py-2 bg-[#C59B4B] text-white rounded-lg text-sm hover:bg-[#B38A3D] transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Now safe to destructure - dasha exists and has required fields
  const { mahadasha, antardasha, pratyantardasha, progressPercentage = 0, timeline = [] } = dasha;

  const dashaDescriptions: { [key in PlanetName]?: string } = {
    Sun: 'Period of self-realization, fatherly influences, vocational dignity, and creative sovereignty.',
    Moon: 'Period of emotional maturation, maternal connection, mind refinement, and intuitive receptivity.',
    Mars: 'Period of courageous enterprise, physical discipline, property acquisition, and bold initiative.',
    Rahu: 'Period of accelerated worldly ambitions, unconventional expansion, foreign connections, and sudden ascents.',
    Jupiter: 'Period of elevated wisdom, dharmic teachers, spiritual clarity, family expansion, and auspicious grace.',
    Saturn: 'Period of sober structure, karmic reckonings, enduring patience, structural mastery, and selfless service.',
    Mercury: 'Period of intellectual agility, communication, commercial endeavors, learning, and literary expression.',
    Ketu: 'Period of spiritual introspection, ego detachment, esoteric insights, and shedding outworn attachments.',
    Venus: 'Period of artistic flourish, relational devotion, beauty, refined luxury, and aesthetic fulfillment.'
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E8E2D8] p-5 sm:p-7 shadow-sm transition-all duration-300">
      <button type="button" aria-expanded={detailsExpanded} aria-controls="dasha-expanded-details" onClick={() => setDetailsExpanded(value => !value)} className="w-full flex items-center justify-between gap-4 text-left">
        <div>
          <span className="text-xs uppercase tracking-wider text-[#C59B4B] font-semibold">Vedic Chronos</span>
          <h3 className="mt-1 font-serif text-xl sm:text-2xl text-[#0F172A]">Vimshottari Dasha Progression</h3>
          <p className="mt-2 text-sm text-[#526071]">Current Mahadasha: <strong className="text-[#0F172A]">{mahadasha}</strong></p>
          <p className="mt-1 text-xs text-[#64748B]">{antardasha} Antardasha · {progressPercentage}% of current Mahadasha</p>
        </div>
        <ChevronDown className={`h-5 w-5 shrink-0 text-[#A87F32] transition-transform ${detailsExpanded ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id="dasha-expanded-details" hidden={!detailsExpanded}>
      {/* Header with Tab switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E8E2D8]/60">
        <div>
          <span className="text-xs uppercase tracking-wider text-[#C59B4B] font-semibold">
            Vedic Chronos & Planetary Weather
          </span>
          <h3 className="text-xl sm:text-2xl font-serif font-medium text-[#0F172A] mt-0.5">
            {activeTab === 'dasha' ? 'Vimshottari Dasha Progression (120-Yr Cycle)' : 'Gochara Transits & Cosmic Aspects'}
          </h3>
        </div>

        <div className="inline-flex p-1 bg-[#F5F2EB] rounded-xl text-xs font-medium border border-[#E8E2D8]/60">
          <button
            onClick={() => setActiveTab('dasha')}
            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all duration-200 transform active:scale-95 cursor-pointer ${
              activeTab === 'dasha'
                ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#C59B4B]/40'
                : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[#C59B4B]" />
            Dasha Cycles
          </button>
          <button
            onClick={() => setActiveTab('transits')}
            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all duration-200 transform active:scale-95 cursor-pointer ${
              activeTab === 'transits'
                ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#8E7CC3]/40'
                : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
            }`}
          >
            <Orbit className="w-3.5 h-3.5 text-[#8E7CC3]" />
            Live Transits
          </button>
        </div>
      </div>

      {activeTab === 'dasha' ? (
        <div className="mt-6 space-y-6">
          {/* Active Period Highlight Banner */}
          <div className="bg-[#FAF8F5] rounded-xl border border-[#E8E2D8] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                <span className="text-xs uppercase tracking-wider text-[#15803D] font-semibold">
                  Active Timeline Node (2026)
                </span>
              </div>
              <h4 className="text-xl font-serif font-bold text-[#0F172A] mt-1">
                {mahadasha} Mahadasha · {antardasha} Antardasha
              </h4>
              <p className="text-xs text-[#526071] mt-1">
                Sub-influence: <span className="font-medium text-[#0F172A]">{pratyantardasha} Pratyantardasha</span>.
                {' '}{(dashaDescriptions as any)[mahadasha]}
              </p>
            </div>

            {/* Cycle Completion Gauge */}
            <div className="min-w-[180px] bg-white p-3 rounded-lg border border-[#E8E2D8]">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-[#64748B]">Cycle Trajectory</span>
                <span className="font-semibold text-[#0F172A] font-mono">{progressPercentage}%</span>
              </div>
              <div className="w-full bg-[#F1EDE4] h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[#C59B4B] h-full rounded-full transition-all duration-700"
                  style={{ width: `${progressPercentage}%` }}
                />
              </div>
              <span className="text-[10px] text-[#94A3B8] block text-right mt-1">
                Harmonic integration phase
              </span>
            </div>
          </div>

          {/* Dasha Periods Chronological Flow */}
          <div>
            <h5 className="text-xs uppercase tracking-wider text-[#78716C] font-semibold mb-3">
              Full 120-Year Mahadasha Sequence
            </h5>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-2">
              {timeline.map((period: any) => {
                const isSelected = selectedLord === period.lord;
                return (
                  <button
                    key={period.lord}
                    onClick={() => { setSelectedLord(period.lord); setSelectedSubperiod(null); }}
                    className={`text-left p-3 rounded-xl border transition-all duration-200 cursor-pointer ${
                      period.isCurrent
                        ? 'bg-[#FCFBF9] border-[#C59B4B] ring-1 ring-[#C59B4B]'
                        : isSelected
                        ? 'bg-white border-[#8E7CC3] shadow-xs'
                        : 'bg-[#FCFBF9] border-[#E8E2D8] hover:border-[#C59B4B]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-serif font-bold text-[#0F172A]">{period.lord}</span>
                      {period.isCurrent && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      )}
                    </div>
                    <div className="text-[11px] text-[#78716C] font-mono mt-1">
                      {period.durationYears} yrs
                    </div>
                    <div className="text-[10px] text-[#94A3B8] mt-0.5">
                      {period.startDate.slice(0, 4)}–{period.endDate.slice(0, 4)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expandable Vimshottari subperiods, calculated only when parent dates exist. */}
          {selectedLord && (() => {
            const period = timeline.find((item: any) => item.lord === selectedLord);
            const children = period ? nestedPeriods(period) : [];
            const chosen = children.find(item => item.lord === selectedSubperiod);
            const grandchildren = chosen ? nestedPeriods(chosen) : [];
            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E8E2D8] p-4">
                  <h5 className="font-serif text-lg text-[#0F172A]">{selectedLord} Mahadasha — Antardasha periods</h5>
                  {period?.startDate && period?.endDate && <p className="mt-1 text-xs text-[#64748B]">Ends {period.endDate}</p>}
                  {children.length ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {children.map(child => (
                        <button type="button" key={child.lord} aria-pressed={selectedSubperiod === child.lord}
                          onClick={() => setSelectedSubperiod(child.lord)}
                          className={`rounded-lg border p-3 text-left text-xs transition-colors ${selectedSubperiod === child.lord ? 'border-[#C59B4B] bg-[#FAF3E3]' : 'border-[#E8E2D8] hover:border-[#C59B4B]'}`}>
                          <span className="block font-semibold text-[#0F172A]">{child.lord}</span>
                          <span className="mt-1 block text-[#64748B]">Ends {child.endDate}</span>
                        </button>
                      ))}
                    </div>
                  ) : <p className="mt-3 text-xs text-[#64748B]">Exact Mahadasha dates are unavailable from the current chart response.</p>}
                </div>
                {chosen && (
                  <div className="rounded-xl border border-[#E8E2D8] p-4">
                    <h5 className="font-serif text-lg text-[#0F172A]">{selectedLord} / {chosen.lord} — Pratyantardasha periods</h5>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {grandchildren.map(child => (
                        <div key={child.lord} className="rounded-lg border border-[#E8E2D8] bg-[#FCFBF9] p-3 text-xs">
                          <span className="block font-semibold text-[#0F172A]">{child.lord}</span>
                          <span className="mt-1 block text-[#64748B]">{child.startDate} – {child.endDate}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          {/* Selected Lord Deep-Dive */}
          {selectedLord && (
            <div className="bg-[#FCFBF9] rounded-xl border border-[#E8E2D8] p-4 text-xs">
              <div className="flex items-center gap-2 text-[#0F172A] font-serif text-base font-semibold">
                <Info className="w-4 h-4 text-[#C59B4B]" />
                <span>Signification of {selectedLord} Dasha Archetype</span>
              </div>
              <p className="mt-2 text-[#526071] leading-relaxed">
                {(dashaDescriptions as any)[selectedLord] || 'A sacred cycle for integrating internal spiritual momentum with external vocational manifestation.'}
              </p>
            </div>
          )}
        </div>
      ) : (
        /* Transits (Gochara) View */
        <div className="mt-6 space-y-4">
          <div className="bg-[#FAF8F5] rounded-xl border border-[#E8E2D8] p-4 text-xs text-[#526071]">
            <p>
              <strong className="text-[#0F172A]">Gochara (Planetary Transits):</strong> In Parashari astrology, major slower-moving planets (Guru, Shani, Rahu, and Ketu) shape the atmospheric context in which your current Dasha unfolds.
            </p>
          </div>

          {transits.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {transits.map((tr: any) => (
                <div
                  key={tr.planet}
                  className="bg-[#FCFBF9] hover:bg-white rounded-xl border border-[#E8E2D8] hover:border-[#8E7CC3]/60 p-4 transition-all duration-300 hover:shadow-xs"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#E8E2D8]/60">
                    <div className="flex items-center gap-2">
                      <span className="font-serif font-bold text-base text-[#0F172A]">{tr.planet}</span>
                      <span className="text-xs text-[#64748B]">transiting {tr.currentSign}</span>
                    </div>
                    <span className="text-[11px] font-semibold text-[#8E7CC3] bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                      House {tr.transitHouse}
                    </span>
                  </div>

                  <div className="mt-3 text-xs space-y-1.5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[#78716C] uppercase text-[10px] font-semibold">Aspects:</span>
                      <span className="text-[#0F172A] font-medium">{tr.aspectsNatal}</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[#78716C] uppercase text-[10px] font-semibold">Atmosphere:</span>
                      <span className="text-[#526071]">{tr.theme}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#FAF8F5] rounded-xl border border-[#E8E2D8] p-6 text-center text-xs text-[#64748B]">
              Planetary transit details will appear once the current sky calculation completes.
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
};
