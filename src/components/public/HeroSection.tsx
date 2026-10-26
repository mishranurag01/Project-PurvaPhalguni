import React from 'react';
import { WebsiteSettings } from '../../types/practice';
import { MagneticButton } from '../MagneticButton';
import { Compass, ArrowRight, Orbit } from 'lucide-react';

interface HeroSectionProps {
  settings: WebsiteSettings;
  onBookClick: () => void;
  onExploreServices: () => void;
  onReplayIntro?: () => void;
  reducedMotion?: boolean;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  settings,
  onBookClick,
  onExploreServices,
  onReplayIntro,
  reducedMotion = false
}) => {
  return (
    <section className="relative pt-14 pb-16 md:pt-20 md:pb-20 px-4 sm:px-6 lg:px-8 xl:px-12 max-w-[1440px] mx-auto overflow-hidden animate-fade-in-up">
      {/* Background subtle orbital geometry */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1100px] h-[700px] pointer-events-none opacity-35">
        <svg className="w-full h-full text-[#C59B4B] animate-celestial-spin" viewBox="0 0 400 400" fill="none">
          <circle cx="200" cy="200" r="195" stroke="currentColor" strokeWidth="0.8" strokeDasharray="3 6" />
          <circle cx="200" cy="200" r="145" stroke="currentColor" strokeWidth="0.6" />
          <circle cx="200" cy="200" r="95" stroke="currentColor" strokeWidth="0.4" strokeDasharray="2 4" />
        </svg>
      </div>

      <div className="text-center max-w-5xl xl:max-w-6xl mx-auto relative z-10">
        {/* A clear hierarchy: signature brand first, editorial promise second. */}
        <div className="mx-auto max-w-4xl">
          <div className="mb-5 flex items-center justify-center gap-4" aria-hidden="true">
            <span className="h-px w-12 sm:w-20 bg-gradient-to-r from-transparent to-[#C59B4B]/70" />
            <span className="text-[#C59B4B] text-xl">✦</span>
            <span className="h-px w-12 sm:w-20 bg-gradient-to-l from-transparent to-[#C59B4B]/70" />
          </div>
          <p className="mb-3 text-[10px] sm:text-xs uppercase tracking-[0.35em] text-[#9A763B] font-semibold">A private celestial observatory</p>
          <h2 className="font-serif text-[clamp(2.9rem,8vw,6.5rem)] leading-[0.98] font-medium tracking-[0.025em] text-[#0F172A]"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}>
            PURVA <span className="text-[#A87F32]">PHALGUNI</span>
          </h2>
          <div className="mx-auto mt-7 mb-8 h-px w-32 bg-gradient-to-r from-transparent via-[#C59B4B] to-transparent" aria-hidden="true" />
        </div>
        <h1 className="mx-auto max-w-4xl text-2xl sm:text-3xl md:text-4xl lg:text-[2.8rem] font-serif font-light leading-[1.2] tracking-tight text-[#344154]"
          style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}>
          Where celestial patterns meet the language of health and <span className="pp-gradient-text">human experience.</span>
        </h1>

        {/* 
          Main Headline — Mandated by Directive:
          "Where celestial patterns meet the language of health and <span className="pp-gradient-text">human experience.</span>"
        */}
        <h1
          className="text-3xl sm:text-5xl md:text-6xl lg:text-[4rem] font-serif font-light text-[#0F172A] tracking-tight leading-[1.12] w-full max-w-5xl mx-auto mt-6"
          style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
        >
          Where celestial patterns meet the language of health and <span className="pp-gradient-text">human experience.</span>
        </h1>

        {/* 
          Supporting Copy — Explaining:
          - medical astrology
          - astronomical symbolism
          - cartomancy
          - structured interpretation
          - reflective insight
        */}
        <p className="mt-6 text-sm sm:text-base text-[#526071] max-w-2xl mx-auto font-sans leading-relaxed">
          PURVAPHALGUNI unites sidereal astronomical precision, classical medical astrology, and hermetic cartomancy into a structured interpretive framework. Through high-fidelity ephemeris calculations and symbolic archetype synthesis, we offer reflective insight into constitutional vitality, somatic pacing, and circadian rhythm.
        </p>

        {/* 
          Primary Call to Actions — Mandated by Directive:
          Primary: "Enter the Observatory"
          Secondary: "Explore the System"
          Engineered like precision observatory instrument components.
        */}
        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          <MagneticButton
            variant="primary"
            onClick={onBookClick}
            reducedMotion={reducedMotion}
            className="group text-xs sm:text-sm py-3.5 px-6 shadow-sm hover:scale-[1.02] active:scale-[0.98]"
          >
            <Compass className="w-4 h-4 text-white" />
            <span>Enter the Observatory</span>
            <ArrowRight className="w-4 h-4 text-white transition-transform group-hover:translate-x-1" />
          </MagneticButton>

          <MagneticButton
            variant="secondary"
            onClick={onExploreServices}
            reducedMotion={reducedMotion}
            className="text-xs sm:text-sm py-3.5 px-6 hover:scale-105 active:scale-95 transition-transform border border-[#E8E2D8]"
          >
            <Orbit className="w-4 h-4 text-[#0052FF]" />
            <span>Explore the System</span>
          </MagneticButton>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[10px] sm:text-xs uppercase tracking-[0.13em] text-[#8A7659]" aria-label="Our disciplines">
          <span>Sidereal astrology</span><span className="text-[#C59B4B]" aria-hidden="true">✦</span>
          <span>Ayurvedic perspective</span><span className="text-[#C59B4B]" aria-hidden="true">✦</span>
          <span>Cartomancy</span>
        </div>
        {/* Note & Replay Intro matching user sample */}
        {onReplayIntro && (
          <div className="mt-8 text-xs text-[#526071]/70 font-sans">
            <span>Private sidereal observatory. </span>
            <button
              type="button"
              onClick={onReplayIntro}
              className="underline hover:text-[#C59B4B] transition-colors cursor-pointer bg-transparent border-0 font-inherit p-0 ml-1"
            >
              Replay introduction
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
