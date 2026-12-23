import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { appHref } from '../../shared/appNavigation';
import { createPortal } from 'react-dom';

let kundaliModule: ReturnType<typeof importKundali> | null = null;
let dashaModule: ReturnType<typeof importDasha> | null = null;
let dailyModule: ReturnType<typeof importDailyAstrology> | null = null;

function importKundali() {
  return import('../InteractiveKundali').then(module => ({ default: module.InteractiveKundali }));
}

function importDasha() {
  return import('../DashaTransitTimeline').then(module => ({ default: module.DashaTransitTimeline }));
}

function importDailyAstrology() {
  return import('./DailyAstrologySections');
}

const loadKundali = () => kundaliModule ??= importKundali();
const loadDasha = () => dashaModule ??= importDasha();
const loadDailyAstrology = () => dailyModule ??= importDailyAstrology();
const InteractiveKundali = lazy(loadKundali);
const DashaTransitTimeline = lazy(loadDasha);
const DailyAstrologySections = lazy(loadDailyAstrology);
import { LocationSelector } from './LocationSelector';
import { ChartStatusDisplay } from './ChartStatusDisplay';
import { generateCurrentSkyChart, type ChartResult, type ChartError } from '../../services/currentSkyChartService';
import { getBrowserLocation, type LocationResult } from '../../services/locationService';
import { tarotReflection } from '../../utils/tarotReflection';
import { getTarotCard } from '../../utils/tarotDeck';
import { scheduleBackgroundTask } from '../../utils/backgroundTaskScheduler';
import { useOffscreenAnimationPause } from '../../hooks/useOffscreenAnimationPause';
import {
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
  AlertCircle,
  MapPin
} from 'lucide-react';

interface ObservatorySystemSectionProps {
  onOpenRamShalaka: () => void;
  reducedMotion?: boolean;
  onOpenDosha?: (dosha: 'kapha' | 'pitta' | 'vata') => void;
}

