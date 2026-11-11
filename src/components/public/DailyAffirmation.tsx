import React, { useEffect, useState } from 'react';
import { wakeRender } from '../../services/renderWake';
import { dailyAffirmation } from '../../utils/dailyAffirmation';

export function DailyAffirmation() {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (text === null) return;
    const day = 86400000;
    const untilRollover = day - ((Date.now() + 90 * 60000) % day);
    const timer = setTimeout(() => setText(dailyAffirmation()), untilRollover + 1);
    return () => clearTimeout(timer);
  }, [text]);

  const cardClass = 'w-full rounded-2xl border border-[#D9A87B]/80 bg-[#171B2D] px-5 py-5 text-left text-[#FFF9F0] shadow-md shadow-black/15';

  return (
    <div className="mt-6 w-full max-w-xl">
      {text !== null ? (
        <div
          id="daily-affirmation"
          role="status"
          aria-live="polite"
          className={cardClass}
        >
          <p className="font-serif text-xl font-medium leading-relaxed text-[#FFF9F0] sm:text-2xl">
            {text}
          </p>
        </div>
      ) : (
        <button
          type="button"
          aria-label="Reveal your daily affirmation"
          onClick={() => {
            setText(dailyAffirmation());
            void wakeRender();
          }}
          className={cardClass + ' cursor-pointer transition-colors hover:border-[#F0C59D] hover:bg-[#20253A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F0C59D] motion-reduce:transition-none'}
        >
          <span className="flex items-center gap-4">
            <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" className="h-11 w-11 shrink-0 text-[#F0C59D]" stroke="currentColor" strokeWidth="1.5">
              <circle cx="24" cy="24" r="13" opacity=".65" />
              <path d="M24 3l3.5 17.5L45 24l-17.5 3.5L24 45l-3.5-17.5L3 24l17.5-3.5L24 3Z" />
              <circle cx="24" cy="24" r="3" fill="currentColor" stroke="none" />
            </svg>
            <span className="min-w-0 flex-1">
              <span className="block font-serif text-lg font-medium leading-snug text-[#FFF9F0]">Your Daily Affirmation</span>
              <span className="mt-1 block text-sm leading-snug text-[#EAD9CB]">A message waiting for you</span>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
