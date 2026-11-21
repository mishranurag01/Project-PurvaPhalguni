/**
 * Current Sky Chart Service
 *
 * Orchestrates the "Sky at This Moment" feature for the public homepage.
 * Combines location resolution + JHora API calculation.
 *
 * Per task requirements:
 * - Capture ONE timestamp for entire calculation
 * - Use same timestamp for D1, D9, D6, and Dasha
 * - Display selected location, local time, and UTC time
 * - Clear distinction: this is current-moment chart, NOT visitor's birth chart
 * - Never present fabricated data as accurate
 * - Show clear error messages and retry option on failure
 */

import {
  calculateCurrentSkyChart,
  JHoraChartResponse,
  JHoraAPIError,
  JHoraRateLimitError,
} from './jhoraApiClient';
import {
  resolveLocation,
  LocationResult,
  LocationResolutionOptions,
} from './locationService';
import {
  normalizeJHoraResponse,
  type NormalizedHoroscope,
  type NormalizedDivisionalChart,
  type NormalizedVimshottariDasha,
} from './jhoraNormalizer';

// Re-export normalization layer
export {
  normalizeJHoraResponse,
  type NormalizedHoroscope,
  type NormalizedDivisionalChart,
  type NormalizedVimshottariDasha,
};

// ============================================================================
// Types
// ============================================================================

export interface CurrentSkyChartResult {
  /** Complete chart data from JHora API */
  chart: JHoraChartResponse;

  /** Normalized chart representation conforming to internal chart model */
  normalized: NormalizedHoroscope;

  /** Location used for calculation */
  location: LocationResult;

  /** Single captured timestamp used for entire calculation */
  timestamp: Date;

  /** Local time at the location (formatted) */
  localTime: string;

  /** UTC time (formatted) */
  utcTime: string;

  /** Calculation metadata */
  metadata: {
    calculationDate: string; // YYYY-MM-DD
    calculationTime: string; // HH:MM:SS
    locationSource: 'browser' | 'ip' | 'manual';
    ayanamsa: string;
    apiRevision: number;
  };
}

export interface CurrentSkyChartError {
  type: 'location' | 'calculation' | 'rate_limit' | 'network' | 'unknown';
  message: string;
  retryable: boolean;
  code?: string;
}

export interface CurrentSkyChartOptions extends LocationResolutionOptions {
  /** Reports the location decision before the potentially slower JHora request. */
  onLocationResolved?: (location: LocationResult) => void;
}

// ============================================================================
// Main Service Function
// ============================================================================

/**
 * Generate current-moment sky chart for public homepage
 *
 * Steps:
 * 1. Resolve location (browser → IP → manual)
 * 2. Capture single timestamp
 * 3. Calculate chart via JHora API
 * 4. Return complete result with metadata
 *
 * @param options - Location resolution options
 * @returns Current sky chart with all metadata
 * @throws {CurrentSkyChartError} On any failure
 */
export async function generateCurrentSkyChart(
  options?: CurrentSkyChartOptions
): Promise<CurrentSkyChartResult> {
  let location: LocationResult;
  let timestamp: Date;
  let chart: JHoraChartResponse;

  try {
    // Step 1: Resolve location
    try {
      location = await resolveLocation(options);
      options?.onLocationResolved?.(location);
    } catch (error: any) {
      if (error.code === 'LOCATION_REQUIRED') {
        throw createError(
          'location',
          'Location required. Please allow location access or select your location manually.',
          true,
          'LOCATION_REQUIRED'
        );
      }
      throw createError(
        'location',
        `Unable to determine location: ${error.message}`,
        true
      );
    }

    // Step 2: Capture single timestamp for entire calculation
    // This ensures D1, D9, D6, and Dasha all use the SAME instant
    timestamp = new Date();

    // Step 3: Calculate chart via JHora API
    try {
      chart = await calculateCurrentSkyChart(location, timestamp);
    } catch (error) {
      if (error instanceof JHoraRateLimitError) {
        throw createError(
          'rate_limit',
          'Too many requests. Please wait a moment and try again.',
          true,
          'RATE_LIMIT'
        );
      }
      if (error instanceof JHoraAPIError) {
        throw createError(
          'calculation',
          `Chart calculation failed: ${error.message}`,
          true
        );
      }
      throw createError(
        'calculation',
        'Unable to calculate chart. Please try again.',
        true
      );
    }

    // Step 4: Format times for display
    const localTime = formatLocalTime(timestamp, location.timezone);
    const utcTime = formatUTCTime(timestamp);

    // Step 5: Normalize raw API response into internal typed chart model
    const normalized = normalizeJHoraResponse(chart, timestamp);

    // Do not return a successful result when the API payload cannot produce a
    // usable D1 chart. This lets the UI show an actionable error instead of an
    // empty or misleading Kundali.
    if (!normalized.isValid) {
      throw createError(
        'calculation',
        normalized.error || 'The calculation service returned incomplete chart data. Please retry.',
        true,
        'INVALID_CHART_DATA'
      );
    }

    // Step 6: Return complete result
    return {
      chart,
      normalized,
      location,
      timestamp,
      localTime,
      utcTime,
      metadata: {
        calculationDate: chart.birth_details.date,
        calculationTime: chart.birth_details.time,
        locationSource: location.source,
        ayanamsa: chart.birth_details?.request_settings?.ayanamsa_mode || 'LAHIRI',
        apiRevision: chart.engine_revision,
      },
    };
  } catch (error) {
    // Re-throw if already a CurrentSkyChartError
    if (isCurrentSkyChartError(error)) {
      throw error;
    }

    // Handle unexpected errors
    console.error('Unexpected error in generateCurrentSkyChart:', error);
    throw createError(
      'unknown',
      'An unexpected error occurred. Please try again.',
      true
    );
  }
}

