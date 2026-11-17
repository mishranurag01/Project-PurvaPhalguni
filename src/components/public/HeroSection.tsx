import { DailyAffirmation } from './DailyAffirmation';
import React from 'react';
import { WebsiteSettings } from '../../types/practice';
import { MagneticButton } from '../MagneticButton';
import { ArrowRight, Compass, Orbit } from 'lucide-react';

interface HeroSectionProps {
  settings: WebsiteSettings;
  onBookClick: () => void;
  onExploreServices: () => void;
  onAboutClick: () => void;
  reducedMotion?: boolean;
}

const backgroundStars = Array.from({ length: 76 }, (_, i) => ({
  x: ((i * 73 + 17) % 997) / 9.97,
  y: ((i * 137 + 43) % 991) / 9.91,
  delay: `${(i % 17) * -0.37}s`,
  duration: `${3 + (i % 7) * 0.7}s`,
}));
const zodiacSigns = ['♈︎', '♉︎', '♊︎', '♋︎', '♌︎', '♍︎', '♎︎', '♏︎', '♐︎', '♑︎', '♒︎', '♓︎'];

function CelestialInstrument({ reducedMotion }: { reducedMotion: boolean }) {
  const tickMarks = Array.from({ length: 60 }, (_, i) => {
    const angle = (i * 6 + 90) * Math.PI / 180;
    const major = i % 5 === 0;
    const inner = major ? 177 : 180;
    const outer = major ? 184 : 183;
    return {
      x1: 220 + Math.cos(angle) * inner,
      y1: 220 + Math.sin(angle) * inner,
      x2: 220 + Math.cos(angle) * outer,
      y2: 220 + Math.sin(angle) * outer,
    };
  });

  return (
    <div className="relative mx-auto w-full max-w-[520px] aspect-square select-none" role="img" aria-label="Rotating celestial zodiac wheel with twelve signs">
      <svg
        className={`block h-full w-full ${reducedMotion ? '' : 'animate-celestial-spin'}`}
        viewBox="0 0 440 440"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ color: '#D9B99F', ['--wheel-bg' as string]: '#090909', ['--wheel-ink' as string]: '#E7C5AC' }}
      >
        <circle cx="220" cy="220" r="200" fill="var(--wheel-bg)" />
        <g stroke="currentColor" strokeWidth=".7">
          {[195, 184, 146, 139].map(r => <circle key={r} cx="220" cy="220" r={r} />)}
          <circle cx="220" cy="220" r="104" strokeDasharray="1 5" />
          {tickMarks.map((tick, i) => <path key={i} d={`M${tick.x1.toFixed(2)} ${tick.y1.toFixed(2)} L${tick.x2.toFixed(2)} ${tick.y2.toFixed(2)}`} />)}
          {Array.from({ length: 12 }, (_, i) => {
            const angle = (i * 30 + 90) * Math.PI / 180;
            return <path key={i} d={`M${(220 + Math.cos(angle) * 146).toFixed(2)} ${(220 + Math.sin(angle) * 146).toFixed(2)} L${(220 + Math.cos(angle) * 184).toFixed(2)} ${(220 + Math.sin(angle) * 184).toFixed(2)}`} />;
          })}
        </g>
        {zodiacSigns.map((sign, i) => {
          const angle = (i * 30 - 75) * Math.PI / 180;
          return <text key={sign} x={220 + Math.cos(angle) * 165} y={227 + Math.sin(angle) * 165} textAnchor="middle" fill="var(--wheel-ink)" fontSize="22" fontFamily="Georgia,serif">{sign}</text>;
        })}
        <g stroke="var(--wheel-ink)" strokeWidth=".85">
          <path d="M220 99 L250 190 L341 220 L250 250 L220 341 L190 250 L99 220 L190 190 Z" />
          <path d="M140 140 L220 176 L300 140 L264 220 L300 300 L220 264 L140 300 L176 220 Z" />
          <circle cx="220" cy="220" r="46" fill="var(--wheel-bg)" />
          <circle cx="220" cy="220" r="38" />
          <path d="M226 192 A29 29 0 1 0 247 236 A28 28 0 0 1 226 192" fill="#a9b895" stroke="none" />
        </g>
        <g fill="#899976">
          <circle cx="176" cy="120" r="2" />
          <circle cx="316" cy="265" r="2" />
          <circle cx="140" cy="279" r="2" />
          <path d="M255 204 l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" />
        </g>
      </svg>
      <div className="pointer-events-none absolute left-1/2 top-[5%] -translate-x-1/2 whitespace-nowrap bg-[#FAF8F5] px-3 py-1 font-mono text-[10px] uppercase tracking-[.28em] text-[#8B5E38]">The celestial atlas</div>
      <div className="pointer-events-none absolute bottom-[8%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#D9A87B]/40 bg-[#090909] px-4 py-2 font-mono text-[10px] uppercase tracking-[.18em] text-[#D9C6B7]">Twelve houses · One perspective</div>
    </div>
  );
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onBookClick,
  onExploreServices,
  onAboutClick,
  reducedMotion = false
}) => (
  <section className="relative isolate overflow-hidden bg-[#090909] border-b border-[#A47A5B]/30" aria-labelledby="pp-hero-heading">
    <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
      {backgroundStars.map((star, i) => (
        <span key={i} className="absolute rounded-full bg-[#F8E8CD]" style={{
          left: `${star.x}%`, top: `${star.y}%`, width: i % 9 === 0 ? 2 : 1,
          height: i % 9 === 0 ? 2 : 1, opacity: 0.55,
          animation: reducedMotion ? undefined : `vision-star-twinkle ${star.duration} ease-in-out ${star.delay} infinite alternate`,
        }} />
      ))}
    </div>
    <style>{`@keyframes vision-star-twinkle { from { opacity: .18; transform: scale(.8); } to { opacity: .85; transform: scale(1.3); } } @keyframes pp-about-arrow-float { 0%, 100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-7px) rotate(1deg); } } @keyframes pp-about-arrow-draw { 0%, 100% { stroke-dashoffset: 0; opacity: 1; } 50% { stroke-dashoffset: 12; opacity: .72; } } .pp-about-arrow-draw { stroke-dasharray: 15 5; animation: pp-about-arrow-draw 2.8s ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .pp-about-arrow-draw { animation: none; } }`}</style>
    <div className="absolute top-0 left-0 right-0 h-px bg-[#D9A87B]/40" />
    {/* Temporary launch-period invitation: floats over the hero, not inside the header. */}
    <button
      type="button"
      onClick={onAboutClick}
      aria-label="Read about PurvaPhalguni"
      className="absolute right-5 top-3 z-30 flex flex-col items-end text-[#F4D6A7] drop-shadow-[0_2px_7px_rgba(0,0,0,.9)] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] sm:right-10 sm:top-4 xl:right-[12%] xl:top-4"
    >
      <span className="relative block -rotate-6 text-[clamp(1.6rem,2.6vw,2.8rem)] leading-none" style={{ fontFamily: '"Brooke", "Segoe Print", "Bradley Hand", cursive' }}>Read about</span>
      <svg aria-hidden="true" viewBox="0 0 210 66" className={`mt-1 h-[42px] w-[132px] sm:h-[56px] sm:w-[175px] ${reducedMotion ? '' : 'animate-[pp-about-arrow-float_2.8s_ease-in-out_infinite]'}`} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M202 55 C163 64 132 35 113 24 C89 9 56 17 23 10" className={reducedMotion ? '' : 'pp-about-arrow-draw'} />
        <path d="M41 3 L20 9 L35 24" className={reducedMotion ? '' : 'pp-about-arrow-draw'} />
        <path d="M175 37 C150 34 132 26 118 12" opacity=".6" />
      </svg>
    </button>

    <div className="w-full max-w-[1920px] mx-auto px-5 sm:px-8 lg:px-12 2xl:px-20 pt-10 pb-12 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-16">
      <div className="grid xl:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)] items-center gap-8 xl:gap-10 2xl:gap-14 text-left">
        <div className="relative z-10 min-w-0 text-left xl:-translate-y-4">
          <h1 id="pp-hero-heading" className="font-serif text-[#F8F1E7] text-[clamp(3.1rem,4.7vw,5.8rem)] leading-[.98] tracking-[-.035em] max-w-[850px]" style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}>
            <span className="block">The sky is a map.</span><em className="font-light text-[#E5B78B]">Not a verdict.</em>
          </h1>
          <p className="mt-6 text-[#C8CAD6] text-base md:text-lg leading-[1.8] max-w-[590px]">
            Between the celestial and the human lies a timeless harmony of stars, symbols, and ancient wisdom. PurvaPhalguni invites you to explore the mysteries within, where cosmic whispers inspire self-discovery, inner harmony, and the gentle art of cosmic healing.
          </p>
          <div className="flex flex-wrap gap-3 mt-9">
            <MagneticButton variant="celestial" onClick={onBookClick} reducedMotion={reducedMotion} className="px-6 py-3.5 text-sm group">
              <Compass className="w-4 h-4" /><span>Explore</span><ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </MagneticButton>
            <MagneticButton variant="celestial-outline" onClick={onExploreServices} reducedMotion={reducedMotion} className="px-6 py-3.5 text-sm border border-[#D9A87B]/60">
              <Orbit className="w-4 h-4" /><span>Services</span>
            </MagneticButton>
          </div>
          <DailyAffirmation />
        </div>
        <div className="relative min-w-0 w-full max-w-[560px] mx-auto">
          <CelestialInstrument reducedMotion={reducedMotion} />
        </div>
      </div>
    </div>
  </section>
);
