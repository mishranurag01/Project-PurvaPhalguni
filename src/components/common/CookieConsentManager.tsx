import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CookieConsentBanner } from './CookieConsentBanner';
import { CookieSettingsPanel } from './CookieSettingsPanel';
import { hasConsent, onConsentUpdate } from '../../services/consentManagerService';

/**
 * Coordinates the non-blocking cookie notice and the detailed preferences sheet.
 * The consent notice intentionally does not steal or trap page focus.
 */
export const CookieConsentManager: React.FC = () => {
  const [showBanner, setShowBanner] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const settingsWereOpen = useRef(false);

  useEffect(() => {
    setShowBanner(!hasConsent());
  }, []);

  React.useEffect(() => {
    const cleanup = onConsentUpdate((record) => {
      setShowBanner(!record);
    });
    return cleanup;
  }, []);

  React.useEffect(() => {
    const handleOpenSettings = () => setShowSettings(true);
    window.addEventListener('open-cookie-settings', handleOpenSettings);
    return () => window.removeEventListener('open-cookie-settings', handleOpenSettings);
  }, []);

  // Restore focus to the visible customisation control after the preferences
  // sheet closes. Do not move focus when the initial consent strip appears.
  useLayoutEffect(() => {
    if (settingsWereOpen.current && !showSettings && showBanner) {
      document.querySelector<HTMLElement>('[data-cookie-consent-customize]')?.focus();
    }
    settingsWereOpen.current = showSettings;
  }, [showSettings, showBanner]);

  return (
    <>
      {showBanner && !showSettings && (
        <CookieConsentBanner onOpenSettings={() => setShowSettings(true)} />
      )}
      <CookieSettingsPanel isOpen={showSettings} onClose={() => setShowSettings(false)} />
    </>
  );
};

export function openCookieSettings(): void {
  window.dispatchEvent(new CustomEvent('open-cookie-settings'));
}
