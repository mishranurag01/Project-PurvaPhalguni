import React from 'react';
import { ArrowRight, Flower2 } from 'lucide-react';
import { appHref } from '../../shared/appNavigation';

/**
 * Full-width devotional entry point. The source artwork deliberately keeps
 * its dark negative space on the left for legible copy and Lord Shri Ram on
 * the right; the entire surface is one accessible navigation target.
 */
export function RamShalakaBanner() {
  return (
    <section aria-label="Shri Ram Shalaka" className="mx-auto w-full max-w-[1600px] px-3 py-5 sm:px-6 sm:py-7 lg:px-10">
      <a
        href={appHref('/ram-shalaka')}
        aria-label="Open Shri Ram Shalaka Prashnavali"
        className="group relative isolate flex aspect-[3/1] min-h-[126px] w-full items-center overflow-hidden rounded-2xl border border-[#C59B4B]/45 bg-[#050505] shadow-[0_14px_45px_rgba(20,14,5,0.18)] transition duration-300 hover:border-[#E4BD68]/80 hover:shadow-[0_18px_55px_rgba(120,77,20,0.24)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B88A3B] sm:aspect-[3.25/1] sm:min-h-[170px] sm:rounded-3xl lg:min-h-[220px]"
      >
        <img
          src="/Shree%20Ram.webp"
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="absolute inset-0 -z-10 h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.025]"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-[1] bg-gradient-to-r from-black/25 via-black/10 to-transparent" />
        <div className="relative z-10 flex h-full w-[58%] flex-col justify-center px-4 py-3 text-left sm:w-[54%] sm:px-7 lg:w-[52%] lg:px-12">
          <span className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.18em] text-[#E9C77F] sm:mb-3 sm:text-[10px] sm:tracking-[0.24em]">
            <Flower2 className="h-3 w-3 sm:h-4 sm:w-4" aria-hidden="true" />
            A devotional reflection
          </span>
          <h2 className="font-serif text-[clamp(1.05rem,3.2vw,3.15rem)] font-semibold leading-[1.02] tracking-[0.01em] text-[#FFF2D6] drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
            श्री राम शलाका
          </h2>
          <p className="mt-1 max-w-[30rem] text-[9px] leading-snug text-[#F0E2C9] drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] sm:mt-2 sm:text-xs lg:text-sm">
            Seek a moment of stillness. Reflect upon the wisdom of the Ramcharitmanas.
          </p>
          <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full border border-[#E8C77F]/65 bg-black/55 px-2.5 py-1 text-[9px] font-medium tracking-wide text-[#FFE8B5] backdrop-blur-sm transition-colors group-hover:bg-[#8B6427]/70 sm:mt-4 sm:gap-2 sm:px-4 sm:py-2 sm:text-xs">
            Enter Prashnavali
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1 sm:h-4 sm:w-4" aria-hidden="true" />
          </span>
        </div>
        <span className="sr-only">Opens the free Shri Ram Shalaka experience.</span>
      </a>
    </section>
  );
}
