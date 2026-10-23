export interface LocationResult {
  place: string;
  latitude: number;
  longitude: number;
  timezone: string;
  source: 'browser' | 'ip' | 'manual';
  timezoneOffset: number;
}

export interface ChartType {
  type: 'D1' | 'D9' | 'D6';
  label: string;
  description: string;
  divisionalChartKey: string;
}

export interface ChartConfig {
  api: {
    baseUrl: string;
    rateLimitPerMin: number;
  };
  location: {
    ipInfoUrl: string;
    browserGeolocationTimeout: number;
    defaultFallback: {
      place: string;
      latitude: number;
      longitude: number;
      timezone: number;
    };
  };
  chart: {
    defaultAyana: string;
    calculationType: string;
    nodeType: string;
    refreshDebounceMs: number;
    cacheTtlMs: number;
  };
  consent: {
    storageKey: string;
    version: string;
  };
}