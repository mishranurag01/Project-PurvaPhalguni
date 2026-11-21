import React, { useEffect, useState } from 'react';
import { wakeRender } from '../../services/renderWake';
import { affirmationDay, dailyAffirmation, millisecondsUntilNextAffirmation } from '../../utils/dailyAffirmation';

export function DailyAffirmation() {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let activeDay = affirmationDay();
    const refresh = () => {
      const nextDay = affirmationDay();
      if (nextDay !== activeDay) {
        activeDay = nextDay;
        setText(previous => previous === null ? null : dailyAffirmation());
      } else {
        // Keep already revealed messages in sync across tabs.
        setText(previous => previous === null ? null : dailyAffirmation());
      }
      clearTimeout(timer);
      timer = setTimeout(refresh, millisecondsUntilNextAffirmation() + 20);
    };
    timer = setTimeout(refresh, millisecondsUntilNextAffirmation() + 20);
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return (
    <section className="mt-7 w-full max-w-xl text-left md:max-w-3xl xl:max-w-4xl" aria-label="Affirmation of the Day">
      {text === null ? (
        <button
          type="button"
          id="daily-affirmation"
          onClick={() => {
            setText(dailyAffirmation());
            void wakeRender();
          }}
          aria-label="Reveal your Affirmation of the Day"
          className="group block w-full cursor-pointer rounded-md py-3 text-left text-white transition-colors duration-300 hover:text-[#F0C59D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] motion-reduce:transition-none"
        >
          <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-[#D9A87B]">Affirmation of the Day</span>
          <span className="mt-3 block font-serif text-2xl font-normal leading-snug sm:text-3xl" style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}>
            A message waiting for you.
          </span>
          <span className="mt-3 inline-flex items-center gap-2 text-sm text-[#F3E9DE] underline decoration-[#D9A87B] underline-offset-4 transition-colors group-hover:text-[#F0C59D] motion-reduce:transition-none">
            Tap to reveal <span aria-hidden="true">→</span>
          </span>
        </button>
      ) : (
        <div id="daily-affirmation" role="status" aria-live="polite" className="py-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
          <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-[#D9A87B]">Affirmation of the Day</span>
          <p className="mt-3 font-serif text-2xl font-normal leading-snug text-[#F5EDE5] sm:text-3xl" style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}>
            {text}
          </p>
          <span aria-hidden="true" className="mt-4 block h-px w-14 bg-[#D9A87B]" />
          <p className="mt-3 text-sm text-[#D8D0CC]">A little reminder, just for you.</p>
        </div>
      )}
    </section>
  );
}
