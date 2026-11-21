/**
 * Location Service
 *
 * Handles location resolution with fallback chain:
 * 1. Browser geolocation (navigator.geolocation)
 * 2. IP-based geolocation (only with valid functional consent)
 * 3. Manual location selection (JHora location search)
 *
 * Per task requirements:
 * - Use browser location first with clear permission explanation
 * - Fall back to IP-based approximate location
 * - IP fallback uses country capital or state/regional capital
 * - Manual selection available at any time
 * - Do NOT persist precise coordinates across sessions
 */

import { canUseFunctional, onConsentUpdate } from './consentManagerService';
import { searchLocation, autocompleteLocation } from './jhoraApiClient';

// ============================================================================
// Types
// ============================================================================

export interface LocationResult {
  latitude: number;
  longitude: number;
  place: string;
  timezone: number; // UTC offset in hours
  source: 'browser' | 'ip' | 'manual';
  accuracy?: 'precise' | 'approximate';
  country?: string;
  region?: string;
}

export interface IPInfoResponse {
  ip: string;
  city?: string;
  region?: string;
  country: string;
  loc: string; // "latitude,longitude"
  org?: string;
  postal?: string;
  timezone?: string; // e.g., "America/Los_Angeles"
}

// ============================================================================
// Capital City Fallback Data
// ============================================================================

/**
 * Country capitals for IP-based fallback
 * Per task requirement: Use country capital when only country is identified
 */
const COUNTRY_CAPITALS: Record<string, { place: string; lat: number; lon: number; tz: number }> = {
  IN: { place: 'New Delhi, India', lat: 28.6139, lon: 77.2090, tz: 5.5 },
  US: { place: 'Washington, DC, USA', lat: 38.9072, lon: -77.0369, tz: -5 },
  GB: { place: 'London, UK', lat: 51.5074, lon: -0.1278, tz: 0 },
  CN: { place: 'Beijing, China', lat: 39.9042, lon: 116.4074, tz: 8 },
  JP: { place: 'Tokyo, Japan', lat: 35.6762, lon: 139.6503, tz: 9 },
  AU: { place: 'Canberra, Australia', lat: -35.2809, lon: 149.1300, tz: 10 },
  CA: { place: 'Ottawa, Canada', lat: 45.4215, lon: -75.6972, tz: -5 },
  DE: { place: 'Berlin, Germany', lat: 52.5200, lon: 13.4050, tz: 1 },
  FR: { place: 'Paris, France', lat: 48.8566, lon: 2.3522, tz: 1 },
  BR: { place: 'Brasília, Brazil', lat: -15.8267, lon: -47.9218, tz: -3 },
  RU: { place: 'Moscow, Russia', lat: 55.7558, lon: 37.6173, tz: 3 },
  // Default fallback
  DEFAULT: { place: 'Greenwich, UK', lat: 51.4826, lon: 0.0, tz: 0 },
};

/**
 * Indian state capitals for regional fallback
 * Per task requirement: Use state/regional capital when region is identified
 */
const INDIAN_STATE_CAPITALS: Record<string, { place: string; lat: number; lon: number; tz: number }> = {
  DL: { place: 'New Delhi, India', lat: 28.6139, lon: 77.2090, tz: 5.5 },
  MH: { place: 'Mumbai, India', lat: 19.0760, lon: 72.8777, tz: 5.5 },
  KA: { place: 'Bangalore, India', lat: 12.9716, lon: 77.5946, tz: 5.5 },
  TN: { place: 'Chennai, India', lat: 13.0827, lon: 80.2707, tz: 5.5 },
  WB: { place: 'Kolkata, India', lat: 22.5726, lon: 88.3639, tz: 5.5 },
  GJ: { place: 'Gandhinagar, India', lat: 23.2156, lon: 72.6369, tz: 5.5 },
  RJ: { place: 'Jaipur, India', lat: 26.9124, lon: 75.7873, tz: 5.5 },
  UP: { place: 'Lucknow, India', lat: 26.8467, lon: 80.9462, tz: 5.5 },
  KL: { place: 'Thiruvananthapuram, India', lat: 8.5241, lon: 76.9366, tz: 5.5 },
  AP: { place: 'Amaravati, India', lat: 16.5062, lon: 80.6480, tz: 5.5 },
  TS: { place: 'Hyderabad, India', lat: 17.3850, lon: 78.4867, tz: 5.5 },
};

/**
 * US state capitals for regional fallback
 */
