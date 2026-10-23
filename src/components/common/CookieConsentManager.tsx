import React, { useState, useEffect } from 'react';
import { CookieConsentBanner } from './CookieConsentBanner';
import { CookieSettingsPanel } from './CookieSettingsPanel';
import { hasConsent, onConsentUpdate } from '../../services/consentManagerService';

/**
 * Cookie Consent Manager
 *
 * Orchestrates the cookie consent banner and settings panel.
 * Automatically shows banner on first visit.
 * Listens for consent updates and manages panel visibility.
 */
export const CookieConsentManager: React.FC = () => {
  const [showBanner, setShowBanner] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Check consent status on mount
  useEffect(() => {
    const hasExistingConsent = hasConsent();
    setShowBanner(!hasExistingConsent);
  }, []);

  // Listen for consent updates
  useEffect(() => {
    const cleanup = onConsentUpdate((record) => {
      if (record) {
        // Consent was given, hide banner
        setShowBanner(false);
      }
    });

    return cleanup;
  }, []);

  // Listen for custom event to open settings (from footer link, etc.)
  useEffect(() => {
    const handleOpenSettings = () => {
      setShowSettings(true);
    };

    window.addEventListener('open-cookie-settings', handleOpenSettings);

    return () => {
      window.removeEventListener('open-cookie-settings', handleOpenSettings);
    };
  }, []);

  return (
    <>
      <CookieConsentBanner onOpenSettings={() => setShowSettings(true)} />
      <CookieSettingsPanel
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
      />
    </>
  );
};

/**
 * Helper function to open cookie settings from anywhere in the app
 * Usage: openCookieSettings()
 */
export function openCookieSettings(): void {
  window.dispatchEvent(new CustomEvent('open-cookie-settings'));
}
