import React, { useEffect, useState } from 'react';
import { appHref } from '../../shared/appNavigation';
import { useDialogFocus } from './useDialogFocus';
import { loadConsentRecord, acceptAll, rejectOptional } from '../../services/consentManagerService';

export const CookieConsentBanner: React.FC<{ onOpenSettings?: () => void }> = ({ onOpenSettings }) => {
  const [visible, setVisible] = useState(false);
  const dialogRef = useDialogFocus(visible);
  useEffect(() => { setVisible(!loadConsentRecord()); }, []);
  if (!visible) return null;
  const finish = (accept: boolean) => { if (accept) acceptAll(); else rejectOptional(); setVisible(false); };
  return <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="cookie-banner-title"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
    <div className="w-full max-w-sm rounded-2xl bg-white px-6 py-8 text-center shadow-2xl sm:px-9">
      <svg viewBox="0 0 160 145" role="img" aria-label="Happy cartoon cookie with a bite taken out, waving" className="mx-auto mb-3 h-28 w-32">
        <path d="M42 99 Q13 103 13 83 M117 99 Q145 104 146 78" fill="none" stroke="#6B4525" strokeWidth="6" strokeLinecap="round"/>
        <circle cx="13" cy="79" r="9" fill="#D6A05A" stroke="#6B4525" strokeWidth="3"/>
        <circle cx="146" cy="74" r="9" fill="#D6A05A" stroke="#6B4525" strokeWidth="3"/>
        <path d="M59 118 L51 137 M100 118 L110 137" stroke="#6B4525" strokeWidth="6" strokeLinecap="round"/>
        <ellipse cx="45" cy="139" rx="14" ry="5" fill="#6B4525"/><ellipse cx="116" cy="139" rx="14" ry="5" fill="#6B4525"/>
        <path d="M80 15 C89 15 94 21 100 24 C103 16 118 15 123 25 C119 33 124 41 135 42 C145 61 139 86 124 103 C106 124 69 128 46 113 C23 100 18 77 26 53 C34 29 55 15 80 15Z" fill="#D8A15D" stroke="#875A32" strokeWidth="4"/>
        <circle cx="52" cy="47" r="6" fill="#875A32"/><circle cx="93" cy="58" r="5" fill="#875A32"/><circle cx="61" cy="100" r="7" fill="#875A32"/><circle cx="116" cy="89" r="5" fill="#875A32"/><circle cx="41" cy="78" r="4" fill="#875A32"/>
        <ellipse cx="65" cy="69" rx="4" ry="6" fill="#382619"/><ellipse cx="101" cy="70" rx="4" ry="6" fill="#382619"/>
        <path d="M74 86 Q84 100 96 85" fill="none" stroke="#382619" strokeWidth="3.5" strokeLinecap="round"/>
        <circle cx="55" cy="82" r="7" fill="#E9A17D" opacity=".65"/><circle cx="111" cy="82" r="7" fill="#E9A17D" opacity=".65"/>
      </svg>
      <h2 id="cookie-banner-title" className="mb-3 font-serif text-2xl font-semibold text-[#0F172A]">Can we use cookies?</h2>
      <p className="mb-6 text-sm leading-6 text-[#526071]">We use essential cookies to keep PurvaPhalguni working. With your permission, we can also remember optional preferences.</p>
      <div className="flex gap-3">
        <button onClick={() => finish(true)} className="min-h-11 flex-1 rounded-full bg-[#7A5B20] px-4 py-2 text-white hover:bg-[#634919]">Yes ✓</button>
        <button onClick={() => finish(false)} className="min-h-11 flex-1 rounded-full border border-[#C59B4B] px-4 py-2 text-[#7A5B20] hover:bg-[#FAF8F5]">No ×</button>
      </div>
      <button onClick={() => { setVisible(false); onOpenSettings?.(); }} className="mt-5 min-h-11 text-sm font-semibold text-[#7A5B20] underline-offset-4 hover:underline">Customise preferences →</button>
      <p className="mt-5 text-xs leading-5 text-[#526071]">Read our <a href={appHref('/policy/privacy')} target="_blank" rel="noopener noreferrer" className="underline">Privacy Policy</a> and <a href={appHref('/policy?document=cookies')} target="_blank" rel="noopener noreferrer" className="underline">Cookie Policy</a>.</p>
    </div>
  </div>;
};
