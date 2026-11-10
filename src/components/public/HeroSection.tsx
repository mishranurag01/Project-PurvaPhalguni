import { DailyAffirmation } from './DailyAffirmation';
import React from 'react';
import { WebsiteSettings } from '../../types/practice';
import { MagneticButton } from '../MagneticButton';
import { ArrowRight, Compass, Orbit } from 'lucide-react';

interface HeroSectionProps {
  settings: WebsiteSettings;
  onBookClick: () => void;
  onExploreServices: () => void;
  reducedMotion?: boolean;
}

const houses = Array.from({ length: 12 }, (_, i) => i);
const backgroundStars = Array.from({ length: 76 }, (_, i) => ({
  x: ((i * 73 + 17) % 997) / 9.97,
  y: ((i * 137 + 43) % 991) / 9.91,
  delay: `${(i % 17) * -0.37}s`,
  duration: `${3 + (i % 7) * 0.7}s`,
}));
const stars = [
  [80, 62], [320, 45], [363, 127], [50, 270], [335, 342], [125, 348],
  [206, 32], [378, 248], [34, 168], [285, 370], [115, 113], [288, 106],
];

function CelestialInstrument({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="relative w-full max-w-[520px] mx-auto aspect-square select-none" aria-label="Decorative illustration of a twelve-house celestial observatory instrument" role="img">
      <div className="absolute inset-[7%] rounded-full border border-[#C59B4B]/25" />
      <div className="absolute inset-[13%] rounded-full border border-[#C59B4B]/15" />
      <svg viewBox="0 0 420 420" className={`w-full h-full ${reducedMotion ? "" : "animate-celestial-spin"}`} fill="none" aria-hidden="true">
        <circle cx="210" cy="210" r="188" stroke="#D6BFA9" strokeWidth=".8" strokeDasharray="2 8" />
        <circle cx="210" cy="210" r="169" stroke="#E1B58D" strokeWidth="1.1" />
        <circle cx="210" cy="210" r="145" stroke="#D9C9AB" strokeWidth=".8" />
        <circle cx="210" cy="210" r="108" stroke="#D9C9AB" strokeWidth=".8" />
        <circle cx="210" cy="210" r="83" stroke="#E1B58D" strokeWidth=".8" strokeDasharray="2 5" />
        {houses.map(i => {
          const a = (i * Math.PI) / 6 - Math.PI / 2;
          const x1 = 210 + Math.cos(a) * 108;
          const y1 = 210 + Math.sin(a) * 108;
          const x2 = 210 + Math.cos(a) * 169;
          const y2 = 210 + Math.sin(a) * 169;
          const t = a + Math.PI / 12;
          return (
            <g key={i}>
              <path d={`M ${x1} ${y1} L ${x2} ${y2}`} stroke="#CFA27E" strokeWidth=".7" />
              <text x={210 + Math.cos(t) * 126} y={210 + Math.sin(t) * 126 + 3} textAnchor="middle" fill="#F0C49A" fontSize="10" fontFamily="Georgia,serif">{String(i + 1).padStart(2, '0')}</text>
            </g>
          );
        })}
        {stars.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1} fill="#E1B58D" opacity=".7" />)}
        <path d="M210 39V381M39 210H381" stroke="#E1B58D" strokeWidth=".6" strokeDasharray="3 8" opacity=".55" />
        <circle cx="210" cy="210" r="55" fill="#171B2D" />
        <circle cx="210" cy="210" r="48" stroke="#C59B4B" strokeWidth=".65" />
        <path d="M210 178L241 210L210 242L179 210Z" stroke="#F0C49A" strokeWidth="1" />
        <circle cx="210" cy="210" r="9" fill="#E5B78B" />
        <circle cx="210" cy="210" r="3" fill="#0F172A" />
      </svg>
      <div className="absolute top-[5%] left-1/2 -translate-x-1/2 px-3 py-1 bg-[#FAF8F5] text-[#8B5E38] text-[10px] uppercase tracking-[.28em] font-mono whitespace-nowrap">The celestial atlas</div>
      <div className="absolute bottom-[8%] left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#171B2D] border border-[#D9A87B]/40 text-[#D9C6B7] text-[10px] tracking-[.18em] uppercase font-mono whitespace-nowrap">Twelve houses · One perspective</div>
    </div>
  );
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onBookClick,
  onExploreServices,
  reducedMotion = false
}) => (
  <section className="relative isolate overflow-hidden bg-[#171B2D] border-b border-[#A47A5B]/30" aria-labelledby="pp-hero-heading">
    <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
      {backgroundStars.map((star, i) => (
        <span key={i} className="absolute rounded-full bg-[#F8E8CD]" style={{
          left: `${star.x}%`, top: `${star.y}%`, width: i % 9 === 0 ? 2 : 1,
          height: i % 9 === 0 ? 2 : 1, opacity: 0.55,
          animation: reducedMotion ? undefined : `vision-star-twinkle ${star.duration} ease-in-out ${star.delay} infinite alternate`,
        }} />
      ))}
    </div>
    <style>{`@keyframes vision-star-twinkle { from { opacity: .18; transform: scale(.8); } to { opacity: .85; transform: scale(1.3); } }`}</style>
    <div className="absolute top-0 left-0 right-0 h-px bg-[#D9A87B]/40" />
    <div className="w-full max-w-[1680px] mx-auto px-5 sm:px-8 lg:px-12 2xl:px-20 pt-10 pb-12 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-16">
      <div className="grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)] items-center gap-6 lg:gap-10 xl:gap-14 text-left">
        <div className="relative z-10 text-left lg:-translate-y-4">
          <h1 id="pp-hero-heading" className="font-serif text-[#F8F1E7] text-[clamp(3.1rem,5.3vw,6.6rem)] leading-[.98] tracking-[-.035em] max-w-[850px]" style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}>
            The sky is a map.<br /><em className="font-light text-[#E5B78B]">Not a verdict.</em>
          </h1>
          <p className="mt-6 text-[#C8CAD6] text-base md:text-lg leading-[1.8] max-w-[590px]">
            Between the celestial and the human lies a timeless harmony of stars, symbols, and ancient wisdom. PurvaPhalguni invites you to explore the mysteries within, where cosmic whispers inspire self-discovery, inner harmony, and the gentle art of cosmic healing.
          </p>
          <div className="flex flex-wrap gap-3 mt-9">
            <MagneticButton variant="primary" onClick={onBookClick} reducedMotion={reducedMotion} className="px-6 py-3.5 text-sm group">
              <Compass className="w-4 h-4" /><span>Explore</span><ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </MagneticButton>
            <MagneticButton variant="secondary" onClick={onExploreServices} reducedMotion={reducedMotion} className="px-6 py-3.5 text-sm border border-[#D9A87B]/60">
              <Orbit className="w-4 h-4" /><span>Services</span>
            </MagneticButton>
          </div>
          <DailyAffirmation />
        </div>
        <div className="relative lg:-mr-6 xl:-mr-10">
          <CelestialInstrument reducedMotion={reducedMotion} />
        </div>
      </div>
    </div>
  </section>
);