const US_STATE_CAPITALS: Record<string, { place: string; lat: number; lon: number; tz: number }> = {
  CA: { place: 'Sacramento, California, USA', lat: 38.5816, lon: -121.4944, tz: -8 },
  NY: { place: 'Albany, New York, USA', lat: 42.6526, lon: -73.7562, tz: -5 },
  TX: { place: 'Austin, Texas, USA', lat: 30.2672, lon: -97.7431, tz: -6 },
  FL: { place: 'Tallahassee, Florida, USA', lat: 30.4383, lon: -84.2807, tz: -5 },
  // Add more as needed
};

// ============================================================================
// Browser Geolocation
// ============================================================================

/**
 * Request browser geolocation with clear permission explanation
 * Returns precise coordinates if permission granted
 *
 * @throws {Error} When permission denied or not supported
 */
export async function getBrowserLocation(): Promise<LocationResult> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          // Reverse geocode to get place name
          const place = await reverseGeocode(
            position.coords.latitude,
            position.coords.longitude
          );

          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            place,
            timezone: getLocalTimezoneOffset(),
            source: 'browser',
            accuracy: 'precise',
          });
        } catch (error) {
          // If reverse geocoding fails, still return coordinates with generic place
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            place: `${position.coords.latitude.toFixed(4)}°, ${position.coords.longitude.toFixed(4)}°`,
            timezone: getLocalTimezoneOffset(),
            source: 'browser',
            accuracy: 'precise',
          });
        }
      },
      (error) => {
        let message = 'Location access denied';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            message = 'Location permission denied by user';
            break;
          case error.POSITION_UNAVAILABLE:
            message = 'Location information unavailable';
            break;
          case error.TIMEOUT:
            message = 'Location request timed out';
            break;
        }
        reject(new Error(message));
      },
      {
        timeout: 10000,
        enableHighAccuracy: false, // Faster, less battery drain
        maximumAge: 0, // Don't use cached position
      }
    );
  });
}

/**
 * Reverse geocode coordinates to place name using JHora location database
 * Falls back to coordinate display if lookup fails
 */
async function reverseGeocode(latitude: number, longitude: number): Promise<string> {
  try {
    // JHora doesn't have reverse geocoding, so we'll format coordinates
    // In production, could use Google Geocoding API or similar
    const latDir = latitude >= 0 ? 'N' : 'S';
    const lonDir = longitude >= 0 ? 'E' : 'W';
    return `${Math.abs(latitude).toFixed(2)}° ${latDir}, ${Math.abs(longitude).toFixed(2)}° ${lonDir}`;
  } catch (error) {
    return `${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°`;
  }
}

// ============================================================================
// IP-Based Geolocation
// ============================================================================

/**
 * Get approximate location from IP address using IPinfo Lite (free, no token)
 * Per task requirement: Use capital fallback when city not reliably identified
 *
 * @returns Approximate location based on IP address
 * @throws {Error} When IP geolocation service fails
 */
