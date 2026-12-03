/**
 * Cookie Consent Manager Service
 *
 * Manages GDPR/CCPA-style cookie consent for the PurvaPhalguni website.
 * Stores user consent choices and gates optional services.
 *
 * Per task requirements:
 * - Cookie consent is SEPARATE from browser location permission
 * - Strictly necessary cookies always active
 * - Optional categories disabled until consent obtained
 * - Consent can be withdrawn at any time
 * - Rejecting analytics does not break core functionality
 */

// ============================================================================
// Types
// ============================================================================

export type ConsentCategory = 'necessary' | 'functional' | 'analytics' | 'marketing';

export interface ConsentPreferences {
  necessary: boolean; // Always true, cannot be disabled
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
}

export interface ConsentRecord {
  version: string; // Consent version (e.g., "1.0")
  timestamp: number; // Unix timestamp when consent was given
  preferences: ConsentPreferences;
}

// ============================================================================
// Constants
// ============================================================================

const CONSENT_STORAGE_KEY = 'purva_cookie_consent';
const CONSENT_VERSION = '1.0';
// Never retain optional authorization in this tab after a failed preference write.
let consentStorageFailed = false;

/**
 * Category descriptions for UI display
 */
export const CATEGORY_INFO: Record<
  ConsentCategory,
  { title: string; description: string; alwaysActive: boolean }
> = {
  necessary: {
    title: 'Strictly Necessary',
    description:
      'Essential for security, authentication, consent choices, and core functionality. These cannot be disabled.',
    alwaysActive: true,
  },
  functional: {
    title: 'Functional Preferences',
    description:
      'Remember theme preferences and allow IPinfo to estimate your location when browser location is unavailable. Browser location permission and manual city selection remain separate.',
    alwaysActive: false,
  },
  analytics: {
    title: 'Analytics',
    description:
      'Help us understand how visitors use the website so we can improve it. No analytics services are currently active.',
    alwaysActive: false,
  },
  marketing: {
    title: 'Advertising & Marketing',
    description:
      'Used for targeted advertising and marketing campaigns. No advertising services are currently active.',
    alwaysActive: false,
  },
};

/**
 * Currently active technologies per category
 * Per task: Only list ACTUAL technologies in use
 */
export const ACTIVE_TECHNOLOGIES: Record<ConsentCategory, string[]> = {
  necessary: [
    'Session authentication cookie (session_token)',
    'Cookie consent preferences storage',
    'Self-hosted website fonts (no font CDN requests)',
  ],
  functional: [
    'Theme preference (localStorage)',
    'IPinfo approximate-location fallback (only with functional consent)',
    'Dev mode toggle (localStorage, dev-only)',
  ],
  analytics: [
    // Currently NONE - Firebase Analytics is NOT enabled (measurementId: "")
  ],
  marketing: [
    // Currently NONE - No advertising services
  ],
};

// ============================================================================
// Consent Storage
// ============================================================================

/**
 * Load consent record from localStorage
 * @returns Consent record or null if not set
 */
export function loadConsentRecord(): ConsentRecord | null {
  if (consentStorageFailed) return null;
  try {
    const stored = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!stored) {
      return null;
    }

    const record: ConsentRecord = JSON.parse(stored);

    // Only the current, complete affirmative choice can authorize optional work.
    if (
      record?.version !== CONSENT_VERSION ||
      !Number.isFinite(record.timestamp) || record.timestamp <= 0 ||
      !record.preferences || record.preferences.necessary !== true ||
      !['functional', 'analytics', 'marketing'].every(category =>
        typeof record.preferences[category as keyof ConsentPreferences] === 'boolean')
    ) {
      localStorage.removeItem(CONSENT_STORAGE_KEY);
      return null;
    }

    return record;
  } catch (error) {
    console.error('Failed to load consent record:', error);
    return null;
  }
}

/**
 * Save consent record to localStorage
 * @param preferences - User's consent preferences
 */
export function saveConsentRecord(preferences: ConsentPreferences): void {
  const record: ConsentRecord = {
    version: CONSENT_VERSION,
    timestamp: Date.now(),
    preferences: {
      ...preferences,
      necessary: true, // Always true
    },
  };

  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    consentStorageFailed = false;
    console.log('✅ Consent preferences saved:', preferences);

    // Dispatch event for UI updates
    window.dispatchEvent(new CustomEvent('consent-updated', { detail: record }));
  } catch (error) {
    consentStorageFailed = true;
    window.dispatchEvent(new CustomEvent('consent-updated', { detail: null }));
    console.error('Failed to save consent record:', error);
  }
}

/**
 * Clear consent record (for testing or consent withdrawal)
 */
export function clearConsentRecord(): void {
  try {
    localStorage.removeItem(CONSENT_STORAGE_KEY);
    consentStorageFailed = false;
    console.log('✅ Consent record cleared');

    // Dispatch event for UI updates
    window.dispatchEvent(new CustomEvent('consent-updated', { detail: null }));
  } catch (error) {
    consentStorageFailed = true;
    window.dispatchEvent(new CustomEvent('consent-updated', { detail: null }));
    console.error('Failed to clear consent record:', error);
  }
}

// ============================================================================
// Consent Checking
// ============================================================================

/**
 * Check if user has made any consent decision
 * Used to determine if banner should be shown
 */
export function hasConsent(): boolean {
  return loadConsentRecord() !== null;
}

