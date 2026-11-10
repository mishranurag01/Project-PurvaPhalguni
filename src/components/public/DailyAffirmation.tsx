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
  return <div className="mt-6 max-w-xl text-[#F8F1E7]">
    <button type="button" aria-expanded={text !== null} aria-controls="daily-affirmation"
      className="rounded-xl border border-[#D9A87B] px-5 py-3 text-sm focus-visible:outline focus-visible:outline-offset-4"
      onClick={() => { setText(text ? null : dailyAffirmation()); if (!text) void wakeRender(); }}>
      {text ? 'Close affirmation' : "Reveal Today's Affirmation"}
    </button>
    <div id="daily-affirmation" aria-live="polite">{text && <p className="mt-4 font-serif text-xl leading-relaxed">{text}</p>}</div>
  </div>;
}
