import { appHref } from '../../shared/appNavigation';
import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import type { ServicePlan } from '../../types/practice';
import { formatVisionINR, visionPriceDisplay } from '../../utils/visionPricing';

const motifs: Record<string, { glyph: string; caption: string; gradient: string }> = {
  C: { glyph: '✦', caption: 'THE SYMBOLIC ARTS', gradient: 'from-[#3b293e] via-[#191e32] to-[#0b111b]' },
  A: { glyph: '☉', caption: 'THE CELESTIAL ARTS', gradient: 'from-[#263b52] via-[#1a2539] to-[#0b111b]' },
  M: { glyph: '❧', caption: 'THE HEALING TRADITION', gradient: 'from-[#314537] via-[#1b2c29] to-[#0b111b]' },
  MA: { glyph: '☉ ❧', caption: 'SKY & EARTH', gradient: 'from-[#4c3c37] via-[#222934] to-[#0b111b]' },
  MCa: { glyph: '✦ ❧', caption: 'SYMBOL & NATURE', gradient: 'from-[#44354c] via-[#26312d] to-[#0b111b]' },
  MAC: { glyph: '✦ ☉ ❧', caption: 'THE COMPLETE JOURNEY', gradient: 'from-[#56452e] via-[#242936] to-[#0b111b]' }
};

interface Props {
  services: ServicePlan[];
  onBookService: (service: ServicePlan) => void;
  reducedMotion?: boolean;
}