export async function getIPLocation(): Promise<LocationResult> {
  if (!canUseFunctional()) throw new Error('Functional consent is required for IP location.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  const revoke = () => { if (!canUseFunctional()) controller.abort(); };
  const unsubscribe = onConsentUpdate(revoke);
  // Native storage events cover withdrawal in another tab of this origin.
  window.addEventListener('storage', revoke);
  try {
    // IPinfo Lite - free endpoint, no authentication required
    const response = await fetch('https://ipinfo.io/json', {
      signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`IPinfo request failed: ${response.status}`);
    }

    const data: IPInfoResponse = await response.json();
    if (controller.signal.aborted || !canUseFunctional()) {
      throw new Error('Functional consent was withdrawn during IP location lookup.');
    }

    // Parse location coordinates
    const [latStr, lonStr] = data.loc.split(',');
    const latitude = parseFloat(latStr);
    const longitude = parseFloat(lonStr);

    if (isNaN(latitude) || isNaN(longitude)) {
      throw new Error('Invalid coordinates from IP geolocation');
    }

    // Determine appropriate fallback location per task requirements
    const fallbackLocation = determineCapitalFallback(
      data.country,
      data.region,
      data.city
    );

    return {
      latitude: fallbackLocation.lat,
      longitude: fallbackLocation.lon,
      place: fallbackLocation.place,
      timezone: fallbackLocation.tz,
      source: 'ip',
      accuracy: 'approximate',
      country: data.country,
      region: data.region,
    };
  } catch (error) {
    throw new Error(
      `IP geolocation failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  } finally {
    clearTimeout(timeout);
    unsubscribe();
    window.removeEventListener('storage', revoke);
  }
}

/**
 * Determine capital city fallback based on IP geolocation data
 * Per task requirements:
 * - If only country identified → use country capital
 * - If state/region identified → use state/regional capital
 * - IP geolocation is approximate (VPNs, proxies, mobile networks affect accuracy)
 */
function determineCapitalFallback(
  country: string,
  region?: string,
  city?: string
): { place: string; lat: number; lon: number; tz: number } {
  // Special handling for India with state identification
  if (country === 'IN' && region) {
    const stateCode = region.toUpperCase();
    if (INDIAN_STATE_CAPITALS[stateCode]) {
      return INDIAN_STATE_CAPITALS[stateCode];
    }
  }

  // Special handling for US with state identification
  if (country === 'US' && region) {
    const stateCode = region.toUpperCase();
    if (US_STATE_CAPITALS[stateCode]) {
      return US_STATE_CAPITALS[stateCode];
    }
  }

  // Use country capital
  if (COUNTRY_CAPITALS[country]) {
    return COUNTRY_CAPITALS[country];
  }

  // Default fallback (Greenwich)
  return COUNTRY_CAPITALS.DEFAULT;
}

// ============================================================================
// Manual Location Selection
// ============================================================================

/**
 * Search for locations by name using JHora location database
 * For manual location selection by user
 *
 * @param query - Place name search query
 * @returns Array of matching locations
 */
export async function searchLocationByName(query: string): Promise<LocationResult[]> {
  try {
    const results = await searchLocation(query);

    return results.map((result) => ({
      latitude: result.latitude,
      longitude: result.longitude,
      place: result.place,
      timezone: result.timezone,
      source: 'manual' as const,
      accuracy: 'precise' as const,
      country: result.country,
    }));
  } catch (error) {
    console.error('Location search error:', error);
    return [];
  }
}

/**
 * Get location autocomplete suggestions
 *
 * @param query - Partial place name
 * @param limit - Maximum results
 * @returns Array of location suggestions
 */
export async function getLocationSuggestions(
  query: string,
  limit: number = 10
): Promise<LocationResult[]> {
  try {
    const results = await autocompleteLocation(query, limit);

    return results.map((result) => ({
      latitude: result.latitude,
      longitude: result.longitude,
      place: result.place,
      timezone: result.timezone,
      source: 'manual' as const,
      accuracy: 'precise' as const,
      country: result.country,
    }));
  } catch (error) {
    console.error('Location autocomplete error:', error);
    return [];
  }
}

// ============================================================================
// Orchestration & Fallback Chain
// ============================================================================

export interface LocationResolutionOptions {
  preferredLocation?: LocationResult;
  skipBrowserLocation?: boolean;
  skipIPLocation?: boolean;
}

/**
 * Resolve location using fallback chain:
 * 1. Preferred location (if provided)
 * 2. Browser geolocation (if not skipped)
 * 3. IP-based geolocation (if consented and not skipped)
 * 4. Throw error requiring manual selection
 *
 * Per task requirements:
 * - Clear permission explanation before browser prompt
 * - IP fallback only when browser denied/unavailable
 * - Manual selection available at any time
 *
 * @param options - Location resolution options
 * @returns Resolved location
 * @throws {Error} When all methods fail (code: 'LOCATION_REQUIRED')
 */
export async function resolveLocation(
  options?: LocationResolutionOptions
): Promise<LocationResult> {
  // 1. Use preferred location if provided
  if (options?.preferredLocation) {
    return options.preferredLocation;
  }

  // 2. Try browser geolocation
  if (!options?.skipBrowserLocation) {
    try {
      const browserLocation = await getBrowserLocation();
      console.log('✅ Browser location obtained');
      return browserLocation;
    } catch (error) {
      console.log('⚠️ Browser location unavailable:', error instanceof Error ? error.message : error);
    }
  }

  // 3. Try IP-based geolocation
  if (!options?.skipIPLocation && canUseFunctional()) {
    try {
      const ipLocation = await getIPLocation();
      console.log('✅ IP-based location obtained (approximate)');
      return ipLocation;
    } catch (error) {
      console.error('⚠️ IP geolocation failed:', error instanceof Error ? error.message : error);
    }
  }

  // 4. All automated methods failed - require manual selection
  const error = new Error('Location required. Please select your location manually.');
  (error as any).code = 'LOCATION_REQUIRED';
  throw error;
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Get local timezone offset in hours (for current browser timezone)
 * Accounts for daylight saving time automatically
 */
export function getLocalTimezoneOffset(): number {
  const offset = new Date().getTimezoneOffset(); // Returns minutes, negative for ahead of UTC
  return -offset / 60; // Convert to hours and flip sign
}

/**
 * Format location for display
 */
export function formatLocationDisplay(location: LocationResult): string {
  const source =
    location.source === 'browser'
      ? 'Browser location'
      : location.source === 'ip'
      ? 'IP-based approximate location'
      : 'Manually selected';

  const accuracy = location.accuracy === 'approximate' ? ' (approximate)' : '';

  return `${location.place}${accuracy} • ${source}`;
}
