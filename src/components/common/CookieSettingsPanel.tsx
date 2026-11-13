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
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 overflow-y-auto p-4"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-labelledby="cookie-settings-title"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl shadow-xl max-w-md my-auto w-full max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="p-6 sm:p-8">
          {/* Header */}
          <div className="flex justify-between items-start mb-6">
            <h2
              id="cookie-settings-title"
              className="text-2xl font-bold text-[#0F172A]"
            >
              Customise your preferences
            </h2>
            <button
              onClick={onClose}
              className="min-h-11 min-w-11 text-[#526071] hover:text-[#0F172A] text-2xl leading-none"
              aria-label="Close"
            >
              ×
            </button>
          </div>

          {/* Consent timestamp */}
          {expanded && consentTimestamp && (
            <p className="text-sm text-[#526071] mb-6">
              Last updated: {formatConsentDate(consentTimestamp)}
            </p>
          )}

          {/* Category Controls */}
          <div className={expanded ? "space-y-4" : "space-y-2"}>
            {/* Strictly Necessary - Always Active */}
            <div className={expanded ? "rounded-lg border border-[#E8E2D8] bg-[#FAF8F5] p-4" : "py-2"}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={true}
                  disabled
                  className="mt-1 h-5 w-5 text-[#7A5B20] rounded focus:ring-[#C59B4B]"
                  aria-label="Strictly necessary cookies (always active)"
                />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-[#0F172A] mb-1">
                    {CATEGORY_INFO.necessary.title}
                  </h3>
                  {expanded && <p className="text-sm text-[#526071] mb-2">
                    {CATEGORY_INFO.necessary.description}
                  </p>}
                  {expanded && <div className="text-xs text-[#526071]">
                    <p className="font-medium mb-1">Technologies:</p>
                    <ul className="list-disc list-inside space-y-1">
                      {ACTIVE_TECHNOLOGIES.necessary.map((tech, idx) => (
                        <li key={idx}>{tech}</li>
                      ))}
                    </ul>
                  </div>}
                </div>
              </div>
            </div>

            {/* Functional Preferences */}
            <div className={expanded ? "rounded-lg border border-[#E8E2D8] p-4" : "py-2"}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={preferences.functional}
                  onChange={(e) => handleToggle('functional', e.target.checked)}
                  className="mt-1 h-5 w-5 text-[#7A5B20] rounded focus:ring-[#C59B4B] cursor-pointer"
                  aria-label="Functional cookies"
                />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-[#0F172A] mb-1">
                    {CATEGORY_INFO.functional.title}
                  </h3>
                  {expanded && <p className="text-sm text-[#526071] mb-2">
                    {CATEGORY_INFO.functional.description}
                  </p>}
                  {expanded && <div className="text-xs text-[#526071]">
                    <p className="font-medium mb-1">Technologies:</p>
                    <ul className="list-disc list-inside space-y-1">
                      {ACTIVE_TECHNOLOGIES.functional.map((tech, idx) => (
                        <li key={idx}>{tech}</li>
                      ))}
                    </ul>
                  </div>}
                </div>
              </div>
            </div>

            {/* Analytics */}
            <div className={expanded ? "rounded-lg border border-[#E8E2D8] p-4" : "py-2"}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={preferences.analytics}
                  onChange={(e) => handleToggle('analytics', e.target.checked)}
                  className="mt-1 h-5 w-5 text-[#7A5B20] rounded focus:ring-[#C59B4B] cursor-pointer"
                  aria-label="Analytics cookies"
                />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-[#0F172A] mb-1">
                    {CATEGORY_INFO.analytics.title}
                  </h3>
                  {expanded && <p className="text-sm text-[#526071]">
                    {CATEGORY_INFO.analytics.description}
                  </p>}
                  {expanded && ACTIVE_TECHNOLOGIES.analytics.length === 0 && (
                    <p className="text-xs text-[#526071] mt-2 italic">
                      No analytics services are currently active.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Advertising and Marketing */}
            <div className={expanded ? "rounded-lg border border-[#E8E2D8] p-4" : "py-2"}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={preferences.marketing}
                  onChange={(e) => handleToggle('marketing', e.target.checked)}
                  className="mt-1 h-5 w-5 text-[#7A5B20] rounded focus:ring-[#C59B4B] cursor-pointer"
                  aria-label="Marketing cookies"
                />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-[#0F172A] mb-1">
                    {CATEGORY_INFO.marketing.title}
                  </h3>
                  {expanded && <p className="text-sm text-[#526071]">
                    {CATEGORY_INFO.marketing.description}
                  </p>}
                  {expanded && ACTIVE_TECHNOLOGIES.marketing.length === 0 && (
                    <p className="text-xs text-[#526071] mt-2 italic">
                      No advertising services are currently active.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)} className="mt-5 w-full min-h-11 text-sm font-semibold text-[#7A5B20] hover:underline">{expanded ? "Hide details ↑" : "Expand details ↓"}</button>

          {/* Policy Information */}
          {expanded && <div className="bg-[#FAF8F5] rounded-lg p-6 border border-[#E8E2D8] mt-6">
            <h4 className="text-lg font-semibold text-[#0F172A] mb-3">
              Privacy &amp; Data
            </h4>
            <p className="text-sm text-[#526071] mb-3">
              Your choices are saved locally and will persist across visits. You can
              change your preferences at any time through this settings panel.
            </p>
            {expanded && <p className="text-sm text-[#526071]">
              For more information, see our{' '}
              <a
                href={appHref('/policy/privacy')}
                className="text-[#7A5B20] hover:underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                Privacy Policy
              </a>{' '}
              and{' '}
              <a
                href={appHref('/policy?document=cookies')}
                className="text-[#7A5B20] hover:underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                Cookie Policy
              </a>
              .
            </p>}
          </div>}

          {/* Action Buttons */}
          <div className="mt-5 flex flex-col gap-3">
            {expanded && <button
              onClick={handleWithdraw}
              className="px-6 py-2 text-red-600 hover:text-red-700 transition-colors"
            >
              Withdraw Consent
            </button>}
            <div className="flex flex-col gap-3">
              <button
                onClick={onClose}
                className="px-6 py-2 border border-[#E8E2D8] text-[#526071] rounded hover:bg-[#FAF8F5] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="min-h-11 px-6 py-2 bg-[#7A5B20] text-white rounded-full hover:bg-[#634919] transition-colors"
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