/** Portrait-card carousel inspired by the user's reference video; original CSS artwork, not a copied asset. */
export const SixfoldJourney: React.FC<Props> = ({ services, onBookService, reducedMotion = false }) => {
  const systemReduced = useReducedMotion();
  const still = reducedMotion || !!systemReduced;
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [lastInteraction, setLastInteraction] = useState(0);
  const markInteraction = () => setLastInteraction(Date.now());
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const mouseStart = useRef<{ x: number; y: number } | null>(null);
  const lastWheelAt = useRef(0);
  const count = services.length;

  useEffect(() => {
    if (still || hovered || count < 2) return;
    // Preserve the normal 1.8-second autoplay cadence, but wait at least
    // five seconds after the most recent manual interaction.
    const remaining = Math.max(0, lastInteraction + 5000 - Date.now());
    const timer = window.setTimeout(() => {
      setActive(index => (index + 1) % count);
      // Once the inactivity window has elapsed, autoplay uses its usual cadence.
    }, Math.max(1800, remaining));
    return () => window.clearTimeout(timer);
  }, [still, hovered, count, lastInteraction, active]);

  useEffect(() => { setActive(index => count ? index % count : 0); }, [count]);
  if (!count) return null;

  const offset = (index: number) => {
    const raw = (index - active + count) % count;
    return raw > count / 2 ? raw - count : raw;
  };

  const step = (direction: number) => {
    markInteraction();
    setActive(index => (index + direction + count) % count);
  };
  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    markInteraction();
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };
  const onTouchMove = () => markInteraction();
  const onTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    markInteraction();
    if (!touchStart.current) return;
    const dx = event.changedTouches[0].clientX - touchStart.current.x;
    const dy = event.changedTouches[0].clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      suppressClick.current = true;
      step(dx < 0 ? 1 : -1);
      window.setTimeout(() => { suppressClick.current = false; }, 350);
    }
  };
  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    // Desktop mouse wheels usually emit deltaY; trackpads may emit deltaX.
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const delta = horizontal ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 8 || count < 2) return;
    markInteraction();
    const now = Date.now();
    if (now - lastWheelAt.current < 500) return;
    lastWheelAt.current = now;
    step(delta > 0 ? 1 : -1);
  };
  const onMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button === 0) {
      markInteraction();
      mouseStart.current = { x: event.clientX, y: event.clientY };
    }
  };
  const onMouseMove = () => { if (mouseStart.current) markInteraction(); };
  const onMouseUp = (event: React.MouseEvent<HTMLDivElement>) => {
    markInteraction();
    if (!mouseStart.current) return;
    const dx = event.clientX - mouseStart.current.x;
    const dy = event.clientY - mouseStart.current.y;
    mouseStart.current = null;
    if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy)) {
      suppressClick.current = true;
      step(dx < 0 ? 1 : -1);
      window.setTimeout(() => { suppressClick.current = false; }, 350);
    }
  };

  return (
    <section aria-label="Explore six PurvaPhalguni services" className="relative overflow-hidden rounded-[2rem] bg-[#f8f5ee] py-10 text-[#25314a] sm:py-14">
      <div className="pointer-events-none absolute inset-0 opacity-60" style={{ background: 'radial-gradient(ellipse at 50% 35%, #fffdf8 0%, #eee5d5 85%)' }} />
      <header className="relative px-5 text-center">
        <p className="text-[11px] uppercase tracking-[.3em] text-[#9d793f]">A world of possibilities</p>
        <h2 className="mt-3 font-serif text-3xl sm:text-5xl">Six Paths. <em className="text-[#A66C4E]">One Sanctuary.</em></h2>
        <p className="mx-auto mt-3 max-w-xl text-sm text-[#746b5e]">Discover our disciplines through a continuously unfolding gallery.</p>
      </header>
      <div className="relative mt-9 h-[480px] overflow-hidden sm:h-[620px] touch-pan-y" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={markInteraction} onWheel={onWheel} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={() => { setHovered(false); mouseStart.current = null; }} onMouseEnter={() => setHovered(true)}>
        {services.map((service, index) => {
          const delta = offset(index);
          const distance = Math.abs(delta);
          const focus = delta === 0;
          const motif = motifs[service.code] || motifs.C;
          const visible = distance <= 2;
          const combined = ['MA', 'MCa', 'MAC', 'M+A', 'M+C', 'M+A+C'].includes(service.code);
          const price = service.visionPricing ? visionPriceDisplay(service.visionPricing).amount : service.price;
          const premium = service.code === 'MAC' || service.code === 'M+A+C';
          const displayName = premium ? 'Medicine, Astrology & Cartomancy' : service.name;
          return (
            <motion.article
              key={service.id}
              initial={false}
              animate={{
                x: `calc(-50% + ${delta * 77}%)`,
                scale: focus ? 1 : distance === 1 ? 0.74 : 0.61,
                opacity: visible ? (distance === 2 ? 0.55 : 1) : 0,
                filter: focus ? 'brightness(1)' : 'brightness(.93)'
              }}
              transition={still ? { duration: 0 } : { type: 'spring', stiffness: 85, damping: 21, mass: 1 }}
              style={{ zIndex: 10 - distance, pointerEvents: visible ? 'auto' : 'none' }}
              className={`absolute left-1/2 top-1/2 h-[440px] w-[265px] -translate-y-1/2 overflow-hidden rounded-[1.6rem] border ${premium ? 'border-[#b58b40] bg-gradient-to-b from-[#fff9e9] via-[#fffdfa] to-[#f4e8cc] shadow-[0_26px_75px_rgba(142,103,36,.30)]' : 'border-[#c7b695] bg-[#fffdfa] shadow-[0_24px_65px_rgba(87,70,40,.16)]'} text-[#263149] sm:h-[565px] sm:w-[365px]`}
              aria-hidden={!visible}
            >
              <button type="button" tabIndex={focus ? 0 : -1} onClick={() => { if (suppressClick.current) return; markInteraction(); focus && service.isActive ? onBookService(service) : setActive(index); }} data-service-action={focus && service.isActive ? `Book ${service.name}` : `Focus ${service.name}`} className="relative flex h-full w-full flex-col items-center justify-between p-3 text-center focus-visible:outline-2 focus-visible:outline-offset-[-5px] focus-visible:outline-[#a17d42] sm:p-4">
                <span className="sr-only">{focus && service.isActive ? "Book service: " : "Focus service: "}</span>
                <div className="w-full">
                  {!combined && service.code !== "C" && <p className="text-[9px] uppercase tracking-[.26em] text-[#7A5B20]">{motif.caption}</p>}
                  {service.code !== "C" && <div className="mx-auto mt-3 h-px w-16 bg-[#c9a86d]/70" />}
                </div>
                {combined ? (
                  <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 px-2 text-center">
                    {premium && <span className="rounded-full border border-[#bb9551] bg-[#e8d4a4]/70 px-3 py-1 text-[9px] font-semibold uppercase tracking-[.2em] text-[#77551c]">Signature · Most Premium</span>}
                    <div className="h-px w-16 bg-[#b9975d]/60" />
                    <p className={`font-serif leading-snug ${premium ? "text-2xl font-semibold text-[#86621f] sm:text-[2rem]" : "text-2xl text-[#28334c] sm:text-3xl"}`}>{displayName}</p>
                    <p className="text-xs leading-relaxed text-[#6b6a65]">{service.shortDesc}</p>
                    <div className="h-px w-16 bg-[#b9975d]/60" />
                  </div>
                ) : service.code === 'C' ? (
                  <div className="flex min-h-0 w-full flex-1 items-center justify-center py-1">
                    <img src="https://upload.wikimedia.org/wikipedia/commons/d/d6/RWS_Tarot_01_Magician.svg" alt="The Magician tarot card" loading="lazy" className="max-h-full max-w-full object-contain" />
                  </div>
                ) : service.code === 'A' || service.code === 'M' ? (
                  <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-xl bg-[#faf8f3]">
                    <span aria-hidden="true" className="absolute font-serif text-6xl text-[#9b7a42]">{motif.glyph}</span>
                    <img
                      src={appHref(service.code === 'A' ? '/astrology-stars.webp' : '/ayurveda-nirgundi.webp')}
                      alt={service.code === 'A' ? 'Star-filled celestial sky' : 'Nirgundi Patra leaves'}
                      loading="lazy"
                      className={service.code === 'A' ? 'relative h-full w-full object-cover' : 'relative h-full w-full object-contain'}
                      onError={event => { event.currentTarget.style.display = 'none'; }}
                    />
                  </div>
                ) : (
                  <div aria-hidden="true" className="relative flex aspect-square w-full items-center justify-center">
                    <div className="absolute inset-5 rounded-full border border-[#b9975d]/30" />
                    <div className="relative font-serif text-6xl text-[#9b7a42] sm:text-7xl">{motif.glyph}</div>
                  </div>
                )}
                <div className="w-full">
                  {!combined && <h3 className="font-serif text-xl leading-tight sm:text-2xl">{service.name}</h3>}
                  {!combined && service.code !== "C" && <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#6b6a65]">{service.shortDesc}</p>}
                  <div className="mt-4 flex items-center justify-between border-t border-[#d8b980]/35 pt-3 text-xs">
                    <span className="flex flex-col items-start gap-0.5">
                      <span className={`font-semibold tabular-nums tracking-tight ${premium ? 'text-[#926b29]' : 'text-[#263149]'} text-xl sm:text-2xl`}>{formatVisionINR(price)}</span>
                      {service.visionPricing && (() => {
                        const display = visionPriceDisplay(service.visionPricing);
                        const references = [
                          service.visionPricing.showOriginal && service.visionPricing.original > price ? service.visionPricing.original : null,
                          service.visionPricing.showDiscounted && service.visionPricing.discounted > price ? service.visionPricing.discounted : null
                        ].filter((amount): amount is number => amount !== null);
                        return references.length > 0 ? <span className="text-[11px] text-[#776f64]">{references.map((amount, i) => <s key={i} className="mr-2">{formatVisionINR(amount)}</s>)}{display.percentOff !== null && <span className="font-semibold text-emerald-700">{display.percentOff}% OFF</span>}</span> : null;
                      })()}
                    </span>
                    <ArrowRight size={17} aria-hidden="true"/>
                  </div>
                </div>
              </button>
              {!service.isActive && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#080c16]/55 backdrop-blur-[5px]" aria-label="Locked — coming soon">
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/25 bg-[#111827]/70 px-7 py-6 text-white shadow-[0_15px_45px_rgba(0,0,0,.35)] backdrop-blur-xl">
                    <LockKeyhole size={29} strokeWidth={1.5} aria-hidden="true" />
                    <span className="text-xs font-semibold uppercase tracking-[.25em]">Coming Soon</span>
                  </div>
                </div>
              )}
            </motion.article>
          );
        })}
      </div>

    </section>
  );
};