/** Mirrors the loaded Kundali layout; only calculated values remain placeholders. */
function ObservatoryChartSkeleton({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const pulse = reducedMotion ? '' : 'animate-pulse';
  const names = ['Ascendant', 'Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
  const value = <span aria-hidden="true" className={`inline-block h-3 w-24 max-w-full align-middle rounded bg-[#EDE8DE] ${pulse}`} />;
  return (
    <div role="status" aria-label="Preparing the current sky chart" aria-live="polite" className="space-y-6">
      <div className="rounded-2xl border border-[#E8E2D8] bg-white p-3 sm:p-5 lg:p-7 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E8E2D8]/60">
          <div><p className="text-xs uppercase tracking-wider text-[#7A5B20] font-semibold">Rasi Kundali (D1) · Parashari Sidereal (Lahiri)</p><h3 className="text-xl sm:text-2xl font-serif text-[#0F172A] mt-0.5">North Indian Diamond Chart</h3></div>
          <div className="flex flex-wrap gap-2 text-xs text-[#64748B]"><span className="rounded-lg border p-2">D1 Rasi</span><span className="rounded-lg border p-2">D9 Navamsa</span><span className="rounded-lg border p-2">D6 Shashthamsha</span><span className="rounded-lg border p-2">North Diamond</span><span className="rounded-lg border p-2">South Square</span></div>
        </div>
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-x-10 lg:gap-y-5 items-start">
          <div className="min-w-0 flex flex-col items-center justify-start lg:col-start-1 lg:row-start-1">
            <div className="w-full max-w-[500px] aspect-square relative select-none mx-auto">
              <svg viewBox="0 0 400 400" className="w-full h-full" aria-hidden="true">
                <rect x="10" y="10" width="380" height="380" fill="#FCFBF9" stroke="#C59B4B" strokeWidth="1.5" />
                <line x1="10" y1="10" x2="390" y2="390" stroke="#C59B4B" strokeWidth="1.25" opacity=".8" />
                <line x1="390" y1="10" x2="10" y2="390" stroke="#C59B4B" strokeWidth="1.25" opacity=".8" />
                <polygon points="200,10 390,200 200,390 10,200" fill="none" stroke="#C59B4B" strokeWidth="1.25" opacity=".85" />
              </svg>
            </div>
          </div>
          <div className="min-w-0 w-full lg:col-start-1 lg:row-start-2">
            <h5 className="font-medium text-[#0F172A] mb-3">Current Planet Highlights</h5>
            <div className="space-y-4">
              {['Moon (Chandra)', 'Sun (Surya)'].map(name => (
                <div key={name} className="rounded-xl border border-[#E8E2D8] bg-[#FCFBF9] p-4">
                  <h6 className="text-sm font-bold text-[#7A5B20] mb-1">{name}</h6>
                  <div className="text-xs text-[#526071] space-y-2">
                    {['Sign', 'Degree', 'Nakshatra'].map(label => <p key={label}><strong className="text-[#0F172A]">{label}:</strong> {value}</p>)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="min-w-0 w-full space-y-6 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            <div><h5 className="font-medium text-[#0F172A] mb-3">Planetary Positions</h5>
              <div className="space-y-3 text-sm text-[#526071]">{names.map(name => <div key={name} className="flex items-center gap-3"><span className="w-3 h-3 shrink-0 rounded-full bg-[#C59B4B]" /><span><strong>{name}</strong> in {value}</span></div>)}</div>
            </div>
            <div className="rounded-lg border border-[#E8E2D8] bg-[#FAF8F5] p-4"><h4 className="font-semibold text-[#0F172A]">House 1 · Bhava</h4><div className={`mt-3 h-3 w-3/4 rounded bg-[#EDE8DE] ${pulse}`} /></div>
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-[#E8E2D8] bg-white p-5 sm:p-7">
        <h3 className="font-serif text-xl text-[#0F172A]">Vimshottari Dasha Progression</h3>
        <p className="mt-2 text-sm text-[#526071]">Current Mahadasha: {value}</p>
        <p className="mt-2 text-xs text-[#64748B]">Further details available after calculation</p>
      </div>
    </div>
  );
}

export const ObservatorySystemSection: React.FC<ObservatorySystemSectionProps> = ({
  onOpenRamShalaka,
  reducedMotion = false,
  onOpenDosha
}) => {
  const medicalAnimationRef = useRef<HTMLElement>(null);
  const observatoryRef = useRef<HTMLElement>(null);
  const dailyRef = useRef<HTMLDivElement>(null);
  const chartRequestId = useRef(0);
  const initialChartStarted = useRef(false);
  const mountedRef = useRef(true);
  const [observatoryActive, setObservatoryActive] = useState(false);
  const [dailyActive, setDailyActive] = useState(false);
  const [dailyModuleReady, setDailyModuleReady] = useState(false);
  const [locationDecision, setLocationDecision] = useState<{
    complete: boolean;
    location?: LocationResult;
  }>({ complete: false });

  // Current Sky Chart State
  const [chartState, setChartState] = useState<{
    loading: boolean;
    error: ChartError | null;
    result: ChartResult | null;
  }>({ loading: true, error: null, result: null });

  const [showLocationSelector, setShowLocationSelector] = useState(false);
  const [showLocationPermission, setShowLocationPermission] = useState(false);
  const [locationPermissionState, setLocationPermissionState] = useState<'prompt' | 'denied' | 'unavailable'>('prompt');
  const [requestingLocation, setRequestingLocation] = useState(false);

  useOffscreenAnimationPause(medicalAnimationRef, reducedMotion);
  useOffscreenAnimationPause(observatoryRef, reducedMotion);

  const activateObservatory = useCallback(() => {
    setObservatoryActive(true);
    // A visible or explicitly requested Observatory outranks queued background work.
    void Promise.allSettled([loadKundali(), loadDasha()]);
  }, []);
  const activateDaily = useCallback(() => {
    setDailyActive(true);
    activateObservatory();
    void loadDailyAstrology().then(() => {
      if (mountedRef.current) setDailyModuleReady(true);
    }).catch(() => undefined);
  }, [activateObservatory]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Invalidate any location/JHora work that cannot itself be aborted.
      chartRequestId.current += 1;
    };
  }, []);

  // Traditional four-hour dosha windows, interpreted in the visitor's local time.
  // The classical source establishes the sequence; clock boundaries are conventional.
  const currentDosha = (): 'kapha' | 'pitta' | 'vata' => {
    const hour = new Date().getHours();
    if ((hour >= 6 && hour < 10) || (hour >= 18 && hour < 22)) return 'kapha';
    if ((hour >= 10 && hour < 14) || hour >= 22 || hour < 2) return 'pitta';
    return 'vata';
  };
  const [activeHumor, setActiveHumor] = useState<'kapha' | 'pitta' | 'vata' | null>(null);
  useEffect(() => {
    const refresh = () => setActiveHumor(currentDosha());
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  // Shared daily card: deterministic by India calendar day beginning at 04:00 IST.
  const dailyCardIndex = () => {
    const day = Math.floor((Date.now() + 330 * 60_000 - 4 * 3_600_000) / 86_400_000);
    // Hash the IST day to give each of the 78 cards a fair chance, including repeats.
    // A shared daily draw: independent of visitor and stable until the next reset.
    let hash = 2166136261;
    for (const char of `purvaphalguni-tarot-${day}`) {
      hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x7feb352d);
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 0x846ca68b);
    hash ^= hash >>> 16;
    return (hash >>> 0) % 78;
  };
  const [cardIndex, setCardIndex] = useState(dailyCardIndex);
  const dailyReversed = () => {
    const day = Math.floor((Date.now() + 330 * 60_000 - 4 * 3_600_000) / 86_400_000);
    let hash = 2166136261;
    for (const char of `purvaphalguni-orientation-${day}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x7feb352d);
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 0x846ca68b);
    hash ^= hash >>> 16;
    return (hash >>> 0) % 2 === 1;
  };
  const [reversed, setReversed] = useState(dailyReversed);
  useEffect(() => {
    const refresh = () => { setCardIndex(dailyCardIndex()); setReversed(dailyReversed()); };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, []);
  const suitThemes = [
    { theme: 'Creativity · courage · initiative', meaning: 'Reflect on what inspires action and where your energy deserves attention.' },
    { theme: 'Emotion · connection · intuition', meaning: 'Notice your feelings, relationships, and need for emotional space.' },
    { theme: 'Thought · clarity · decisions', meaning: 'Consider the stories you tell yourself and the choices requiring discernment.' },
    { theme: 'Grounding · resources · routine', meaning: 'Focus on practical priorities, stability, and sustainable daily habits.' }
  ];
  const majorThemes = [
    'Beginnings · openness', 'Agency · skill', 'Intuition · mystery', 'Nurture · abundance',
    'Structure · leadership', 'Learning · tradition', 'Values · connection', 'Direction · resolve',
    'Courage · compassion', 'Solitude · insight', 'Change · cycles', 'Balance · accountability',
    'Perspective · surrender', 'Transition · renewal', 'Moderation · harmony', 'Attachment · awareness',
    'Disruption · truth', 'Hope · inspiration', 'Uncertainty · dreams', 'Joy · illumination',
    'Reflection · awakening', 'Completion · integration'
  ];
  const isMajor = cardIndex < 22;
  const suitIndex = isMajor ? 0 : Math.floor((cardIndex - 22) / 14);
  const rankIndex = isMajor ? 0 : (cardIndex - 22) % 14;
  const dailyCard = getTarotCard(cardIndex);
  const cardName = dailyCard.name;
  const tarotImage = dailyCard.imagePath;
  const cardThemes = isMajor ? majorThemes[cardIndex] : suitThemes[suitIndex].theme;
  const cardMeaning = tarotReflection(cardIndex, reversed);

  const loadCurrentSkyChart = useCallback(async (preferredLocation?: LocationResult) => {
    const requestId = ++chartRequestId.current;
    let locationResolved = false;
    setChartState({ loading: true, error: null, result: null });
    setLocationDecision(preferredLocation
      ? { complete: true, location: preferredLocation }
      : { complete: false });

    try {
      const result = await generateCurrentSkyChart(
        preferredLocation
          ? {
              preferredLocation,
              skipBrowserLocation: true,
              skipIPLocation: true,
              onLocationResolved: location => {
                locationResolved = true;
                if (requestId === chartRequestId.current) setLocationDecision({ complete: true, location });
              },
            }
          : {
              onLocationResolved: location => {
                locationResolved = true;
                if (requestId === chartRequestId.current) setLocationDecision({ complete: true, location });
              },
            }
      );
      if (requestId !== chartRequestId.current) return;
      setChartState({ loading: false, error: null, result });
    } catch (error: any) {
      if (requestId !== chartRequestId.current) return;
      if (!locationResolved) setLocationDecision({ complete: true });
      setChartState({ loading: false, error, result: null });
    }
  }, []);

  // Keep code warm without allowing imports to trigger location or API work.
  // Loading one chunk at a time avoids a burst of competing background requests.
  useEffect(() => {
    let disposed = false;
    const cancel = scheduleBackgroundTask(async isCancelled => {
      await loadKundali().catch(() => undefined);
      if (disposed || isCancelled()) return;
      await loadDasha().catch(() => undefined);
      if (disposed || isCancelled()) return;
      await loadDailyAstrology().then(() => {
        if (!disposed && !isCancelled() && mountedRef.current) setDailyModuleReady(true);
      }).catch(() => undefined);
    });
    return () => { disposed = true; cancel(); };
  }, []);

  // Prepare the Observatory and daily astrology even when the visitor never scrolls.
  // Intersection observers below retain immediate activation for visitors who arrive sooner.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      activateDaily(); // Also activates the Observatory; location resolution gates Panchang requests.
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [activateDaily]);

  useEffect(() => {
    const activateFromHash = () => {
      let section = '';
      try { section = decodeURIComponent(window.location.hash.slice(1)); }
      catch { section = window.location.hash.slice(1); }
      if (section === 'observatory') activateObservatory();
      if (section === 'daily-astrology') activateDaily();
    };
    activateFromHash();
    window.addEventListener('hashchange', activateFromHash);
    return () => window.removeEventListener('hashchange', activateFromHash);
  }, [activateDaily, activateObservatory]);

  useEffect(() => {
    const target = observatoryRef.current;
    if (!target || observatoryActive) return;
    if (!('IntersectionObserver' in window)) { activateObservatory(); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        activateObservatory();
        observer.disconnect();
      }
    }, { rootMargin: `${window.innerHeight}px 0px`, threshold: 0 });
    observer.observe(target);
    return () => observer.disconnect();
  }, [activateObservatory, observatoryActive]);

  useEffect(() => {
    const target = dailyRef.current;
    if (!target || dailyActive) return;
    if (!('IntersectionObserver' in window)) { activateDaily(); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        activateDaily();
        observer.disconnect();
      }
    }, { rootMargin: `${window.innerHeight}px 0px`, threshold: 0 });
    observer.observe(target);
    return () => observer.disconnect();
  }, [activateDaily, dailyActive]);

  useEffect(() => {
    if (observatoryActive && !initialChartStarted.current) {
      initialChartStarted.current = true;
      void loadCurrentSkyChart();
    }
  }, [loadCurrentSkyChart, observatoryActive]);

  // Handle location change
  const handleLocationChange = (location: LocationResult) => {
    activateObservatory();
    // Honor the visitor's explicit city selection instead of resolving location again.
    void loadCurrentSkyChart(location);
  };

  // Handle chart refresh
  const handleRefresh = () => {
    activateObservatory();
    // Refresh the same selected location instead of silently switching back to
    // browser/IP detection after a visitor has chosen a city.
    void loadCurrentSkyChart(chartState.result?.location);
  };

  // Permission APIs vary by browser. Never pretend a site dialog can bypass
  // a browser-level block: only the browser can grant access.
  const handleLocationRetry = async () => {
    activateObservatory();
    if (chartState.error?.type !== 'location') { handleRefresh(); return; }
    try {
      if (!navigator.geolocation || !window.isSecureContext) {
        setLocationPermissionState('unavailable'); setShowLocationPermission(true); return;
      }
      if (navigator.permissions?.query) {
        const status = await navigator.permissions.query({ name: 'geolocation' });
        if (status.state === 'granted') { handleRefresh(); return; }
        setLocationPermissionState(status.state === 'denied' ? 'denied' : 'prompt');
      } else {
        setLocationPermissionState('prompt');
      }
    } catch { setLocationPermissionState('prompt'); }
    setShowLocationPermission(true);
  };

  const requestLocationFromDialog = async () => {
    if (requestingLocation) return;
    setRequestingLocation(true);
    try {
      // Trigger the native permission request from an explicit user action.
      const location = await getBrowserLocation();
      setShowLocationPermission(false);
      await loadCurrentSkyChart(location);
    } catch {
      setLocationPermissionState('denied');
    } finally { setRequestingLocation(false); }
  };

  return (
    <div className="space-y-6 py-12">
      {/*
        SECTION 1: MEDICAL ASTROLOGY & IATROMATHEMATICS (#medical-astrology)
      */}
      <section
        ref={medicalAnimationRef}
        id="medical-astrology"
        className="pp-animation-owner scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 border-t border-[#E8E2D8] mt-4! sm:mt-6! pt-8 sm:pt-10"
      >
        <div className="text-center max-w-4xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF3E3] border border-[#EBDAB5] text-xs font-mono text-[#7A5B20] mb-4">
            <HeartPulse className="w-3.5 h-3.5 text-[#7A5B20]" />
            <span>CLASSICAL IATROMATHEMATICAL ARCHITECTURE</span>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-serif font-light text-[#0F172A] tracking-tight"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            Ayurveda &amp; <em className="text-[#A66C4E]">Humoral Rhythm</em>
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
            className={`relative isolate pt-10 px-7 pb-7 rounded-3xl border transition-all duration-300 transform cursor-pointer active:scale-95 ${
              activeHumor === 'kapha'
                ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/30 scale-[1.02] shadow-md'
                : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.01]'
            }`}
          >
            {activeHumor === 'kapha' && <div aria-hidden="true" className={`pointer-events-none absolute -inset-1 -z-10 rounded-[1.7rem] bg-[#C59B4B]/20 blur-xl ${reducedMotion ? '' : 'motion-safe:animate-pulse'}`} />}
            <div className="absolute inset-x-7 top-2 h-5 flex items-center justify-center" aria-live="off">
              {activeHumor === 'kapha' && <span className="rounded-full bg-[#C59B4B]/15 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B4D18]">KAPHA KAAL</span>}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-widest text-[#15803D] font-semibold">
                Element: Water · Moon &amp; Venus
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#15803D] flex items-center justify-center">
                <Droplets className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-2xl font-serif font-semibold text-[#0F172A] mt-3">
              <span className="decoration-dotted underline underline-offset-4 decoration-current">Kapha Constitution</span><sup aria-hidden="true" className="relative -top-1 ml-0.5 text-[0.55em] leading-none">↗</sup>
            </h3>
            <p className="text-xs text-[#526071] mt-2 leading-relaxed">
              Governs structural lubrication, immune resilience, somatic groundedness, and fluid balance. Lunar tides and seasonal stagnancy call for invigorating movement, bitter aromatics, and morning sunlight.
            </p>
            <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 text-[11px] text-[#15803D] font-medium flex items-center gap-1.5">
              <span>Traditional Dosha Periods: 6–10 AM · 6–10 PM</span>
            </div>
          </div>
          {/* Pitta (Fire & Transformation) */}
          <div
            onClick={() => onOpenDosha?.('pitta')}
            role="link" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenDosha?.("pitta"); } }}
            className={`relative isolate pt-10 px-7 pb-7 rounded-3xl border transition-all duration-300 transform cursor-pointer active:scale-95 ${
              activeHumor === 'pitta'
                ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/30 scale-[1.02] shadow-md'
                : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.01]'
            }`}
          >
            {activeHumor === 'pitta' && <div aria-hidden="true" className={`pointer-events-none absolute -inset-1 -z-10 rounded-[1.7rem] bg-[#C59B4B]/20 blur-xl ${reducedMotion ? '' : 'motion-safe:animate-pulse'}`} />}
            <div className="absolute inset-x-7 top-2 h-5 flex items-center justify-center" aria-live="off">
              {activeHumor === 'pitta' && <span className="rounded-full bg-[#C59B4B]/15 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B4D18]">PITTA KAAL</span>}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-widest text-[#B45309] font-semibold">
                Element: Fire · Sun &amp; Mars
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center">
                <Flame className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-2xl font-serif font-semibold text-[#0F172A] mt-3">
              <span className="decoration-dotted underline underline-offset-4 decoration-current">Pitta Constitution</span><sup aria-hidden="true" className="relative -top-1 ml-0.5 text-[0.55em] leading-none">↗</sup>
            </h3>
            <p className="text-xs text-[#526071] mt-2 leading-relaxed">
              Governs metabolic heat, enzyme conversion, sharp intellectual discernment, and liver vitality. High solar and martial aspects amplify internal fire, necessitating cooling routines and release of perfectionism.
            </p>
            <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 text-[11px] text-[#7A5B20] font-medium flex items-center gap-1.5">
              <span>Traditional Dosha Periods: 10 AM–2 PM · 10 PM–2 AM</span>
            </div>
          </div>

          {/* Vata (Air & Nervous Transmission) */}
          <div
            onClick={() => onOpenDosha?.('vata')}
            role="link" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenDosha?.("vata"); } }}
            className={`relative isolate pt-10 px-7 pb-7 rounded-3xl border transition-all duration-300 transform cursor-pointer active:scale-95 ${
              activeHumor === 'vata'
                ? 'bg-[#FAF3E3] border-[#C59B4B] ring-2 ring-[#C59B4B]/30 scale-[1.02] shadow-md'
                : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/50 hover:scale-[1.01]'
            }`}
          >
            {activeHumor === 'vata' && <div aria-hidden="true" className={`pointer-events-none absolute -inset-1 -z-10 rounded-[1.7rem] bg-[#C59B4B]/20 blur-xl ${reducedMotion ? '' : 'motion-safe:animate-pulse'}`} />}
            <div className="absolute inset-x-7 top-2 h-5 flex items-center justify-center" aria-live="off">
              {activeHumor === 'vata' && <span className="rounded-full bg-[#C59B4B]/15 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B4D18]">VATA KAAL</span>}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-widest text-[#6D58A0] font-semibold">
                Element: Air · Mercury &amp; Saturn
              </span>
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-[#6D58A0] flex items-center justify-center">
                <Wind className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-2xl font-serif font-semibold text-[#0F172A] mt-3">
              <span className="decoration-dotted underline underline-offset-4 decoration-current">Vata Constitution</span><sup aria-hidden="true" className="relative -top-1 ml-0.5 text-[0.55em] leading-none">↗</sup>
            </h3>
            <p className="text-xs text-[#526071] mt-2 leading-relaxed">
              Governs sensory communication, rapid nervous firing, respiration, and cellular movement. Variable planetary transits induce dry fatigue and restless sleep, resolved through rhythmic warmth and oiling.
            </p>
            <div className="mt-4 pt-3 border-t border-[#E8E2D8]/60 text-[11px] text-[#6D58A0] font-medium flex items-center gap-1.5">
              <span>Traditional Dosha Periods: 2–6 AM · 2–6 PM</span>
            </div>
          </div>

        </div>
        <p className="-mt-8 mb-12 text-center text-xs leading-relaxed text-[#5F6F83]">Traditional sequence: अष्टाङ्गहृदय, सूत्रस्थान १/७ · Fixed four-hour periods are conventional approximations based on local clock time.</p>

        {/* The 12 Bhavas of Vitality Overview */}
        <div className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-10 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E8E2D8]/60">
            <div>
              <span className="text-xs font-mono uppercase tracking-widest text-[#7A5B20] font-semibold">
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
              <span className="font-mono text-xs text-[#7A5B20] font-bold">1st Bhava (Lagna)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Vital Constitution</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                The physical vessel, congenital vitality, primal temperament, and neurological orientation to external stimuli.
              </p>
            </div>

            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#7A5B20] font-bold">6th Bhava (Roga)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Daily Disciplines</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                Digestive rhythms, cellular immunity, friction with routine, and the management of acute physiological stress.
              </p>
            </div>

            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#7A5B20] font-bold">8th Bhava (Ayur)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Somatic Regeneration</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                Endocrine longevity, deep cellular repair, psychological thresholds, and the transmutative release of deep exhaustion.
              </p>
            </div>

            <div className="p-4 bg-[#FCFBF9] rounded-2xl border border-[#E8E2D8]">
              <span className="font-mono text-xs text-[#7A5B20] font-bold">12th Bhava (Moksha)</span>
              <h4 className="text-base font-serif font-semibold text-[#0F172A] mt-1">Restorative Haven</h4>
              <p className="text-xs text-[#526071] mt-1.5 leading-relaxed">
                Sleep architecture, involuntary nervous restoration, solitary retreat, and subconscious decompression.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/*
        SECTION 2: THE OBSERVATORY INSTRUMENT (#observatory)
      */}
      <section
        ref={observatoryRef}
        id="observatory"
        onFocusCapture={activateObservatory}
        className="pp-animation-owner scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12"
      >
        <div className="text-center max-w-4xl mx-auto mb-14">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF3E3] border border-[#EBDAB5] text-xs font-mono text-[#7A5B20] mb-4">
            <Orbit className="w-3.5 h-3.5 text-[#7A5B20]" />
            <span>SIDEREAL OBSERVATORY INSTRUMENTS</span>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-serif font-light text-[#0F172A] tracking-tight"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            The Celestial <em className="text-[#A66C4E]">Observatory</em>
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#526071] leading-relaxed">
            High-precision sidereal calculations grounded in Parashari Jyotish and the Lahiri Ephemeris. Explore real-time planetary coordinates, rising signs (Lagna), and chronobiological timing cycles.
          </p>
        </div>

        {/* Chart Status Display */}
        {chartState.result && (
          <ChartStatusDisplay
            location={chartState.result.location}
            timestamp={chartState.result.timestamp}
            localTime={chartState.result.localTime}
            onRefresh={handleRefresh}
            onChangeLocation={() => setShowLocationSelector(true)}
          />
        )}

        {/* Loading State */}
        {chartState.loading && <ObservatoryChartSkeleton reducedMotion={reducedMotion} />}

        {/* Astronaut lost-in-space state; chart errors stay distinguishable. */}
        {chartState.error && (
          <section role="alert" aria-labelledby="sky-error-title" className="relative mb-8 isolate overflow-hidden rounded-[26px] border border-[#665036] bg-[#080B13] px-5 py-8 text-center shadow-[0_20px_60px_rgba(10,12,18,.18)] sm:px-10 sm:py-10">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-80" style={{backgroundImage:'radial-gradient(1px 1px at 9% 15%, #e9d8bc 98%, transparent),radial-gradient(2px 2px at 86% 19%, #d9a87b 98%, transparent),radial-gradient(1px 1px at 72% 72%, #fff 98%, transparent),radial-gradient(1px 1px at 19% 79%, #fff 98%, transparent),radial-gradient(1px 1px at 49% 10%, #fff 98%, transparent),radial-gradient(2px 2px at 92% 87%, #d9a87b 98%, transparent),radial-gradient(1px 1px at 36% 54%, #fff 98%, transparent)',backgroundSize:'100% 100%'}} />
            <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 h-72 w-72 rounded-full bg-[#D9A87B]/[.08] blur-3xl" />
            <div className={`relative mx-auto w-44 sm:w-52 ${reducedMotion ? '' : 'animate-[skyDrift_5s_ease-in-out_infinite]'}`} aria-hidden="true">
              <svg viewBox="0 0 240 230" xmlns="http://www.w3.org/2000/svg" className="h-auto w-full drop-shadow-[0_14px_20px_rgba(0,0,0,.4)]">
                <defs><linearGradient id="lostSuit" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fffdf5"/><stop offset="1" stopColor="#c9d1dc"/></linearGradient><linearGradient id="lostVisor" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#354b5d"/><stop offset="1" stopColor="#0b1621"/></linearGradient></defs>
                <g transform="rotate(17 120 115)" stroke="#64788c" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
                  <path d="M75 103 43 86 27 103 67 133M166 103l32-17 16 17-40 30" fill="url(#lostSuit)"/>
                  <path d="M28 95 15 86 11 97 26 109M212 94l13-9 8 11-19 12" fill="#456a8b"/>
                  <path d="M13 85q-8-13 3-18 8-4 12 7 8-12 17-4 7 9-3 18l-14 11M229 85q8-13-3-18-8-4-12 7-8-12-17-4-7 9 3 18l14 11" fill="url(#lostSuit)"/>
                  <path d="M76 104q44-22 88 0l16 66q-58 38-120 0z" fill="url(#lostSuit)"/>
                  <path d="m84 167-6 26-19 11 9 14 32-11 12-30M155 167l7 26 19 11-9 14-32-11-12-30" fill="url(#lostSuit)"/>
                  <path d="m61 202-8 11q-2 11 10 13l23-8-6-18M178 202l8 11q2 11-10 13l-23-8 6-18" fill="url(#lostSuit)"/>
                  <path d="M66 140q53 22 109 0" fill="none" stroke="#456a8b" strokeWidth="12"/>
                  <rect x="110" y="139" width="24" height="21" rx="5" fill="#f8f4e9" stroke="#7890a3"/>
                  <circle cx="120" cy="74" r="63" fill="url(#lostSuit)" stroke="#6c8295" strokeWidth="5"/>
                  <ellipse cx="120" cy="75" rx="48" ry="46" fill="url(#lostVisor)" stroke="#c6cfd6" strokeWidth="5"/>
                  <path d="M93 48q16-12 33-8" fill="none" stroke="#9aafbd" strokeWidth="5" opacity=".6"/>
                </g>
                <path d="m208 22 4 8 8 4-8 4-4 8-4-8-8-4 8-4zM29 160l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="#D9A87B"/>
              </svg>
            </div>
            <div className="relative mt-2">
              <p className="text-[10px] font-semibold uppercase tracking-[.28em] text-[#D9A87B]">Houston, we need coordinates</p>
              <h3 id="sky-error-title" className="mt-3 font-serif text-[clamp(25px,5vw,38px)] leading-tight text-[#F8E9D5]">{chartState.error.type === 'location' ? 'Help our astronaut find their way.' : 'Our astronaut lost the signal.'}</h3>
              <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#B8BDC9]">{chartState.error.type === 'location' ? 'We need a location to map the sky above you. Choose a city manually, or try location access again.' : chartState.error.message}</p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {chartState.error.retryable && <button type="button" onClick={handleLocationRetry} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D9A87B]/60 bg-transparent px-5 py-3 text-sm font-semibold text-[#F2D6AE] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]"><Orbit size={17} aria-hidden="true" /> Retry signal</button>}
                {chartState.error.type === 'location' && <button type="button" onClick={() => setShowLocationSelector(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E7BF82] bg-[#D9A87B] px-5 py-3 text-sm font-semibold text-[#17120D] transition-colors hover:bg-[#F0C895] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F0C895]"><MapPin size={17} aria-hidden="true" /> Select location</button>}
              </div>
              {chartState.error.type === 'location' && <p className="mt-4 text-xs text-[#A7A9B2]">Location permission denied? Manual selection works without GPS access.</p>}
            </div>
            <style>{`@keyframes skyDrift { 0%,100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-10px) rotate(3deg); } } @media (prefers-reduced-motion: reduce) { .animate-\\[skyDrift_5s_ease-in-out_infinite\\] { animation: none !important; } }`}</style>
          </section>
        )}

        {/* Embedded Interactive Kundali & Dasha Transits */}
        {chartState.result && (
          <Suspense fallback={<ObservatoryChartSkeleton reducedMotion={reducedMotion} />}>
          <div className="space-y-8">
            <InteractiveKundali
              data={chartState.result.chart}
              reducedMotion={reducedMotion}
            />
            <DashaTransitTimeline
              data={chartState.result.chart}
              reducedMotion={reducedMotion}
            />

          </div>
          </Suspense>
        )}
      </section>

      {/* Astrologer's Corner entry point placeholder; the feature implementation is intentionally untouched. */}
      <section
        id="astrologers-corner"
        aria-labelledby="astrologers-corner-title"
        className="scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 border-t border-[#E8E2D8] pt-5"
      >
        <a
          href={appHref('/astrologers-corner')}
          aria-labelledby="astrologers-corner-title"
          className="group relative block overflow-hidden rounded-2xl border border-[#D9A87B]/45 bg-[#0C1220] px-5 py-5 shadow-sm transition-all duration-300 hover:border-[#D9A87B]/80 hover:shadow-[0_14px_38px_rgba(12,18,32,.18)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] sm:px-7 sm:py-6"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-[#D9A87B]/10 blur-3xl" />
          <div className="relative flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
              <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#D9A87B]/35 bg-[#D9A87B]/10 text-[#E7C18D]">
                <Orbit className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 id="astrologers-corner-title" className="font-serif text-2xl text-[#F8E9D5]">Astrologer's Corner</h3>
                <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[#C3C6D0]">Discover when planetary combinations have occurred—or when they will align in the future.</p>
              </div>
            </div>
            <ArrowRight className="relative h-5 w-5 shrink-0 text-[#E7C18D] transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </div>
        </a>
      </section>

      {/* Independent daily features immediately after the Observatory, before Ram Shalaka. */}
      <div ref={dailyRef} id="daily-astrology" className="scroll-mt-24" onFocusCapture={activateDaily}>
        {dailyModuleReady ? (
          <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 text-sm text-slate-600" role="status">Loading daily astrology…</div>}>
            <DailyAstrologySections
              active={dailyActive}
              location={locationDecision.location}
              locationDecisionComplete={locationDecision.complete}
            />
          </Suspense>
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-10 text-sm text-slate-600" role="status">Loading daily astrology…</div>
        )}
      </div>

      {showLocationPermission && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#03050B]/85 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !requestingLocation) setShowLocationPermission(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="location-permission-title" className="w-full max-w-md rounded-2xl border border-[#D9A87B]/50 bg-[#0C101B] p-6 text-center shadow-2xl sm:p-8" onKeyDown={event => { if (event.key === 'Escape' && !requestingLocation) setShowLocationPermission(false); }}>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#D9A87B]/40 bg-[#D9A87B]/10"><MapPin size={25} className="text-[#D9A87B]" aria-hidden="true" /></div>
            <p className="mt-5 text-[10px] uppercase tracking-[.24em] text-[#D9A87B]">Mission control</p>
            <h3 id="location-permission-title" className="mt-2 font-serif text-2xl text-[#F8E9D5]">Share your location?</h3>
            <p className="mt-3 text-sm leading-6 text-[#C3C6D0]">{locationPermissionState === 'denied' ? 'Location access is blocked. To enable it, open your browser’s site settings, allow Location for this website, then retry.' : locationPermissionState === 'unavailable' ? 'Location access is unavailable in this browser or connection. You can still select a city manually.' : 'Our astronaut needs your coordinates to calculate the sky above you. Your browser will ask for permission before sharing your location.'}</p>
            <div className="mt-6 flex flex-col gap-3">
              {locationPermissionState === 'prompt' && <button type="button" disabled={requestingLocation} onClick={requestLocationFromDialog} className="min-h-11 rounded-xl bg-[#D9A87B] px-5 py-3 text-sm font-semibold text-[#17120D] hover:bg-[#F0C895] disabled:opacity-60">{requestingLocation ? 'Requesting location…' : 'Allow location'}</button>}
              <button type="button" onClick={() => { setShowLocationPermission(false); setShowLocationSelector(true); }} className="min-h-11 rounded-xl border border-[#D9A87B]/60 px-5 py-3 text-sm font-semibold text-[#F3D5AA] hover:bg-[#D9A87B]/10">Select location manually</button>
              <button type="button" onClick={() => setShowLocationPermission(false)} className="min-h-11 px-4 py-2 text-xs text-[#AEB4C0] hover:text-white">Not now</button>
            </div>
          </section>
        </div>, document.body
      )}

      {/* Location Selector Modal */}
      {showLocationSelector && (
        <LocationSelector
          currentLocation={chartState.result?.location || null}
          onLocationChange={handleLocationChange}
          onClose={() => setShowLocationSelector(false)}
        />
      )}

      {/* Free devotional reflection, framed by the same dividers as the observatory sections. */}
      <section className="scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 border-t border-[#E8E2D8] mt-0! pt-3 pb-3">
        <button
          type="button"
          onClick={onOpenRamShalaka}
          className="group w-full flex items-center justify-between gap-4 rounded-2xl border border-[#EBDAB5] bg-white/90 px-5 py-3.5 sm:px-8 sm:py-4 text-left transition-colors hover:border-[#C59B4B] hover:bg-[#FCFBF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59B4B]"
        >
          <span className="flex min-w-0 items-center gap-4">
            <span className="shrink-0 text-2xl text-[#7A5B20]" aria-hidden="true">✿</span>
            <span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-[#7A5B20] mb-1">A moment of devotion</span>
              <span className="block font-serif text-xl sm:text-2xl text-[#0F172A]">श्री राम शलाका प्रश्नावली</span>
              <span className="block mt-1.5 text-xs sm:text-sm leading-relaxed text-[#64748B]">मन में प्रश्न रखें, एक अक्षर चुनें। · Have a question? Explore Shri Ram’s Shalaka.</span>
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-[#7A5B20] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </button>
      </section>

      {/*
        SECTION 4: HERMETIC CARTOMANCY & DECANATE SYNTHESIS (#cartomancy)
        (Rest of the component remains unchanged)
      */}
      <section
        id="cartomancy"
        className="scroll-mt-24 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 border-t border-[#E8E2D8] mt-0! pt-4 sm:pt-5"
      >
        <div className="text-center max-w-4xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF3E3] border border-[#EBDAB5] text-xs font-mono text-[#7A5B20] mb-4">
            <Layers className="w-3.5 h-3.5 text-[#7A5B20]" />
            <span>HERMETIC DECANATE ARCANA</span>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-serif font-light text-[#0F172A] tracking-tight"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            Cartomancy for <em className="text-[#A66C4E]">Somatic Reflection</em>
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#526071] leading-relaxed">
            Explore a daily Tarot archetype as a gentle prompt for reflection. Each card highlights simple themes and meanings without making claims about physical health.
          </p>
        </div>

        {/* One shared daily card, refreshed at 04:00 India Standard Time */}
        <div className="mx-auto w-full max-w-[1200px] bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-10 shadow-xs">
          <div className="flex items-center gap-5 pb-6 border-b border-[#E8E2D8]">
            <div className="w-16 h-20 rounded-2xl bg-[#FAF3E3] text-[#7A5B20] flex items-center justify-center shrink-0 border border-[#EBDAB5]">
              <Sparkles className="w-8 h-8" />
            </div>
            <div>
              <span className="text-xs font-mono uppercase tracking-widest text-[#7A5B20] font-semibold">Card of the Day</span>
              <h3 className="text-2xl sm:text-3xl font-serif font-bold text-[#0F172A] mt-1">{cardName}</h3>
              <p className="mt-1 text-xs font-semibold text-[#7A5B20]">{reversed ? 'Reversed' : 'Upright'}</p>
              <p className="mt-2 text-xs text-[#64748B]">A new card every day at 4:00 AM IST</p>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-[minmax(0,220px)_1fr] items-start gap-7">
            <figure className="mx-auto w-full max-w-[220px]">
              <div className="aspect-[5/8] overflow-hidden rounded-xl border border-[#EBDAB5] bg-[#FAF3E3] shadow-sm">
                <img key={dailyCard.index} src={tarotImage} alt={`Rider–Waite–Smith tarot illustration: ${cardName}`} loading="lazy" decoding="async" width="220" height="352" className={`h-full w-full object-contain ${reversed ? "rotate-180" : ""}`} />
              </div>
              <figcaption className="mt-2 text-center text-[11px] leading-relaxed text-[#64748B]">
                Rider–Waite–Smith · Local card collection
              </figcaption>
            </figure>
            <div className="space-y-5">
            <div>
              <h4 className="text-xs font-mono uppercase tracking-widest text-[#7A5B20] font-bold mb-2">Themes</h4>
              <p className="text-sm font-serif font-semibold text-[#0F172A]">{cardThemes}</p>
            </div>
            <div>
              <h4 className="text-xs font-mono uppercase tracking-widest text-[#7A5B20] font-bold mb-2">Meaning &amp; Reflection</h4>
              <p className="text-sm text-[#526071] leading-7">{cardMeaning}</p>
            </div>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
};
