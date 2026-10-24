import React, { useEffect, useState } from 'react';

const scenes = [
  { code: 'C', name: 'Cartomancy', glyph: '✦', subtitle: 'The Symbolic Path' },
  { code: 'A', name: 'Astrology', glyph: '☉', subtitle: 'The Celestial Path' },
  { code: 'M', name: 'Medicine', glyph: '❧', subtitle: 'The Ayurvedic Path' },
  { code: 'MA', name: 'Medicine + Astrology', glyph: '☉ ❧', subtitle: 'The Celestial–Ayurvedic Experience' },
  { code: 'MCa', name: 'Medicine + Cartomancy', glyph: '❧ ✦', subtitle: 'The Symbolic–Ayurvedic Experience' },
  { code: 'MAC', name: 'The Complete Experience', glyph: '✦ ☉ ❧', subtitle: 'The Sixfold Journey' }
] as const;

export const SixfoldJourney: React.FC<{ reducedMotion?: boolean }> = ({ reducedMotion = false }) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (reducedMotion || paused) return;
    const interval = window.setInterval(() => setIndex(value => (value + 1) % scenes.length), 2000);
    return () => window.clearInterval(interval);
  }, [paused, reducedMotion]);
  const scene = scenes[index];
  return <section aria-label="The six PurvaPhalguni services" className="relative overflow-hidden rounded-3xl bg-[#12151D] px-6 py-12 sm:py-16 text-center text-[#F4E7D0] border border-[#B58A48]/40">
    <div className="pointer-events-none absolute inset-0 opacity-20" style={{ background: 'radial-gradient(circle at center, #B58A48 0%, transparent 60%)' }} />
    <p className="relative text-xs uppercase tracking-[0.3em] text-[#C9A86C]">Six Paths · Three Disciplines · One Universe</p>
    <div key={scene.code} className="relative mx-auto my-8 flex h-44 w-44 items-center justify-center rounded-full border border-[#C9A86C]/60 shadow-[0_0_65px_rgba(181,138,72,0.15)] motion-safe:animate-pulse">
      <span className="text-5xl text-[#D4B67B]" aria-hidden="true">{scene.glyph}</span>
    </div>
    <h2 className="relative font-serif text-3xl sm:text-4xl">{scene.name}</h2>
    <p className="relative mt-2 text-sm text-[#D5C2A0]">{scene.subtitle}</p>
    <div className="relative mt-8 flex justify-center gap-2" aria-label="Choose a service scene">
      {scenes.map((item, i) => <button type="button" key={item.code} aria-label={'Show ' + item.name} aria-current={i === index ? 'step' : undefined} onClick={() => setIndex(i)} className={`h-2 rounded-full transition-all ${i === index ? 'w-8 bg-[#D4B67B]' : 'w-2 bg-[#756448]'}`} />)}
    </div>
    <button type="button" onClick={() => setPaused(p => !p)} className="relative mt-5 rounded-lg border border-[#B58A48]/60 px-4 py-2 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F4E7D0]">{paused ? 'Play animation' : 'Pause animation'}</button>
  </section>;
};
