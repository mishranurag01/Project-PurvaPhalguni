export const CHART_CONFIG = {
  API: {
    JHORA_BASE_URL: 'https://jagannatha-hora-359167915530.europe-west1.run.app',
    RATE_LIMIT_PER_MIN: 30,
  },
  LOCATION: {
    IPINFO_URL: 'https://ipinfo.io/json',
    BROWSER_GEOLOCATION_TIMEOUT: 10000,
    DEFAULT_FALLBACK: {
      place: 'Greenwich, UK',
      latitude: 51.4826,
      longitude: 0.0,
      timezone: 0,
    },
  },
  CHART: {
    DEFAULT_AYANAMSA: 'LAHIRI',
    CALCULATION_TYPE: 'drik',
    NODE_TYPE: 'mean',
    REFRESH_DEBOUNCE_MS: 10000, // Minimum 10 seconds between refreshes
    CACHE_TTL_MS: 300000, // 5 minutes client-side cache
  },
  CONSENT: {
    STORAGE_KEY: 'purva_cookie_consent',
    VERSION: '1.0',
  },
};