// ============================================================================
// Chart Refresh Function
// ============================================================================

/**
 * Refresh current sky chart with same location
 * Used when user clicks refresh or page becomes active again
 *
 * @param previousLocation - Location from previous calculation
 * @returns Fresh current sky chart
 */
export async function refreshCurrentSkyChart(
  previousLocation: LocationResult
): Promise<CurrentSkyChartResult> {
  return await generateCurrentSkyChart({
    preferredLocation: previousLocation,
  });
}

// ============================================================================
// Chart Validation
// ============================================================================

/**
 * Validate chart response has required data
 * Per task: Do NOT present fabricated data as accurate
 *
 * @param chart - Chart response from API
 * @returns true if valid, throws error if invalid
 */
export function validateChartResponse(chart: JHoraChartResponse): boolean {
  // Check required sections exist
  if (!chart.birth_details) {
    throw new Error('Invalid chart: missing birth_details');
  }

  if (!chart.horoscope) {
    throw new Error('Invalid chart: missing horoscope data');
  }

  if (!chart.horoscope.divisional_charts) {
    throw new Error('Invalid chart: missing divisional charts');
  }

  // Check required divisional charts
  const divCharts = chart.horoscope.divisional_charts;
  if (!divCharts['D-1_rasi']) {
    throw new Error('Invalid chart: missing D1 (Rashi) chart');
  }

  if (!divCharts['D-9_navamsa']) {
    throw new Error('Invalid chart: missing D9 (Navamsha) chart');
  }

  if (!divCharts['D-6_shashthamsa']) {
    throw new Error('Invalid chart: missing D6 (Shashthamsha) chart');
  }

  return true;
}

// ============================================================================
// Time Formatting
// ============================================================================

/**
 * Format local time at the chart location
 * @param timestamp - Calculation timestamp
 * @param timezoneOffset - UTC offset in hours
 * @returns Formatted local time string
 */
function formatLocalTime(timestamp: Date, timezoneOffset: number): string {
  // Calculate local time by applying timezone offset
  const utcTime = timestamp.getTime();
  const localTime = new Date(utcTime + timezoneOffset * 60 * 60 * 1000);

  const hours = String(localTime.getUTCHours()).padStart(2, '0');
  const minutes = String(localTime.getUTCMinutes()).padStart(2, '0');
  const seconds = String(localTime.getUTCSeconds()).padStart(2, '0');

  const date = localTime.toISOString().split('T')[0]; // YYYY-MM-DD
  const day = localTime.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

  return `${day}, ${date} at ${hours}:${minutes}:${seconds}`;
}

/**
 * Format UTC time
 * @param timestamp - Calculation timestamp
 * @returns Formatted UTC time string
 */
function formatUTCTime(timestamp: Date): string {
  const date = timestamp.toISOString().split('T')[0]; // YYYY-MM-DD
  const time = timestamp.toISOString().split('T')[1].split('.')[0]; // HH:MM:SS
  return `${date} ${time} UTC`;
}

// ============================================================================
// Error Handling
// ============================================================================

/**
 * Create structured error for current sky chart failures
 */
function createError(
  type: CurrentSkyChartError['type'],
  message: string,
  retryable: boolean,
  code?: string
): CurrentSkyChartError {
  return {
    type,
    message,
    retryable,
    code,
  };
}

/**
 * Type guard for CurrentSkyChartError
 */
function isCurrentSkyChartError(error: any): error is CurrentSkyChartError {
  return (
    error &&
    typeof error === 'object' &&
    'type' in error &&
    'message' in error &&
    'retryable' in error
  );
}

/**
 * Get user-friendly error message for display
 */
export function getErrorMessage(error: CurrentSkyChartError): string {
  switch (error.type) {
    case 'location':
      return error.message;

    case 'calculation':
      return error.message;

    case 'rate_limit':
      return 'Too many requests. Please wait a moment before trying again.';

    case 'network':
      return 'Unable to connect to the calculation service. Please check your internet connection.';

    default:
      return 'Unable to calculate the current sky right now. Please try again.';
  }
}

/**
 * Determine if error should show retry button
 */
export function isRetryable(error: CurrentSkyChartError): boolean {
  return error.retryable;
}

/**
 * Determine if error requires location selection
 */
export function requiresLocationSelection(error: CurrentSkyChartError): boolean {
  return error.type === 'location' && error.code === 'LOCATION_REQUIRED';
}

// ============================================================================
// Export Error Types for UI
// ============================================================================

export type { CurrentSkyChartError as ChartError };
export type { CurrentSkyChartResult as ChartResult };
