import React, { useEffect, useState } from 'react';
import { wakeRender } from '../../services/renderWake';
import { dailyAffirmation } from '../../utils/dailyAffirmation';

export function DailyAffirmation() {
  const [text, setText] = useState<string | null>(null);
  const revealed = text !== null;

  useEffect(() => {
    if (text === null) return;
    const day = 86400000;
    const untilRollover = day - ((Date.now() + 90 * 60000) % day);
    const timer = setTimeout(() => setText(dailyAffirmation()), untilRollover + 1);
    return () => clearTimeout(timer);
  }, [text]);

  const toggle = () => {
    if (revealed) {
      setText(null);
    } else {
      setText(dailyAffirmation());
      void wakeRender();
    }
  };

  return (
    <div className="mt-6 w-full max-w-xl">
      <button
        type="button"
        aria-expanded={revealed}
        aria-controls="daily-affirmation"
        aria-label={revealed ? 'Close your daily affirmation' : 'Reveal your daily affirmation'}
        onClick={toggle}
        className="group block w-full rounded-2xl border border-[#D9A87B]/65 bg-[#171B2D] px-5 py-4 text-left text-[#F8F1E7] shadow-lg shadow-black/20 transition-colors hover:border-[#E5B78B] hover:bg-[#20253A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5B78B] motion-reduce:transition-none"
        style={{ filter: 'none', backdropFilter: 'none', WebkitBackdropFilter: 'none', opacity: 1 }}
      >
        <div id="daily-affirmation" aria-live="polite" className="relative">
          {revealed ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 text-xs tracking-[.12em] text-[#E5B78B]">
                <span className="uppercase">Your daily affirmation</span>
                <span className="flex items-center gap-1 normal-case tracking-normal text-[#D9C6B7]">
                  Tap to close
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.5">
                    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                  </svg>
                </span>
              </div>
              <p className="font-serif text-xl leading-relaxed text-[#F8F1E7] sm:text-2xl" style={{ filter: 'none', textShadow: 'none', opacity: 1 }}>
                {text}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" className="h-11 w-11 shrink-0 text-[#E5B78B]" stroke="currentColor" strokeWidth="1.3">
                <circle cx="24" cy="24" r="13" opacity=".45" />
                <path d="M24 3l3.5 17.5L45 24l-17.5 3.5L24 45l-3.5-17.5L3 24l17.5-3.5L24 3Z" />
                <circle cx="24" cy="24" r="3" fill="currentColor" stroke="none" />
              </svg>
              <div className="min-w-0 flex-1">
                <span className="block font-serif text-lg leading-snug text-[#F8F1E7]">Your Daily Affirmation</span>
                <span className="mt-1 block text-sm text-[#D9C6B7]">A little message for your day</span>
                <span className="mt-2 inline-flex items-center gap-2 text-xs font-medium tracking-wide text-[#E5B78B]">
                  Tap to reveal here
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.5">
                    <path d="M4 10h12m-5-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
            </div>
          )}
        </div>
      </button>
    </div>
  );
}
