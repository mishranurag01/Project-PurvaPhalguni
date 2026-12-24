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
      className="cookie-consent-sheet fixed inset-x-0 bottom-0 z-[60] border-t border-[#D8DDE5] bg-white text-[#172033] shadow-[0_-12px_42px_rgba(15,23,42,0.12)]"
    >
      <div className="relative mx-auto flex w-full flex-col gap-3 px-4 pb-[calc(14px+env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-8 sm:py-4 lg:px-12">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#8A672B]">Your privacy</span>
            <h2 id="cookie-banner-title" className="font-sans text-base font-semibold tracking-normal text-[#172033] sm:text-lg">
              Cookie preferences
            </h2>
          </div>
          <p className="max-w-2xl text-xs leading-5 text-[#475467] sm:text-sm">
            Essential cookies keep PurvaPhalguni working. May we use optional cookies too?
          </p>
          <button
            type="button"
            data-cookie-consent-customize
            onClick={onOpenSettings}
            className="mt-1 inline-flex min-h-8 items-center text-xs font-medium text-[#8A672B] underline decoration-[#B08A4C]/70 underline-offset-4 hover:text-[#513B16] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8A672B]"
          >
            Customise cookies
          </button>
          <span className="ml-3 text-[11px] text-[#667085]">
            <a href={appHref('/privacy-policy')} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-[#172033]">
              Privacy details
            </a>
          </span>
        </div>

        <div className="flex w-full shrink-0 flex-row gap-2 sm:w-auto sm:justify-end">
          <button
            type="button"
            onClick={() => finish(false)}
            className="min-h-10 flex-1 rounded-md border border-[#AEB7C5] bg-white px-4 py-2 text-xs font-semibold text-[#344054] transition-colors hover:border-[#667085] hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#667085] sm:flex-none sm:min-w-28"
          >
            Reject all
          </button>
          <button
            type="button"
            data-cookie-consent-accept
            onClick={() => finish(true)}
            className="min-h-10 flex-1 rounded-md border border-[#172033] bg-[#172033] px-4 py-2 text-xs font-bold text-white transition-colors hover:border-[#344054] hover:bg-[#344054] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#667085] sm:flex-none sm:min-w-28"
          >
            Accept all
          </button>
        </div>

      </div>
    </aside>
  );
};
