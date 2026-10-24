import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Pause, Play, LockKeyhole } from 'lucide-react';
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
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const count = services.length;

  useEffect(() => {
    if (still || paused || hovered || count < 2) return;
    const timer = window.setInterval(() => setActive(index => (index + 1) % count), 1800);
    return () => window.clearInterval(timer);
  }, [still, paused, hovered, count]);

  useEffect(() => { setActive(index => count ? index % count : 0); }, [count]);
  if (!count) return null;

  const offset = (index: number) => {
    const raw = (index - active + count) % count;
    return raw > count / 2 ? raw - count : raw;
  };
  const move = (direction: number) => setActive(index => (index + direction + count) % count);

  return (
    <section aria-label="Explore six PurvaPhalguni services" className="relative overflow-hidden rounded-[2rem] bg-[#f8f5ee] py-10 text-[#25314a] sm:py-14">
      <div className="pointer-events-none absolute inset-0 opacity-60" style={{ background: 'radial-gradient(ellipse at 50% 35%, #fffdf8 0%, #eee5d5 85%)' }} />
      <header className="relative px-5 text-center">
        <p className="text-[11px] uppercase tracking-[.3em] text-[#9d793f]">A world of possibilities</p>
        <h2 className="mt-3 font-serif text-3xl sm:text-5xl">Six Paths. One Sanctuary.</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm text-[#746b5e]">Discover our disciplines through a continuously unfolding gallery.</p>
      </header>
      <div className="relative mt-9 h-[390px] overflow-hidden sm:h-[510px]" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
        {services.map((service, index) => {
          const delta = offset(index);
          const distance = Math.abs(delta);
          const focus = delta === 0;
          const motif = motifs[service.code] || motifs.C;
          const visible = distance <= 2;
          const combined = ['MA', 'MCa', 'MAC', 'M+A', 'M+C', 'M+A+C'].includes(service.code);
          const price = service.visionPricing ? visionPriceDisplay(service.visionPricing).amount : service.price;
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
              className={`absolute left-1/2 top-1/2 h-[350px] w-[225px] -translate-y-1/2 overflow-hidden rounded-[1.6rem] border border-[#c7b695] bg-[#fffdfa] text-[#263149] shadow-[0_24px_65px_rgba(87,70,40,.16)] sm:h-[455px] sm:w-[300px]`}
              aria-hidden={!visible}
            >
              <button type="button" tabIndex={focus ? 0 : -1} onClick={() => focus && service.isActive ? onBookService(service) : setActive(index)} aria-label={focus && service.isActive ? `Book ${service.name}` : `Focus ${service.name}`} className="relative flex h-full w-full flex-col items-center justify-between p-5 text-center focus-visible:outline-2 focus-visible:outline-offset-[-5px] focus-visible:outline-[#a17d42] sm:p-7">
                <div className="w-full">
                  <p className="text-[9px] uppercase tracking-[.26em] text-[#967747]">{combined ? "CURATED CONSULTATION" : motif.caption}</p>
                  <div className="mx-auto mt-5 h-px w-16 bg-[#c9a86d]/70" />
                </div>
                {combined ? (
                  <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 px-2 text-center">
                    <div className="h-px w-16 bg-[#b9975d]/60" />
                    <p className="font-serif text-2xl leading-snug text-[#28334c] sm:text-3xl">{service.name}</p>
                    <p className="text-xs leading-relaxed text-[#6b6a65]">{service.shortDesc}</p>
                    <div className="h-px w-16 bg-[#b9975d]/60" />
                  </div>
                ) : service.code === 'C' ? (
                  <div className="flex min-h-0 w-full flex-1 items-center justify-center py-3">
                    <img src="https://upload.wikimedia.org/wikipedia/commons/d/d6/RWS_Tarot_01_Magician.svg" alt="The Magician tarot card" loading="lazy" className="max-h-full max-w-full object-contain" />
                  </div>
                ) : (
                  <div aria-hidden="true" className="relative flex aspect-square w-full items-center justify-center">
                    <div className="absolute inset-5 rounded-full border border-[#b9975d]/30" />
                    <div className="relative font-serif text-6xl text-[#9b7a42] sm:text-7xl">{motif.glyph}</div>
                  </div>
                )}
                <div className="w-full">
                  {!service.isActive && <span className="mb-3 inline-flex items-center gap-1 rounded-full border border-[#d9b77c]/60 bg-black/35 px-3 py-1 text-[10px] uppercase tracking-wider"><LockKeyhole size={11}/> Coming Soon</span>}
                  {!combined && <h3 className="font-serif text-xl leading-tight sm:text-2xl">{service.name}</h3>}
                  {!combined && <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#6b6a65]">{service.shortDesc}</p>}
                  <div className="mt-4 flex items-center justify-between border-t border-[#d8b980]/35 pt-3 text-xs">
                    <span>{service.isActive ? formatVisionINR(price) : 'Under development'}</span>
                    <ArrowRight size={17} aria-hidden="true"/>
                  </div>
                </div>
              </button>
            </motion.article>
          );
        })}
      </div>
      <div className="relative mt-2 flex items-center justify-center gap-5">
        <button type="button" onClick={() => move(-1)} aria-label="Previous service" className="rounded-full border border-[#bda16d]/70 p-3 hover:bg-[#e9decb] focus-visible:outline-2 focus-visible:outline-[#f6e9d0]"><ArrowLeft size={18}/></button>
        <div className="flex gap-2" aria-label="Select service">
          {services.map((service, index) => <button key={service.id} type="button" aria-label={`Show ${service.name}`} aria-current={active === index ? 'true' : undefined} onClick={() => setActive(index)} className={`h-2 rounded-full transition-all ${active === index ? 'w-7 bg-[#e7c58b]' : 'w-2 bg-[#b5a68d]'}`}/>)}
        </div>
        <button type="button" onClick={() => move(1)} aria-label="Next service" className="rounded-full border border-[#bda16d]/70 p-3 hover:bg-[#e9decb] focus-visible:outline-2 focus-visible:outline-[#f6e9d0]"><ArrowRight size={18}/></button>
        <button type="button" onClick={() => setPaused(value => !value)} disabled={still} aria-label={paused ? 'Resume automatic carousel' : 'Pause automatic carousel'} className="rounded-full border border-[#bda16d]/70 p-3 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#f6e9d0]">{paused ? <Play size={18}/> : <Pause size={18}/>}</button>
      </div>
    </section>
  );
};
