import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Calendar, CheckSquare, CreditCard, Sparkles, FileText } from 'lucide-react';

const steps = [
  { num: '01', title: 'Choose Your Service', desc: 'Browse our available consultations, compare their scope, and select the service best suited to your requirements.', icon: Sparkles },
  { num: '02', title: 'Select Date & Time', desc: 'Pick your preferred private session window from our practice calendar across worldwide timezones.', icon: Calendar },
  { num: '03', title: 'Profile & Consent Form', desc: 'Provide your birth certificate minute, birthplace coordinates, and review our transparent non-diagnostic ethical consent agreement.', icon: CheckSquare },
  { num: '04', title: 'Pay & Confirm', desc: 'Complete the applicable payment and booking confirmation steps. Your appointment details will be provided once the booking is confirmed.', icon: CreditCard },
  { num: '05', title: 'Session & Summary Folio', desc: 'Attend your confidential consultation and receive any summary or follow-up materials included with your selected service.', icon: FileText }
];

export const HowItWorksSection: React.FC = () => {
  const reducedMotion = useReducedMotion();
  return (
  <section id="how-it-works" className="border-t border-[#E8E2D8] px-4 py-16 sm:px-6 sm:py-20 md:landscape:px-8 lg:px-8 xl:px-12">
    <div className="mx-auto max-w-[1400px]">
      <header className="mx-auto mb-12 max-w-3xl text-center sm:mb-16">
        <span className="text-xs font-semibold uppercase tracking-widest text-[#7A5B20]">Seamless Journey</span>
        <h2 className="mt-2 font-serif text-3xl font-normal text-[#0F172A] sm:text-4xl md:text-5xl">How It <em className="text-[#A66C4E]">Works</em></h2>
        <p className="mt-3 text-sm leading-relaxed text-[#526071] sm:text-base">Five deliberate steps toward reflective clarity, ethical consent, and restorative pacing.</p>
      </header>

      <ol className="relative mx-auto max-w-[940px] md:landscape:max-w-none lg:max-w-none md:landscape:grid lg:grid md:landscape:grid-cols-5 lg:grid-cols-5 md:landscape:gap-4 lg:gap-4 xl:gap-7">
        {/* Portrait mobile/tablet: vertical timeline. Landscape tablet and desktop: horizontal timeline. */}
        <div aria-hidden="true" className="absolute bottom-12 left-[31px] top-12 w-px bg-gradient-to-b from-[#C59B4B]/20 via-[#C59B4B]/80 to-[#C59B4B]/20 sm:left-1/2 sm:-translate-x-1/2 md:landscape:hidden lg:hidden" />
        <svg aria-hidden="true" className="pointer-events-none absolute hidden md:landscape:block lg:block left-[10%] top-[10px] h-[72px] w-[80%] overflow-visible" viewBox="0 0 800 72" preserveAspectRatio="none">
          <defs>
            <linearGradient id="how-it-works-flow" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#C59B4B" stopOpacity=".25" />
              <stop offset="50%" stopColor="#C59B4B" stopOpacity=".9" />
              <stop offset="100%" stopColor="#C59B4B" stopOpacity=".25" />
            </linearGradient>
          </defs>
          <path d="M 0 36 C 50 36, 50 5, 100 5 S 150 36, 200 36 S 250 67, 300 67 S 350 36, 400 36 S 450 5, 500 5 S 550 36, 600 36 S 650 67, 700 67 S 750 36, 800 36" fill="none" stroke="url(#how-it-works-flow)" strokeWidth="2" strokeLinecap="round" />
        </svg>
        {steps.map((step, index) => {
          const Icon = step.icon;
          const left = index % 2 === 0;
          return (
            <motion.li key={step.num} initial={reducedMotion ? false : { opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: reducedMotion ? 0 : 0.5, ease: "easeOut", delay: reducedMotion ? 0 : Math.min(index * 0.06, 0.24) }} className="relative grid min-h-[164px] grid-cols-[64px_minmax(0,1fr)] items-center gap-5 py-4 sm:min-h-[180px] sm:grid-cols-[minmax(0,1fr)_112px_minmax(0,1fr)] sm:gap-4 md:landscape:flex lg:flex md:landscape:min-h-0 lg:min-h-0 md:landscape:flex-col lg:flex-col md:landscape:items-center lg:items-center md:landscape:gap-0 lg:gap-0 md:landscape:py-0 lg:py-0">
              <div className="relative z-10 col-start-1 row-start-1 flex h-[64px] w-[64px] items-center justify-center rounded-full border border-[#D8BD84] bg-[#FFFDF8] shadow-[0_0_0_5px_#FAF8F5,0_0_26px_rgba(197,155,75,.27)] sm:col-start-2 sm:mx-auto sm:h-[92px] sm:w-[92px] md:landscape:mx-auto lg:mx-auto md:landscape:shrink-0 lg:shrink-0">
                <div className="absolute inset-[5px] rounded-full border border-[#C59B4B]/30" />
                <Icon className="h-6 w-6 text-[#8B682D] sm:h-8 sm:w-8" strokeWidth={1.5} aria-hidden="true" />
                <span className="sr-only">Step {step.num}</span>
              </div>
              <div className={`col-start-2 row-start-1 max-w-md sm:col-span-1 ${left ? 'sm:col-start-1 sm:row-start-1 sm:justify-self-end sm:text-right' : 'sm:col-start-3 sm:row-start-1 sm:justify-self-start sm:text-left'} md:landscape:mt-7 lg:mt-7 md:landscape:w-full lg:w-full md:landscape:max-w-none lg:max-w-none md:landscape:text-center lg:text-center`}>
                <span className="text-[11px] font-semibold uppercase tracking-[.2em] text-[#9B793D]">Step {step.num}</span>
                <h3 className="mt-1 font-serif text-xl font-semibold leading-snug text-[#0F172A] sm:text-2xl md:landscape:text-xl lg:text-xl xl:text-2xl">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#526071]">{step.desc}</p>
              </div>
            </motion.li>
          );
        })}
      </ol>
      <p className="mx-auto mt-7 max-w-lg text-center text-xs leading-relaxed text-[#64748B]">A thoughtful path from choosing a service to receiving your consultation summary.</p>
    </div>
  </section>
  );
};
