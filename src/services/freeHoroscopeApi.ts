/**
 * FreeHoroscopeAPI adapter.
 * Documentation: https://freehoroscopeapi.com/docs
 * Attribution must be visible wherever provider data is presented.
 * This adapter is intentionally isolated from existing Observatory calculations.
 */
export const FREE_HOROSCOPE_API_URL = 'https://freehoroscopeapi.com/api/v1';
export const FREE_HOROSCOPE_ATTRIBUTION = {
  label: 'Powered by FreeHoroscopeAPI',
  url: 'https://freehoroscopeapi.com',
} as const;

export const ZODIAC_SIGNS = [
  'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
  'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
] as const;
export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];
export type HoroscopePeriod = 'daily' | 'weekly' | 'monthly';

export interface HoroscopeReading {
  date: string;
  period: HoroscopePeriod;
  sign: string;
  horoscope: string;
}

export class HoroscopeApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'HoroscopeApiError';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

async function getJson(path: string, params: URLSearchParams, signal?: AbortSignal): Promise<unknown> {
  const url = `${FREE_HOROSCOPE_API_URL}/${path}?${params.toString()}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), path.startsWith('get-horoscope/') ? 12000 : 35000);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new HoroscopeApiError(response.status, `FreeHoroscopeAPI returned HTTP ${response.status}`);
    return await response.json() as unknown;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export async function getHoroscope(period: HoroscopePeriod, sign: ZodiacSign, signal?: AbortSignal): Promise<HoroscopeReading> {
  if (!ZODIAC_SIGNS.includes(sign)) throw new Error('Invalid zodiac sign');
  if (!['daily', 'weekly', 'monthly'].includes(period)) throw new Error('Invalid horoscope period');
  const payload = await getJson(`get-horoscope/${period}`, new URLSearchParams({ sign }), signal);
  if (!isRecord(payload) || !isRecord(payload.data)) throw new Error('Invalid horoscope response');
  const data = payload.data;
  if (typeof data.date !== 'string' || typeof data.sign !== 'string' ||
      typeof data.horoscope !== 'string' || !data.horoscope.trim() ||
      data.period !== period || data.sign.toLowerCase() !== sign) {
    throw new Error('Invalid horoscope response fields');
  }
  return data as unknown as HoroscopeReading;
}

function assertCoordinates(lat: number, lng: number): void {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new Error('Invalid geographic coordinates');
  }
}

function assertDate(date?: string): void {
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date must be YYYY-MM-DD');
}

/** Provider-specific calculation payloads are unknown until runtime validated by the consuming UI. */
export async function getPlanetaryPositions(options: {
  datetime?: string;
  zodiac?: 'sidereal' | 'tropical';
  lat?: number;
  lng?: number;
  signal?: AbortSignal;
} = {}): Promise<unknown> {
  const { datetime, zodiac = 'sidereal', lat, lng, signal } = options;
  if ((lat === undefined) !== (lng === undefined)) throw new Error('Both coordinates are required together');
  if (lat !== undefined && lng !== undefined) assertCoordinates(lat, lng);
  const params = new URLSearchParams({ zodiac });
  if (datetime) params.set('datetime', datetime);
  if (lat !== undefined && lng !== undefined) {
    params.set('lat', String(lat));
    params.set('lng', String(lng));
  }
  return getJson('planetary-positions', params, signal);
}

export async function getPanchang(lat: number, lng: number, date?: string, signal?: AbortSignal): Promise<unknown> {
  assertCoordinates(lat, lng);
  assertDate(date);
  const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
  if (date) params.set('date', date);
  return getJson('panchang', params, signal);
}

export async function getSunMoonTimes(lat: number, lng: number, date?: string, signal?: AbortSignal): Promise<unknown> {
  assertCoordinates(lat, lng);
  assertDate(date);
  const params = new URLSearchParams({
    lat: String(lat), lng: String(lng), timeformat: '24', include: 'moon_details',
  });
  if (date) params.set('date', date);
  return getJson('times', params, signal);
}
