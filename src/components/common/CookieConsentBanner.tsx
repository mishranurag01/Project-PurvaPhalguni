import { appHref } from '../../shared/appNavigation';
import { useDialogFocus } from './useDialogFocus';
import React, { useState, useEffect } from 'react';
import {
  loadConsentRecord,
  saveConsentRecord,
  acceptAll,
  rejectOptional,
  type ConsentRecord,
} from '../../services/consentManagerService';

/**
 * Cookie Consent Banner - Shows on first visit before loading consent-dependent technologies
 * Displayed as modal dialog with clear, accessible controls
 */
export const CookieConsentBanner: React.FC<{
  onOpenSettings?: () => void;
}> = ({ onOpenSettings }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const dialogRef = useDialogFocus(!isLoading && isVisible);

  // Load consent on component mount
  useEffect(() => {
    const record = loadConsentRecord();
    if (!record) {
      // No consent given yet, show banner
      setIsVisible(true);
    }
    setIsLoading(false);
  }, []);

  // Handle accept all
  const handleAcceptAll = () => {
    acceptAll();
    setIsVisible(false);
  };

  // Handle reject optional
  const handleRejectOptional = () => {
    rejectOptional();
    setIsVisible(false);
  };

  // Handle open settings
  const handleOpenSettings = () => {
    setIsVisible(false);
    if (onOpenSettings) {
      onOpenSettings();
    }
  };

  // Don't show while loading or if already hidden
  if (isLoading || !isVisible) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-labelledby="cookie-banner-title"
      aria-modal="true"
    >
      <div className="bg-white rounded-lg shadow-xl p-8 max-w-2xl mx-4 sm:mx-auto">
        <h2
          id="cookie-banner-title"
          className="text-2xl font-bold text-[#0F172A] mb-4"
        >
          Cookie Preferences
        </h2>

        <p className="text-[#526071] mb-4 leading-relaxed">
          We use cookies to provide essential functionality and improve your experience.
          You can accept all cookies or choose only necessary ones.
        </p>

        <p className="text-sm text-[#526071] mb-6">
          Read our{' '}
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
          </a>{' '}
          for details.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-end">
          <button
            onClick={handleOpenSettings}
            className="px-6 py-2 border border-[#C59B4B] text-[#7A5B20] rounded hover:bg-[#FAF8F5] transition-colors"
          >
            Cookie Settings
          </button>
          <button
            onClick={handleRejectOptional}
            className="px-6 py-2 bg-gray-200 text-[#0F172A] rounded hover:bg-gray-300 transition-colors"
          >
            Necessary Only
          </button>
          <button
            onClick={handleAcceptAll}
            className="px-6 py-2 bg-[#7A5B20] text-white rounded hover:bg-[#634919] transition-colors"
          >
            Accept All
          </button>
        </div>
      </div>
    </div>
  );
};
