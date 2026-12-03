/**
 * Jagannatha Hora REST API Client
 *
 * Open, free API for Vedic astrology calculations
 * Documentation: https://jagannathahora.com/api-mcp
 * Base URL: https://jagannatha-hora-359167915530.europe-west1.run.app
 *
 * No authentication required.
 * Rate Limit: 30 requests/min per IP for /horoscope endpoint
 */

const JHORA_BASE_URL = 'https://jagannatha-hora-359167915530.europe-west1.run.app';

// ============================================================================
// Request/Response Types
// ============================================================================

export interface JHoraChartRequest {
  date: string;              // YYYY-MM-DD (1800-2100)
  time: string;              // HH:MM:SS (24-hour)
  place: string;             // Birth place name
  latitude: number;          // Decimal degrees, north positive
  longitude: number;         // Decimal degrees, -180 to 180
  timezone: number;          // UTC offset hours, -12 to 14
  elevation?: number;        // Meters above sea level, default 0
  ayanamsa_mode?: string;    // Default: "LAHIRI"
  calculation_type?: string; // "drik" or "ss", default "drik"
  node_type?: string;        // "mean" or "true", default "mean"
  language?: string;         // "en", "hi", "ka", "ta", "te", default "en"
}

export interface LocationSearchResult {
  place: string;
  latitude: number;
  longitude: number;
  country: string;
  timezone: number;
}

export interface JHoraPlanetPosition {
  name: string;
  longitude: number;
  sign: string;
  nakshatra: string;
  nakshatra_pada: number;
  house: number;
  retrograde: boolean;
  [key: string]: any; // Other properties returned by API
}

export interface JHoraChartResponse {
  birth_details: {
    date: string;
    time: string;
    place: string;
    latitude: number;
    longitude: number;
    timezone: number;
    timezone_used: number;
    timezone_derived: number;
    timezone_source: string;
    request_settings: {
      ayanamsa_mode: string;
      ayanamsa_value: number | null;
      calculation_type: string;
      node_type: string;
      [key: string]: any;
    };
  };
  horoscope: {
    calendar_info: Record<string, any>;
    bhava_chart: Record<string, any>;
    ayanamsa_value: number;
    julian_day: number;
    divisional_charts: {
      'D-1_rasi': any;
      'D-9_navamsa': any;
      'D-6_shashthamsa': any;
      [key: string]: any; // Other divisional charts
    };
    nakshatra_pada: Record<string, any>;
    amsa_rulers: Record<string, any>;
    yogas: any[];
    doshas: any[];
    chara_karakas: Record<string, any>;
    vimshottari_dasha?: any; // Check if available
    [key: string]: any; // Other calculated data
  };
  engine_revision: number;
}

// ============================================================================
// Error Classes
// ============================================================================

export class JHoraAPIError extends Error {
  constructor(
    message: string,
    public status?: number,
    public response?: any
  ) {
    super(message);
    this.name = 'JHoraAPIError';
  }
}

export class JHoraRateLimitError extends JHoraAPIError {
  constructor() {
    super('Rate limit exceeded. Please wait a moment and try again.', 429);
    this.name = 'JHoraRateLimitError';
  }
}

// ============================================================================
// API Client Functions
// ============================================================================

/**
 * Calculate birth chart (or current-moment chart) using JHora API
 *
 * @param request - Chart calculation parameters
 * @returns Complete horoscope with divisional charts and dashas
 * @throws {JHoraRateLimitError} When rate limit exceeded (30/min)
 * @throws {JHoraAPIError} On other API errors
 */