/**
 * Check if user has consented to a specific category
 * @param category - Category to check
 * @returns true if consented, false otherwise
 */
export function hasConsentFor(category: ConsentCategory): boolean {
  // Necessary is always consented
  if (category === 'necessary') {
    return true;
  }

  const record = loadConsentRecord();
  if (!record) {
    return false; // No consent given yet
  }

  return record.preferences[category] === true;
}

/**
 * Get current consent preferences
 * @returns Current preferences or default (all disabled except necessary)
 */
export function getConsentPreferences(): ConsentPreferences {
  const record = loadConsentRecord();

  if (!record) {
    return {
      necessary: true,
      functional: false,
      analytics: false,
      marketing: false,
    };
  }

  return record.preferences;
}

/**
 * Check if consent version has changed
 * Used to prompt for re-consent if policy updated
 */
export function needsConsentUpdate(): boolean {
  const record = loadConsentRecord();
  if (!record) {
    return true; // No consent at all
  }

  return record.version !== CONSENT_VERSION;
}

// ============================================================================
// Preset Consent Options
// ============================================================================

/**
 * Accept all optional cookies
 */
export function acceptAll(): void {
  saveConsentRecord({
    necessary: true,
    functional: true,
    analytics: true,
    marketing: true,
  });
}

/**
 * Reject all optional cookies (keep only necessary)
 */
export function rejectOptional(): void {
  saveConsentRecord({
    necessary: true,
    functional: false,
    analytics: false,
    marketing: false,
  });
}

/**
 * Save custom consent preferences
 */
export function saveCustomPreferences(preferences: Partial<ConsentPreferences>): void {
  saveConsentRecord({
    necessary: true, // Always true
    functional: preferences.functional ?? false,
    analytics: preferences.analytics ?? false,
    marketing: preferences.marketing ?? false,
  });
}

// ============================================================================
// Service Gating
// ============================================================================

/**
 * Check if analytics can be loaded
 * Per task: Analytics disabled until consent obtained
 */
export function canLoadAnalytics(): boolean {
  return hasConsentFor('analytics');
}

/**
 * Check if marketing/advertising can be loaded
 */
export function canLoadMarketing(): boolean {
  return hasConsentFor('marketing');
}

/**
 * Check if functional preferences can be used
 * (e.g., theme, non-sensitive settings)
 */
export function canUseFunctional(): boolean {
  return hasConsentFor('functional');
}

// ============================================================================
// Policy Information
// ============================================================================

/**
 * Get list of third-party services that may receive data
 * Per task: Accurately disclose what technologies are ACTUALLY in use
 */
export function getThirdPartyServices(): Array<{
  name: string;
  purpose: string;
  category: ConsentCategory;
  dataShared: string;
}> {
  return [
    {
      name: 'Firebase (Google Cloud)',
      purpose: 'Authentication, database, and storage services',
      category: 'necessary',
      dataShared:
        'User account data, authentication tokens, stored data per Firebase Privacy Policy',
    },
    {
      name: 'Jagannatha Hora API',
      purpose: 'Calculate Vedic astrology charts',
      category: 'necessary',
      dataShared: 'Date, time, geographic coordinates (for chart calculation only)',
    },
    {
      name: 'IPinfo.io',
      purpose: 'Approximate location fallback only with functional consent when browser location is unavailable',
      category: 'functional',
      dataShared: 'IP address and browser network metadata, only with functional consent',
    },
    // Note: Firebase Analytics is NOT active (measurementId is empty)
    // Note: No advertising/marketing services are active
  ];
}

/**
 * Get consent timestamp for display
 */
export function getConsentTimestamp(): Date | null {
  const record = loadConsentRecord();
  return record ? new Date(record.timestamp) : null;
}

/**
 * Get consent version
 */
export function getConsentVersion(): string | null {
  const record = loadConsentRecord();
  return record?.version ?? null;
}

// ============================================================================
// Event Listeners
// ============================================================================

/**
 * Listen for consent updates
 * Usage: onConsentUpdate((record) => { ... })
 */
export function onConsentUpdate(callback: (record: ConsentRecord | null) => void): () => void {
  const handler = ((event: CustomEvent) => {
    callback(event.detail);
  }) as EventListener;

  window.addEventListener('consent-updated', handler);

  // Return cleanup function
  return () => {
    window.removeEventListener('consent-updated', handler);
  };
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Format consent timestamp for display
 */
export function formatConsentDate(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Get summary of current consent status for display
 */
export function getConsentSummary(): {
  hasConsent: boolean;
  timestamp: Date | null;
  acceptedCategories: ConsentCategory[];
  rejectedCategories: ConsentCategory[];
} {
  const record = loadConsentRecord();

  if (!record) {
    return {
      hasConsent: false,
      timestamp: null,
      acceptedCategories: ['necessary'],
      rejectedCategories: ['functional', 'analytics', 'marketing'],
    };
  }

  const accepted: ConsentCategory[] = ['necessary']; // Always accepted
  const rejected: ConsentCategory[] = [];

  if (record.preferences.functional) accepted.push('functional');
  else rejected.push('functional');

  if (record.preferences.analytics) accepted.push('analytics');
  else rejected.push('analytics');

  if (record.preferences.marketing) accepted.push('marketing');
  else rejected.push('marketing');

  return {
    hasConsent: true,
    timestamp: new Date(record.timestamp),
    acceptedCategories: accepted,
    rejectedCategories: rejected,
  };
}
