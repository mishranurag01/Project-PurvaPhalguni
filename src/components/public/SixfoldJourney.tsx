import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Pause, Play, Sparkles } from 'lucide-react';

const chapters = [
  { code: 'C', title: 'Cartomancy', subtitle: 'A question becomes a symbol', symbols: ['✦'], kind: 'cards' },
  { code: 'A', title: 'Astrology', subtitle: 'A symbol becomes a constellation', symbols: ['☉'], kind: 'stars' },
  { code: 'M', title: 'Medicine', subtitle: 'A constellation becomes a living leaf', symbols: ['❧'], kind: 'herbs' },
  { code: 'MA', title: 'Medicine + Astrology', subtitle: 'The celestial and botanical worlds meet', symbols: ['❧','☉'], kind: 'union' },
  { code: 'MCa', title: 'Medicine + Cartomancy', subtitle: 'The botanical and symbolic worlds meet', symbols: ['❧','✦'], kind: 'union' },
  { code: 'MAC', title: 'The Complete Experience', subtitle: 'Three disciplines, one constellation', symbols: ['✦','☉','❧'], kind: 'union' }
] as const;

const STAGE_MS = 2000;
export const SixfoldJourney: React.FC<{ reducedMotion?: boolean }> = ({ reducedMotion = false }) => {
  const systemReduced = useReducedMotion();
  const still = reducedMotion || !!systemReduced;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || still) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % chapters.length), STAGE_MS);
    return () => window.clearInterval(timer);
  }, [paused, still]);
  const chapter = chapters[index];
  const select = (i: number) => { setIndex(i); setPaused(true); };
  return (
    <section aria-label="The Sixfold Journey: six PurvaPhalguni services" className="relative isolate overflow-hidden rounded-[2rem] border border-[#B9914D]/40 bg-[#0E1118] text-[#F8EDDA] shadow-[0_25px_70px_rgba(13,17,24,.22)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-60" style={{background:'radial-gradient(ellipse at 50% 45%, #47371F 0%, #141720 45%, #0E1118 85%)'}}/>
      <div className="relative flex min-h-[440px] flex-col items-center justify-between px-5 py-9 sm:min-h-[520px] sm:py-12">
        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[.32em] text-[#DCC08B]">PurvaPhalguni presents</p>
          <h2 className="mt-3 font-serif text-2xl sm:text-3xl">The Sixfold Journey</h2>
          <p className="mt-2 text-xs text-[#D5C6A8]">12 seconds · six transformations · continuous loop</p>
        </div>
        <div className="relative my-7 flex h-52 w-52 items-center justify-center sm:h-64 sm:w-64" aria-hidden="true">
          <motion.div className="absolute inset-2 rounded-full border border-[#BD9657]/45" animate={still?{}:{rotate:360}} transition={{duration:48,repeat:Infinity,ease:'linear'}}/>
          <motion.div className="absolute inset-7 rounded-full border border-dashed border-[#D8B77A]/40" animate={still?{}:{rotate:-360}} transition={{duration:36,repeat:Infinity,ease:'linear'}}/>
          {Array.from({length:12},(_,i)=> <span key={i} className="absolute left-1/2 top-1/2 h-1 w-1 rounded-full bg-[#E8C995]" style={{transform:`rotate(${i*30}deg) translateY(-112px)`}}/>)}
          <AnimatePresence mode="wait">
            <motion.div key={chapter.code} initial={still?false:{opacity:0,scale:.65,rotate:-25,filter:'blur(9px)'}} animate={{opacity:1,scale:1,rotate:0,filter:'blur(0px)'}} exit={still?undefined:{opacity:0,scale:1.3,rotate:25,filter:'blur(9px)'}} transition={{duration:still?0:.48,ease:[.22,1,.36,1]}} className="absolute inset-10 flex items-center justify-center rounded-[2.4rem] border border-[#D7B67A]/65 bg-[#1D2028]/85 shadow-[0_0_65px_rgba(201,155,82,.18)]">
              <div className="flex items-center justify-center gap-1 text-5xl sm:text-6xl text-[#F1D6A1] drop-shadow-[0_0_22px_rgba(219,171,93,.35)]">
                {chapter.symbols.map((symbol,i)=><motion.span key={symbol+i} initial={still?false:{y:18,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:still?0:i*.11}}>{symbol}</motion.span>)}
              </div>
            </motion.div>
          </AnimatePresence>
          <Sparkles className="absolute -right-2 top-7 h-5 w-5 text-[#D9B574]" />
        </div>
        <div className="min-h-24 text-center" aria-live={paused?'polite':'off'}>
          <AnimatePresence mode="wait">
            <motion.div key={chapter.code} initial={still?false:{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={still?undefined:{opacity:0,y:-12}} transition={{duration:still?0:.35}}>
              <p className="text-[10px] tracking-[.28em] text-[#D4AE6D]">CHAPTER {String(index+1).padStart(2,'0')} / 06</p>
              <h3 className="mt-2 font-serif text-2xl sm:text-3xl">{chapter.title}</h3>
              <p className="mt-1 text-xs text-[#D7C6AA]">{chapter.subtitle}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="mt-5 flex flex-col items-center gap-4">
          <div className="flex gap-2" aria-label="Select animation chapter">
            {chapters.map((item,i)=><button key={item.code} type="button" aria-label={`Show ${item.title}`} aria-current={index===i?'step':undefined} onClick={()=>select(i)} className={`h-2.5 rounded-full transition-all duration-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F8EDDA] ${index===i?'w-9 bg-[#E0BB7B]':'w-2.5 bg-[#73624A] hover:bg-[#B9914D]'}`}/>)}
          </div>
          <button type="button" onClick={()=>setPaused(p=>!p)} disabled={still} className="flex items-center gap-2 rounded-full border border-[#9B7A4A]/60 px-4 py-2 text-xs text-[#E7D2AE] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F8EDDA] disabled:opacity-50">
            {paused?<Play size={14}/>:<Pause size={14}/>} {still?'Motion reduced':paused?'Resume journey':'Pause journey'}
          </button>
        </div>
      </div>
    </section>
  );
};
