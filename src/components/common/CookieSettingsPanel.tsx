import { appHref } from '../../shared/appNavigation';
import { useDialogFocus } from './useDialogFocus';
import React, { useState, useEffect } from 'react';
import {
  loadConsentRecord,
  saveConsentRecord,
  clearConsentRecord,
  getConsentPreferences,
  formatConsentDate,
  CATEGORY_INFO,
  ACTIVE_TECHNOLOGIES,
  type ConsentPreferences,
  type ConsentCategory,
} from '../../services/consentManagerService';

/**
 * Cookie Settings Panel - Detailed category controls
 *
 * Shows individual category toggles with clear explanations.
 * Accessible keyboard navigation and focus management.
 * Persistent storage of choices.
 */
export const CookieSettingsPanel: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const dialogRef = useDialogFocus(isOpen, onClose);
  const [preferences, setPreferences] = useState<ConsentPreferences>(
    getConsentPreferences()
  );
  const [consentTimestamp, setConsentTimestamp] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  // Always start with compact preferences; details are opt-in.
  useEffect(() => { if (isOpen) setExpanded(false); }, [isOpen]);

  // Load saved preferences on mount
  useEffect(() => {
    const record = loadConsentRecord();
    if (record) {
      setPreferences(record.preferences);
      setConsentTimestamp(record.timestamp);
    }
  }, [isOpen]);

  // Handle category toggle
  const handleToggle = (category: ConsentCategory, enabled: boolean) => {
    if (category === 'necessary') {
      return; // Cannot disable necessary cookies
    }

    setPreferences((prev) => ({
      ...prev,
      [category]: enabled,
    }));
  };

  // Save preferences
  const handleSave = () => {
    saveConsentRecord(preferences);
    onClose();
  };

  // Withdraw consent
  const handleWithdraw = () => {
    if (
      confirm(
        'This will reset all cookie preferences. You will need to make a choice again when you return.'
      )
    ) {
      clearConsentRecord();
      setPreferences({
        necessary: true,
        functional: false,
        analytics: false,
        marketing: false,
      });
      setConsentTimestamp(null);
      onClose();
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[61] flex items-center justify-center overflow-y-auto bg-[#101626]/55 p-3 backdrop-blur-[3px] sm:p-5 lg:p-8"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-labelledby="cookie-settings-title"
      aria-modal="true"
    >
      <div className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-6xl overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-[#FFFEFC] shadow-[0_28px_90px_rgba(7,12,28,0.30)] sm:max-h-[calc(100dvh-2.5rem)] lg:max-h-[calc(100dvh-4rem)]">
        <div className="px-5 py-5 sm:px-7 sm:py-6 lg:px-10 lg:py-8">
          {/* Header */}
          <div className="mb-5 flex items-center justify-between gap-4 border-b border-[#E9E6DF] pb-4 sm:mb-6 sm:pb-5">
            <h2
              id="cookie-settings-title"
              className="font-serif text-xl font-semibold tracking-tight text-[#172033] sm:text-2xl lg:text-[28px]"
            >
              Customise your preferences
            </h2>
            <button
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl leading-none text-[#667085] transition-colors hover:bg-[#F2F4F7] hover:text-[#172033] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#26304F]"
              aria-label="Close"
            >
              ×
            </button>
          </div>

          {/* Consent timestamp */}
          {expanded && consentTimestamp && (
            <p className="mb-4 text-xs text-[#667085] sm:text-sm">
              Last updated: {formatConsentDate(consentTimestamp)}
            </p>
          )}

          {/* Accessible right-aligned switches; necessary remains permanently enabled. */}
          <div className={expanded ? "grid grid-cols-1 gap-x-8 gap-y-0 lg:grid-cols-2" : "space-y-1"}>
            {(['necessary', 'functional', 'analytics', 'marketing'] as const).map((category) => {
              const required = category === 'necessary';
              const enabled = required || preferences[category];
              return (
                <div key={category} className={expanded ? "border-b border-[#E9E6DF] py-4 first:pt-2 lg:px-3" : "border-b border-[#F0EEE9] py-2.5 last:border-b-0"}>
                  <div className="flex items-center justify-between gap-4">
                    <h3 id={`cookie-category-${category}`} className="min-w-0 flex-1 text-[14px] font-semibold leading-5 text-[#202939] sm:text-[15px]">
                      {CATEGORY_INFO[category].title}
                    </h3>
                    <button type="button" role="switch" aria-checked={enabled}
                      aria-labelledby={`cookie-category-${category}`}
                      aria-disabled={required ? true : undefined}
                      disabled={required}
                      onClick={() => handleToggle(category, !enabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5B20] ${enabled ? 'border-[#26304F] bg-[#26304F]' : 'border-[#AEB5C2] bg-[#D9DDE5]'} ${required ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'}`}>
                      <span aria-hidden="true" className={`absolute h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${enabled ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
                    </button>
                  </div>
                  {expanded && (
                    <div className="mt-2.5 max-w-prose text-[13px] leading-[1.7] text-[#596273] sm:text-sm">
                      <p>{CATEGORY_INFO[category].description}</p>
                      {ACTIVE_TECHNOLOGIES[category].length > 0 && (
                        <div className="mt-3 border-l-2 border-[#D8C9A8] pl-3 text-xs leading-5 text-[#667085]">
                          <p className="mb-1 font-semibold uppercase tracking-[0.12em] text-[#475467]">Technologies:</p>
                          <ul className="flex flex-wrap gap-x-5 gap-y-1 pl-0">
                            {ACTIVE_TECHNOLOGIES[category].map((tech) => <li key={tech}>{tech}</li>)}
                          </ul>
                        </div>
                      )}
                      {category === 'analytics' && ACTIVE_TECHNOLOGIES.analytics.length === 0 && <p className="mt-2 text-xs italic">No analytics services are currently active.</p>}
                      {category === 'marketing' && ACTIVE_TECHNOLOGIES.marketing.length === 0 && <p className="mt-2 text-xs italic">No advertising services are currently active.</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)} className="mt-4 inline-flex min-h-9 w-full items-center justify-center gap-2 text-xs font-semibold tracking-wide text-[#6B542B] transition-colors hover:text-[#26304F] hover:underline sm:text-sm">{expanded ? "Hide details ↑" : "Expand details ↓"}</button>

          {/* Policy Information */}
          {expanded && <div className="mt-5 border-y border-[#E9E6DF] py-4 sm:mt-6 sm:py-5">
            <h4 className="mb-2 font-serif text-lg font-semibold text-[#202939] sm:text-xl">
              Privacy &amp; Data
            </h4>
            <p className="mb-2 max-w-4xl text-[13px] leading-6 text-[#596273] sm:text-sm">
              Your choices are saved locally and will persist across visits. You can
              change your preferences at any time through this settings panel.
            </p>
            {expanded && <p className="text-[13px] leading-6 text-[#596273] sm:text-sm">
              For more information, see our{' '}
              <a href={appHref('/privacy-policy')} className="text-[#7A5B20] hover:underline" target="_blank" rel="noopener noreferrer">
                Privacy &amp; Cookie Information
              </a>.
            </p>}
          </div>}

          {/* Action Buttons */}
          <div className="mt-5 flex flex-col gap-3 border-t border-[#E9E6DF] pt-4 sm:mt-6 sm:flex-row sm:items-center sm:justify-between sm:pt-5">
            {expanded && <button
              onClick={handleWithdraw}
              className="min-h-10 px-2 text-xs font-medium text-[#B42318] transition-colors hover:text-[#912018] sm:text-sm"
            >
              Withdraw Consent
            </button>}
            <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
              <button
                onClick={onClose}
                className="min-h-10 rounded-lg border border-[#D0D5DD] px-5 py-2 text-sm font-medium text-[#475467] transition-colors hover:bg-[#F8F9FB]"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="min-h-10 rounded-lg border border-[#26304F] bg-[#26304F] px-7 py-2 text-sm font-semibold text-white transition-colors hover:border-[#354269] hover:bg-[#354269]"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
