import React from 'react';
import { Cookie } from 'lucide-react';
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
      className="cookie-consent-sheet fixed inset-x-3 bottom-3 z-[60] rounded-2xl border border-[#E5E7EB] bg-white text-[#202333] shadow-[0_12px_44px_rgba(15,23,42,0.18)] sm:inset-x-6 sm:bottom-5 sm:rounded-[22px] lg:inset-x-[5%]"
    >
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:gap-6 lg:px-7 lg:py-6">
        <div className="flex min-w-0 flex-1 items-start gap-4 sm:gap-5">
          <div className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#26304F] sm:h-12 sm:w-12" aria-hidden="true">
            <Cookie className="h-9 w-9 stroke-[1.6] sm:h-10 sm:w-10" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="cookie-banner-title" className="font-serif text-xl leading-tight text-[#202333] sm:text-2xl lg:text-[26px]">
              Cookie Preferences
            </h2>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-[#414655] sm:text-sm lg:text-[15px]">
              We use cookies to make your experience on PurvaPhalguni better. May we use optional cookies to customize and improve our services? Read our{' '}
              <a href={appHref('/privacy-policy')} target="_blank" rel="noopener noreferrer" className="font-medium underline decoration-[#7C8290] underline-offset-2 hover:text-[#172554]">
                Privacy Policy
              </a>.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:gap-3 lg:gap-2 xl:gap-3">
          <button
            type="button"
            data-cookie-consent-customize
            onClick={onOpenSettings}
            className="min-h-10 rounded-full px-3 text-[13px] font-medium text-[#343A4A] underline decoration-[#858B99] underline-offset-4 transition-colors hover:text-[#172554] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26304F] sm:px-4 sm:text-sm"
          >
            Manage Preferences
          </button>
          <button
            type="button"
            onClick={() => finish(false)}
            className="min-h-10 rounded-full border border-[#D2D5DC] bg-white px-4 py-2 text-[13px] font-medium text-[#343A4A] transition-colors hover:border-[#AEB4C0] hover:bg-[#F8F9FB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26304F] sm:min-w-[100px] sm:text-sm"
          >
            Reject All
          </button>
          <button
            type="button"
            data-cookie-consent-accept
            onClick={() => finish(true)}
            className="min-h-10 rounded-full border border-[#26304F] bg-[#26304F] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:border-[#354269] hover:bg-[#354269] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26304F] sm:min-w-[100px] sm:text-sm"
          >
            Accept All
          </button>
        </div>
      </div>
    </aside>
  );
};
