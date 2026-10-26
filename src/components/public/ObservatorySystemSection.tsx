import React, { useState, useEffect } from 'react';
import { InteractiveKundali } from '../InteractiveKundali';
import { DashaTransitTimeline } from '../DashaTransitTimeline';
import { MagneticButton } from '../MagneticButton';
import { ChartTypeSelector, type ChartType } from './ChartTypeSelector';
import { LocationSelector } from './LocationSelector';
import { ChartStatusDisplay } from './ChartStatusDisplay';
import { generateCurrentSkyChart, type ChartResult, type ChartError } from '../../services/currentSkyChartService';
import type { LocationResult } from '../../services/locationService';
import {
  Compass,
  Sparkles,
  ShieldCheck,
  Activity,
  Orbit,
  BookOpen,
  ArrowRight,
  Flame,
  Wind,
  Droplets,
  Layers,
  HeartPulse,
  Eye,
  CheckCircle2,
  Calendar,
  Loader2,
  AlertCircle
} from 'lucide-react';

interface ObservatorySystemSectionProps {
  onEnterObservatory: () => void;
  reducedMotion?: boolean;
  onOpenDosha?: (dosha: 'kapha' | 'pitta' | 'vata') => void;
}

export const ObservatorySystemSection: React.FC<ObservatorySystemSectionProps> = ({
  onEnterObservatory,
  reducedMotion = false,
  onOpenDosha
}) => {
  // Current Sky Chart State
  const [chartState, setChartState] = useState<{
    loading: boolean;
    error: ChartError | null;
    result: ChartResult | null;
  }>({ loading: true, error: null, result: null });

  const [selectedChartType, setSelectedChartType] = useState<ChartType>('D1');
  const [showLocationSelector, setShowLocationSelector] = useState(false);

  // Medical Astrology Active Humor
  const [activeHumor, setActiveHumor] = useState<'pitta' | 'vata' | 'kapha'>('pitta');

  // Cartomancy Active Decanate Card
  const [activeCardIndex, setActiveCardIndex] = useState<number>(0);

  const cartomancyDeck = [
    {
      card: 'Six of Wands (Bhaga Ascendant)',
      degreeSpan: 'Leo 13°20′ – 23°20′ (Purvaphalguni 2nd Pada)',
      planetLord: 'Venus · Jupiterian Aspect',
      humorVector: 'Pitta-Vata Dynamic',
      symbolicArchetype: 'The Sovereign Victor Resting in Ease',
      reflection:
        'Indicates a critical transition from ambitious creative striving to protected physical restoration. The body requires celebration and unhurried hospitality rather than perpetual urgency.',
      remedy: 'Schedule unnegotiable twilight stillness; cease analytical work after sunset.'
    },
    {
      card: 'Four of Swords (The Sanctuary Bed)',
      degreeSpan: 'Libra 10°00′ – 20°00′ (Swati Nakshatra)',
      planetLord: 'Rahu / Saturn Aspect',
      humorVector: 'Vata Excess / Nervous Depletion',
      symbolicArchetype: 'The Knight in Voluntary Recumbency',
      reflection:
        'Reflects subtle mental agitation and electromagnetic overstimulation. When Mars transits this degree, somatic restlessness mimics true vitality, masking cellular fatigue.',
      remedy: 'Somatic grounding with warm sesame oil; reduction of sensory input before sleep.'
    },
    {
      card: 'Queen of Cups (The Lunar Rejuvenator)',
      degreeSpan: 'Cancer 20°00′ – 30°00′ (Ashlesha Nakshatra)',
      planetLord: 'Mercury / Moon Sanctuary',
      humorVector: 'Kapha-Pitta Modulation',
      symbolicArchetype: 'The Alchemical Vessel of Lymphatic Calm',
      reflection:
        'Highlights deep emotional assimilation and fluid equilibrium. Emotional retention directly mirrors digestive tempo and lymphatic circulation.',
      remedy: 'Gentle hydration with warm ginger-coriander infusions; intentional solitude.'
    }
  ];

  // Load current sky chart on mount
  useEffect(() => {
    loadCurrentSkyChart();
  }, []);

  // Load chart function
  async function loadCurrentSkyChart(preferredLocation?: LocationResult) {
    setChartState({ loading: true, error: null, result: null });

    try {
      const result = await generateCurrentSkyChart(
        preferredLocation
          ? { preferredLocation, skipBrowserLocation: true, skipIPLocation: true }
          : undefined
      );
      setChartState({ loading: false, error: null, result });
    } catch (error: any) {
      setChartState({ loading: false, error, result: null });
    }
  }

  // Handle location change
  const handleLocationChange = (location: LocationResult) => {
    // Honor the visitor's explicit city selection instead of resolving location again.
    loadCurrentSkyChart(location);
  };

  // Handle chart refresh
  const handleRefresh = () => {
    // Refresh the same selected location instead of silently switching back to
    // browser/IP detection after a visitor has chosen a city.
    loadCurrentSkyChart(chartState.result?.location);
  };

  return (
    <div className="space-y-24 py-12">
      {/*
        SECTION 1: THE OBSERVATORY INSTRUMENT (#observatory)
      */}
      <section id="observatory" className="scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">
        <div className="text-center max-w-4xl mx-auto mb-14">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF3E3] border border-[#EBDAB5] text-xs font-mono text-[#7A5B20] mb-4">
            <Orbit className="w-3.5 h-3.5 text-[#C59B4B]" />
            <span>SIDEREAL OBSERVATORY INSTRUMENTS</span>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-serif font-light text-[#0F172A] tracking-tight"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            The Celestial Observatory
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#526071] leading-relaxed">
            High-precision sidereal calculations grounded in Parashari Jyotish and the Lahiri Ephemeris. Explore real-time planetary coordinates, rising signs (Lagna), and chronobiological timing cycles.
          </p>
        </div>

        {/* Chart Type Selector */}
        <div className="mb-8">
          <ChartTypeSelector
            selected={selectedChartType}
            onChange={setSelectedChartType}
            disabled={chartState.loading}
          />
        </div>

        {/* Chart Status Display */}
        {chartState.result && (
          <ChartStatusDisplay
            location={chartState.result.location}
            timestamp={chartState.result.timestamp}
            localTime={chartState.result.localTime}
            utcTime={chartState.result.utcTime}
            onRefresh={handleRefresh}
            onChangeLocation={() => setShowLocationSelector(true)}
          />
        )}

        {/* Loading State */}
        {chartState.loading && (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="w-12 h-12 text-[#C59B4B] animate-spin mb-4" />
            <p className="text-sm text-[#526071]">Calculating current sky chart...</p>
          </div>
        )}

        {/* Error State */}
        {chartState.error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-6 mb-8">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-red-900 mb-1">Unable to Load Chart</p>
                <p className="text-sm text-red-700">{chartState.error.message}</p>
                {chartState.error.retryable && (
                  <button
                    onClick={handleRefresh}
                    className="mt-3 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm"
                  >
                    Retry
                  </button>
                )}
                {chartState.error.type === 'location' && (
                  <button
                    onClick={() => setShowLocationSelector(true)}
                    className="mt-3 ml-2 px-4 py-2 border border-red-600 text-red-600 rounded-lg hover:bg-red-50 transition-colors text-sm"
                  >
                    Select Location
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Embedded Interactive Kundali & Dasha Transits */}
        {chartState.result && (
          <div className="space-y-8">
            <InteractiveKundali
              data={chartState.result.chart}
              chartType={selectedChartType}
              reducedMotion={reducedMotion}
            />
            <DashaTransitTimeline
              data={chartState.result.chart}
              reducedMotion={reducedMotion}
            />

            {/* Disclaimer */}
            <div className="bg-[#FAF8F5] border border-[#E8E2D8] rounded-xl p-6">
              <p className="text-sm text-[#526071] text-center italic">
                ⚠️ This is the current sky at the selected location, not your personal birth chart.
                Book a consultation to receive your natal chart analysis.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Location Selector Modal */}
      {showLocationSelector && (
        <LocationSelector
          currentLocation={chartState.result?.location || null}
          onLocationChange={handleLocationChange}
          onClose={() => setShowLocationSelector(false)}
        />
      )}

      {/*
        SECTION 2: MEDICAL ASTROLOGY & IATROMATHEMATICS (#medical-astrology)
      */}
      <section
        id="medical-astrology"
        className="scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 border-t border-[#E8E2D8] pt-24"
      >
        <div className="text-center max-w-4xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF3E3] border border-[#EBDAB5] text-xs font-mono text-[#7A5B20] mb-4">
            <HeartPulse className="w-3.5 h-3.5 text-[#C59B4B]" />
            <span>CLASSICAL IATROMATHEMATICAL ARCHITECTURE</span>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-serif font-light text-[#0F172A] tracking-tight"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            Medical Astrology & Humoral Rhythm
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#526071] leading-relaxed">
            In classical astronomical philosophy, the micro-cosmos of human vitality responds to planetary weather. We examine constitutional predispositions, circadian metabolism, and somatic equilibrium through a strictly symbolic and non-diagnostic lens.
          </p>
        </div>

        {/* Humoral Triad Selector */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {/* Kapha (Water & Physical Stability) */}
          <div
            onClick={() => onOpenDosha?.('kapha')}
            role="link" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenDosha?.("kapha"); } }}
            className={`p-7 rounded-3xl border transition-all duration-300 transform cursor-pointer active:scale-95 ${
              activeHumor === 'kapha'
                ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/30 scale-[1.02] shadow-md'
                : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.01]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-widest text-[#15803D] font-semibold">
                Element: Water · Moon & Venus
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#15803D] flex items-center justify-center">
                <Droplets className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-2xl font-serif font-semibold text-[#0F172A] mt-3">
              Kapha Constitution
            </h3>
            <p className="text-xs text-[#526071] mt-2 leading-relaxed">
              Governs structural lubrication, immune resilience, somatic groundedness, and fluid balance. Lunar tides and seasonal stagnancy call for invigorating movement, bitter aromatics, and morning sunlight.
            </p>
            <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 text-[11px] text-[#15803D] font-medium flex items-center gap-1.5">
              <span>Circadian Haven: 06:00 – 10:00 (Awakening Surge)</span>
            </div>
          </div>
          {/* Pitta (Fire & Transformation) */}
          <div
            onClick={() => onOpenDosha?.('pitta')}
            role="link" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenDosha?.("pitta"); } }}
            className={`p-7 rounded-3xl border transition-all duration-300 transform cursor-pointer active:scale-95 ${
              activeHumor === 'pitta'
                ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/30 scale-[1.02] shadow-md'
                : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.01]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-widest text-[#B45309] font-semibold">
                Element: Fire · Sun & Mars
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center">
                <Flame className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-2xl font-serif font-semibold text-[#0F172A] mt-3">
              Pitta Constitution
            </h3>
            <p className="text-xs text-[#526071] mt-2 leading-relaxed">
              Governs metabolic heat, enzyme conversion, sharp intellectual discernment, and liver vitality. High solar and martial aspects amplify internal fire, necessitating cooling routines and release of perfectionism.
            </p>
            <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 text-[11px] text-[#A87F32] font-medium flex items-center gap-1.5">
              <span>Circadian Zenith: 10:00 – 14:00 (Solar Peak)</span>
            </div>
          </div>

          {/* Vata (Air & Nervous Transmission) */}
          <div
            onClick={() => onOpenDosha?.('vata')}
            role="link" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenDosha?.("vata"); } }}
            className={`p-7 rounded-3xl border transition-all duration-300 transform cursor-pointer active:scale-95 ${
              activeHumor === 'vata'
                ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/30 scale-[1.02] shadow-md'
                : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.01]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-widest text-[#8E7CC3] font-semibold">
                Element: Air · Mercury & Saturn
              </span>
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-[#8E7CC3] flex items-center justify-center">
                <Wind className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-2xl font-serif font-semibold text-[#0F172A] mt-3">
              Vata Constitution
            </h3>
            <p className="text-xs text-[#526071] mt-2 leading-relaxed">
              Governs sensory communication, rapid nervous firing, respiration, and cellular movement. Variable planetary transits induce dry fatigue and restless sleep, resolved through rhythmic warmth and oiling.
            </p>
            <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 text-[11px] text-[#8E7CC3] font-medium flex items-center gap-1.5">
              <span>Circadian Vulnerability: 02:00 – 06:00 (Nocturnal Shift)</span>
            </div>
          </div>

        </div>

        {/* The 12 Bhavas of Vitality Overview */}
        <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-10 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E8E2D8]/60">
            <div>
              <span className="text-xs font-mono uppercase tracking-widest text-[#C59B4B] font-semibold">
                Iatromathematical Houses of the Body
              </span>
              <h3 className="text-2xl font-serif font-bold text-[#0F172A] mt-1">
                The 4 Vitality Gateways
              </h3>
            </div>
            <span className="text-xs text-[#78716C] font-mono">Parashari Shastra Canonical Model</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-6">
            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#C59B4B] font-bold">1st Bhava (Lagna)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Vital Constitution</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                The physical vessel, congenital vitality, primal temperament, and neurological orientation to external stimuli.
              </p>
            </div>

            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#C59B4B] font-bold">6th Bhava (Roga)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Daily Disciplines</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                Digestive rhythms, cellular immunity, friction with routine, and the management of acute physiological stress.
              </p>
            </div>

            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#C59B4B] font-bold">8th Bhava (Ayur)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Somatic Regeneration</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                Endocrine longevity, deep cellular repair, psychological thresholds, and the transmutative release of deep exhaustion.
              </p>
            </div>

            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#C59B4B] font-bold">12th Bhava (Moksha)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Restorative Haven</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                Sleep architecture, involuntary nervous restoration, solitary retreat, and subconscious decompression.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/*
        SECTION 3: HERMETIC CARTOMANCY & DECANATE SYNTHESIS (#cartomancy)
        (Rest of the component remains unchanged)
      */}
      <section
        id="cartomancy"
        className="scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 border-t border-[#E8E2D8] pt-24"
      >
        <div className="text-center max-w-4xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF3E3] border border-[#EBDAB5] text-xs font-mono text-[#7A5B20] mb-4">
            <Layers className="w-3.5 h-3.5 text-[#C59B4B]" />
            <span>HERMETIC DECANATE ARCANA</span>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-serif font-light text-[#0F172A] tracking-tight"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            Cartomancy for Somatic Reflection
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#526071] leading-relaxed">
            Navigating physical health through symbolic cartomancy anchored in Tarot decanates (10° zodiac spans) and hermetic planetary rulers. Each card corresponds to specific natal degree zones, offering archetypal somatic counsel and metaphorical patterns.
          </p>
        </div>

        {/* Decanate Card Selector */}
        <div className="flex flex-wrap items-center justify-center gap-3 mb-10">
          {cartomancyDeck.map((card, idx) => (
            <button
              key={idx}
              onClick={() => setActiveCardIndex(idx)}
              className={`px-5 py-2.5 rounded-xl text-xs font-medium transition-all duration-300 transform cursor-pointer active:scale-95 ${
                activeCardIndex === idx
                  ? 'bg-[#FAF3E3] text-[#0F172A] font-bold scale-105 shadow-md border border-[#C59B4B] ring-2 ring-[#C59B4B]/30'
                  : 'bg-white text-[#64748B] hover:text-[#0F172A] hover:bg-[#FCFBF9] hover:scale-102 border border-[#E8E2D8]'
              }`}
            >
              {card.card.split('(')[0].trim()}
            </button>
          ))}
        </div>

        {/* Active Card Display */}
        <div className="bg-white rounded-3xl border border-[#E8E2D8] p-8 sm:p-12 shadow-xs">
          <div className="flex flex-col sm:flex-row items-start gap-6 pb-6 border-b border-[#E8E2D8]/60">
            <div className="w-16 h-16 rounded-2xl bg-[#FAF3E3] text-[#C59B4B] flex items-center justify-center shrink-0">
              <Sparkles className="w-8 h-8" />
            </div>
            <div className="flex-1">
              <span className="text-xs font-mono uppercase tracking-widest text-[#C59B4B] font-semibold">
                Hermetic Decanate Card
              </span>
              <h3 className="text-2xl sm:text-3xl font-serif font-bold text-[#0F172A] mt-1">
                {cartomancyDeck[activeCardIndex].card}
              </h3>
              <div className="flex flex-wrap items-center gap-4 mt-3 text-xs text-[#64748B]">
                <span className="flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[#C59B4B]" />
                  {cartomancyDeck[activeCardIndex].degreeSpan}
                </span>
                <span>·</span>
                <span>{cartomancyDeck[activeCardIndex].planetLord}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            <div className="p-5 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="text-xs font-mono uppercase tracking-widest text-[#C59B4B] font-bold block mb-2">
                Symbolic Archetype
              </span>
              <p className="text-sm font-serif font-semibold text-[#0F172A] mb-2">
                {cartomancyDeck[activeCardIndex].symbolicArchetype}
              </p>
              <p className="text-xs text-[#526071] leading-relaxed">
                {cartomancyDeck[activeCardIndex].reflection}
              </p>
            </div>

            <div className="p-5 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="text-xs font-mono uppercase tracking-widest text-[#C59B4B] font-bold block mb-2">
                Humoral Remedy
              </span>
              <p className="text-sm font-serif font-semibold text-[#0F172A] mb-2">
                {cartomancyDeck[activeCardIndex].humorVector}
              </p>
              <p className="text-xs text-[#526071] leading-relaxed">
                {cartomancyDeck[activeCardIndex].remedy}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA to Observatory Portal */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">
        <div className="bg-gradient-to-br from-[#0F172A] to-[#1E293B] rounded-3xl p-8 sm:p-12 text-center border border-[#334155]">
          <div className="max-w-2xl mx-auto">
            <Compass className="w-12 h-12 text-[#C59B4B] mx-auto mb-4" />
            <h3
              className="text-2xl sm:text-3xl font-serif font-light text-white mb-3"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
            >
              Enter the Private Observatory
            </h3>
            <p className="text-sm text-[#94A3B8] mb-6 leading-relaxed">
              Access your personal natal charts, Vimshottari Dasha forecasts, booked consultations, and practitioner notes. Requires secure authentication.
            </p>
            <MagneticButton
              onClick={onEnterObservatory}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#C59B4B] text-white rounded-xl hover:bg-[#B38A3D] transition-all duration-300 font-medium text-sm"
            >
              <span>Sign In to Portal</span>
              <ArrowRight className="w-4 h-4" />
            </MagneticButton>
          </div>
        </div>
      </section>
    </div>
  );
};