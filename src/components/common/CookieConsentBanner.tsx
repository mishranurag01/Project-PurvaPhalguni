import React from 'react';
import { appHref } from '../../shared/appNavigation';
import { acceptAll, rejectOptional } from '../../services/consentManagerService';
import './cookie-consent.css';

export const CookieConsentBanner: React.FC<{ onOpenSettings?: () => void }> = ({ onOpenSettings }) => {
  const finish = (accept: boolean) => {
    if (accept) acceptAll();
    else rejectOptional();
  };

  return (
    <aside
      data-cookie-consent-banner
      aria-labelledby="cookie-banner-title"
      role="region"
      className="cookie-consent-sheet fixed inset-x-0 bottom-0 z-[60] border-t border-[#C59B4B]/55 bg-[#11182F] text-[#F7F1E5] shadow-[0_-12px_42px_rgba(7,12,28,0.28)]"
    >
      <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pb-[calc(14px+env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-6 sm:py-4">
        <div className="min-w-0 flex-1 pr-12">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#D8BD7A]">Your privacy</span>
            <h2 id="cookie-banner-title" className="font-sans text-base font-semibold tracking-normal text-[#FFF9EC] sm:text-lg">
              Cookie preferences
            </h2>
          </div>
          <p className="max-w-2xl text-xs leading-5 text-[#D3D5DF] sm:text-sm">
            Essential cookies keep PurvaPhalguni working. May we use optional cookies too?
          </p>
          <button
            type="button"
            data-cookie-consent-customize
            onClick={onOpenSettings}
            className="mt-1 inline-flex min-h-8 items-center text-xs font-medium text-[#E7CC8B] underline decoration-[#9D8350]/70 underline-offset-4 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7CC8B]"
          >
            Customise cookies
          </button>
          <span className="ml-3 text-[11px] text-[#AEB4C7]">
            <a href={appHref('/privacy-policy')} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
              Privacy details
            </a>
          </span>
        </div>

        <div className="flex shrink-0 flex-row gap-2 pr-12 sm:pr-0">
          <button
            type="button"
            onClick={() => finish(false)}
            className="min-h-10 flex-1 rounded-sm border border-[#AAB0C2]/65 px-4 py-2 text-xs font-semibold text-[#F7F1E5] transition-colors hover:border-[#E7CC8B] hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7CC8B] sm:flex-none sm:min-w-28"
          >
            Reject all
          </button>
          <button
            type="button"
            data-cookie-consent-accept
            onClick={() => finish(true)}
            className="min-h-10 flex-1 rounded-sm border border-[#D9BD78] bg-[#D9BD78] px-4 py-2 text-xs font-bold text-[#151A2D] transition-colors hover:bg-[#E9D6A5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:flex-none sm:min-w-28"
          >
            Accept all
          </button>
        </div>

        <svg aria-hidden="true" viewBox="0 0 160 145" className="pointer-events-none absolute bottom-2 right-3 h-11 w-11 opacity-90 sm:bottom-3 sm:right-5 sm:h-12 sm:w-12">
          <path d="M80 15 C89 15 94 21 100 24 C103 16 118 15 123 25 C119 33 124 41 135 42 C145 61 139 86 124 103 C106 124 69 128 46 113 C23 100 18 77 26 53 C34 29 55 15 80 15Z" fill="#D8A15D" stroke="#875A32" strokeWidth="5"/>
          <circle cx="52" cy="47" r="6" fill="#875A32"/><circle cx="93" cy="58" r="5" fill="#875A32"/><circle cx="61" cy="100" r="7" fill="#875A32"/><circle cx="116" cy="89" r="5" fill="#875A32"/><circle cx="41" cy="78" r="4" fill="#875A32"/>
          <ellipse cx="65" cy="69" rx="4" ry="6" fill="#382619"/><ellipse cx="101" cy="70" rx="4" ry="6" fill="#382619"/>
          <path d="M74 86 Q84 100 96 85" fill="none" stroke="#382619" strokeWidth="3.5" strokeLinecap="round"/>
        </svg>
      </div>
    </aside>
  );
};