export async function calculateHoroscope(
  request: JHoraChartRequest
): Promise<JHoraChartResponse> {
  try {
    const response = await fetch(`${JHORA_BASE_URL}/horoscope`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...request,
        ayanamsa_mode: request.ayanamsa_mode || 'LAHIRI',
        calculation_type: request.calculation_type || 'drik',
        node_type: request.node_type || 'mean',
        language: request.language || 'en',
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        throw new JHoraRateLimitError();
      }

      const errorData = await response.json().catch(() => ({}));
      throw new JHoraAPIError(
        errorData.detail || `API request failed: ${response.status} ${response.statusText}`,
        response.status,
        errorData
      );
    }

    const data: JHoraChartResponse = await response.json();
    return data;
  } catch (error) {
    if (error instanceof JHoraAPIError) {
      throw error;
    }
    throw new JHoraAPIError(
      `Failed to connect to JHora API: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Calculate current sky chart for a given location
 * Captures the current timestamp and generates chart for "now"
 *
 * @param location - Geographic location details
 * @returns Current-moment horoscope chart
 */
/**
 * Convert one UTC instant to the local wall-clock date/time expected by JHora.
 * Shifting the instant before reading UTC fields correctly handles fractional
 * offsets and date rollover in either direction.
 */
export function getLocalDateTimeForOffset(
  timestamp: Date,
  timezoneOffsetHours: number
): { date: string; time: string } {
  if (!Number.isFinite(timestamp.getTime())) {
    throw new JHoraAPIError('Invalid calculation timestamp.');
  }
  if (!Number.isFinite(timezoneOffsetHours) || timezoneOffsetHours < -12 || timezoneOffsetHours > 14) {
    throw new JHoraAPIError('Invalid location time-zone offset.');
  }

  const local = new Date(timestamp.getTime() + timezoneOffsetHours * 60 * 60 * 1000);
  const date = local.toISOString().slice(0, 10);
  const time = [
    String(local.getUTCHours()).padStart(2, '0'),
    String(local.getUTCMinutes()).padStart(2, '0'),
    String(local.getUTCSeconds()).padStart(2, '0'),
  ].join(':');

  return { date, time };
}

export async function calculateCurrentSkyChart(
  location: {
    latitude: number;
    longitude: number;
    timezone: number;
    place: string;
  },
  timestamp: Date = new Date()
): Promise<JHoraChartResponse> {
  const { date, time } = getLocalDateTimeForOffset(timestamp, location.timezone);

  const request: JHoraChartRequest = {
    date,
    time,
    place: location.place,
    latitude: location.latitude,
    longitude: location.longitude,
    timezone: location.timezone,
    ayanamsa_mode: 'LAHIRI',
    calculation_type: 'drik',
    node_type: 'mean',
  };

  return await calculateHoroscope(request);
}

/**
 * Search for location coordinates by place name
 * Uses JHora's built-in location database
 *
 * @param query - Place name search query (min 2 characters)
 * @returns Array of matching locations with coordinates
 */
export async function searchLocation(query: string): Promise<LocationSearchResult[]> {
  if (query.length < 2) {
    return [];
  }

  try {
    const response = await fetch(
      `${JHORA_BASE_URL}/location/search?q=${encodeURIComponent(query)}`
    );

    if (!response.ok) {
      if (response.status === 404) {
        return []; // No results found
      }
      throw new JHoraAPIError(
        `Location search failed: ${response.status}`,
        response.status
      );
    }

    const results = await response.json();
    return Array.isArray(results) ? results : [];
  } catch (error) {
    if (error instanceof JHoraAPIError) {
      throw error;
    }
    console.error('Location search error:', error);
    return [];
  }
}

/**
 * Get autocomplete suggestions for location search
 *
 * @param query - Partial place name (min 2 characters)
 * @param limit - Maximum number of results (max 50)
 * @returns Array of location suggestions
 */
export async function autocompleteLocation(
  query: string,
  limit: number = 10
): Promise<LocationSearchResult[]> {
  if (query.length < 2) {
    return [];
  }

  try {
    const response = await fetch(
      `${JHORA_BASE_URL}/location/autocomplete?q=${encodeURIComponent(query)}&limit=${Math.min(limit, 50)}`
    );

    if (!response.ok) {
      if (response.status === 404) {
        return [];
      }
      throw new JHoraAPIError(
        `Location autocomplete failed: ${response.status}`,
        response.status
      );
    }

    const results = await response.json();
    return Array.isArray(results) ? results : [];
  } catch (error) {
    if (error instanceof JHoraAPIError) {
      throw error;
    }
    console.error('Location autocomplete error:', error);
    return [];
  }
}

/**
 * Check API health status
 * @returns Health check response
 */
export async function checkHealth(): Promise<{ status: string; [key: string]: any }> {
  try {
    const response = await fetch(`${JHORA_BASE_URL}/health`);
    return await response.json();
  } catch (error) {
    throw new JHoraAPIError(
      `Health check failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
