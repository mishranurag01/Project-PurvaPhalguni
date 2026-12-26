import React from 'react';

interface Props {
  reducedMotion?: boolean;
}

function Shimmer({ className = '', reducedMotion = false }: { className?: string; reducedMotion?: boolean }) {
  return <span aria-hidden="true" className={`block rounded-lg bg-[#e9e3d8] ${reducedMotion ? '' : 'motion-safe:animate-pulse'} ${className}`} />;
}

/** Keeps the homepage's full scroll length and section rhythm present while its code loads. */
export function HomeBelowFoldSkeleton({ reducedMotion = false }: Props) {
  return (
    <div role="status" aria-label="Loading the rest of the PurvaPhalguni homepage" aria-live="polite" aria-busy="true" className="mx-auto w-full max-w-[1600px] space-y-10 px-3 py-10 sm:space-y-14 sm:px-6 lg:px-10">
      <span className="sr-only">Loading the Observatory, services, reviews and helpful information…</span>
      <section id="medical-astrology" aria-hidden="true" className="space-y-5 rounded-[2rem] border border-[#e8e2d8] bg-white p-5 shadow-sm sm:p-8">
        <div className="space-y-3 text-center">
          <Shimmer reducedMotion={reducedMotion} className="mx-auto h-3 w-44" />
          <Shimmer reducedMotion={reducedMotion} className="mx-auto h-9 w-72 max-w-full" />
          <Shimmer reducedMotion={reducedMotion} className="mx-auto h-4 w-full max-w-xl" />
        </div>
        <div id="observatory" className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
          <Shimmer reducedMotion={reducedMotion} className="min-h-[280px] rounded-2xl sm:min-h-[360px]" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <Shimmer reducedMotion={reducedMotion} className="min-h-[132px] rounded-2xl" />
            <Shimmer reducedMotion={reducedMotion} className="min-h-[132px] rounded-2xl" />
          </div>
        </div>
      </section>

      <section id="sixfold-journey" aria-hidden="true" className="space-y-5 rounded-[2rem] bg-[#f8f5ee] p-5 sm:p-8">
        <div className="space-y-3 text-center">
          <Shimmer reducedMotion={reducedMotion} className="mx-auto h-3 w-40" />
          <Shimmer reducedMotion={reducedMotion} className="mx-auto h-9 w-64 max-w-full" />
          <Shimmer reducedMotion={reducedMotion} className="mx-auto h-4 w-full max-w-lg" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => <Shimmer key={index} reducedMotion={reducedMotion} className="h-44 rounded-2xl sm:h-64" />)}
        </div>
      </section>

      <section id="daily-astrology" aria-hidden="true" className="space-y-5 py-4">
        <Shimmer reducedMotion={reducedMotion} className="mx-auto h-8 w-64 max-w-full" />
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="space-y-3 rounded-2xl border border-[#e8e2d8] bg-white p-5">
              <Shimmer reducedMotion={reducedMotion} className="h-12 w-12 rounded-full" />
              <Shimmer reducedMotion={reducedMotion} className="h-5 w-3/4" />
              <Shimmer reducedMotion={reducedMotion} className="h-3 w-full" />
              <Shimmer reducedMotion={reducedMotion} className="h-3 w-5/6" />
            </div>
          ))}
        </div>
      </section>

      <section id="cartomancy" aria-hidden="true" className="space-y-5 rounded-[2rem] bg-white p-5 sm:p-8">
        <Shimmer reducedMotion={reducedMotion} className="mx-auto h-8 w-56 max-w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="space-y-3 rounded-2xl border border-[#e8e2d8] p-5">
              <Shimmer reducedMotion={reducedMotion} className="h-4 w-28" />
              <Shimmer reducedMotion={reducedMotion} className="h-3 w-full" />
              <Shimmer reducedMotion={reducedMotion} className="h-3 w-5/6" />
            </div>
          ))}
        </div>
      </section>

      <section aria-hidden="true" className="space-y-4">
        <Shimmer reducedMotion={reducedMotion} className="mx-auto h-8 w-52 max-w-full" />
        {Array.from({ length: 4 }, (_, index) => <Shimmer key={index} reducedMotion={reducedMotion} className="h-14 w-full rounded-xl" />)}
      </section>
    </div>
  );
}
