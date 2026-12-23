import React from 'react';
import { ArrowLeft, Orbit } from 'lucide-react';

interface AstrologersCornerPageProps {
  onBack: () => void;
}

/** Dedicated landing placeholder for the forthcoming planetary-pattern search experience. */
export default function AstrologersCornerPage({ onBack }: AstrologersCornerPageProps) {
  return (
    <main className="relative isolate flex flex-1 items-center justify-center overflow-hidden bg-[#080D18] px-5 py-20 text-[#F8E9D5] sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-70" style={{ backgroundImage: 'radial-gradient(1px 1px at 12% 18%, #E7C18D 98%, transparent), radial-gradient(1px 1px at 82% 24%, #FFFFFF 98%, transparent), radial-gradient(2px 2px at 64% 78%, #D9A87B 98%, transparent), radial-gradient(1px 1px at 32% 68%, #FFFFFF 98%, transparent)', backgroundSize: '100% 100%' }} />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-[32rem] w-[32rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#D9A87B]/[.07] blur-3xl" />
      <section className="relative w-full max-w-3xl text-center">
        <button type="button" onClick={onBack} className="mb-12 inline-flex items-center gap-2 rounded-lg border border-[#D9A87B]/35 px-4 py-2 text-sm text-[#E7C18D] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Observatory
        </button>
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D9A87B]/40 bg-[#D9A87B]/10 text-[#E7C18D]">
          <Orbit className="h-8 w-8" aria-hidden="true" />
        </div>
        <p className="mt-7 text-[10px] font-semibold uppercase tracking-[.28em] text-[#D9A87B]">PurvaPhalguni · Celestial Research</p>
        <h1 className="mt-3 font-serif text-4xl font-light tracking-tight sm:text-5xl">Astrologer's Corner</h1>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-[#C3C6D0] sm:text-base">
          Explore when chosen planetary combinations appeared in the past—or discover when they may align in the future.
        </p>
        <div className="mt-12 rounded-2xl border border-dashed border-[#D9A87B]/40 bg-white/[.03] px-6 py-12 sm:px-10">
          <p className="font-serif text-xl text-[#F3D5AA]">Your celestial workspace</p>
          <p className="mt-2 text-sm leading-6 text-[#AEB8C7]">The planetary combination search interface will be placed here.</p>
        </div>
      </section>
    </main>
  );
}
