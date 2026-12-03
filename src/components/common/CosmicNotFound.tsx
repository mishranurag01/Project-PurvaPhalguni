import React from 'react';
export function CosmicNotFound({ onReturnHome }: { onReturnHome(): void }) {
  return <main className="relative z-10 flex min-h-screen items-center justify-center bg-[#080F26] px-6 text-center text-[#F5E8CD]">
    <section className="max-w-lg rounded-3xl border border-[#C59B4B]/40 p-8 sm:p-12">
      <span aria-hidden="true" className="text-5xl text-[#C59B4B]">✧</span>
      <p className="mt-6 text-sm tracking-[0.3em]">404 · PURVAPHALGUNI</p>
      <h1 className="mt-4 font-serif text-3xl sm:text-4xl">Lost among the stars</h1>
      <p className="mt-5 leading-relaxed">This page is beyond our constellation. Return to the sanctuary to continue your journey.</p>
      <button onClick={onReturnHome} className="mt-8 rounded-full bg-[#F5E8CD] px-6 py-3 font-semibold text-[#080F26] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C59B4B]">Return to the sanctuary</button>
    </section>
  </main>;
}
