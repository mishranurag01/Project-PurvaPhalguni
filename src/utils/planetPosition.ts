/**
 * Planet Position Utilities
 *
 * Derives human-readable positional detail (degree within sign, nakshatra, pada)
 * from the raw JHora API planet payload.
 *
 * The JHora API returns for each planet:
 *   - longitude   : absolute sidereal longitude in degrees (0-360)
 *   - sign        : zodiac sign name (e.g. "Taurus")
 *   - nakshatra   : nakshatra name (e.g. "Magha")
 *   - nakshatra_pada: pada number 1-4
 *
 * Degree within the sign is NOT returned directly, but is trivially derived:
 *   degreeInSign = (longitude % 30) + degreeOfArcMinutes
 */

export interface PlanetPositionDetail {
  name: string;
  sign: string;
  nakshatra: string;
  pada: number | null;
  degree: number | null;
  degreeDisplay: string;
  longitude: number | null;
  retrograde: boolean;
  house: number | null;
}

const SIGN_NAMES = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
];

/** 27 nakshatra names in order (each spans 13°20') */
export const NAKSHATRA_NAMES = [
  'Ashvini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra',
  'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
  'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
  'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati',
];

/**
 * Compute degree within sign from absolute sidereal longitude
 *
 * @param longitude - Absolute sidereal longitude in degrees (0-360)
 * @returns Object with degrees, minutes, and formatted string
 */
export function computeDegreeInSign(longitude: number | null | undefined): {
  degrees: number;
  minutes: number;
  display: string;
} | null {
  if (typeof longitude !== 'number' || !Number.isFinite(longitude)) {
    return null;
  }

  // Normalize to 0-360
  const normalized = ((longitude % 360) + 360) % 360;

  // Degree within the 30° sign
  const withinSign = normalized % 30;
  const degrees = Math.floor(withinSign);
  const minutes = Math.round((withinSign - degrees) * 60);

  // Handle rounding overflow (e.g. 29°59.6' → 30°00')
  let finalDegrees = degrees;
  let finalMinutes = minutes;
  if (finalMinutes === 60) {
    finalDegrees = finalDegrees + 1;
    finalMinutes = 0;
  }
  if (finalDegrees === 30) {
    finalDegrees = 0;
  }

  return {
    degrees: finalDegrees,
    minutes: finalMinutes,
    display: `${finalDegrees}°${String(finalMinutes).padStart(2, '0')}'`,
  };
}

/**
 * Determine sign index (0-11) from absolute sidereal longitude
 */
export function computeSignIndex(longitude: number | null | undefined): number | null {
  if (typeof longitude !== 'number' || !Number.isFinite(longitude)) {
    return null;
  }
  const normalized = ((longitude % 360) + 360) % 360;
  return Math.floor(normalized / 30);
}

/**
 * Determine nakshatra index (0-26) and pada (1-4) from absolute sidereal longitude
 *
 * Each nakshatra spans 13°20' (13.3333°), each pada spans 3°20' (3.3333°)
 */
export function computeNakshatra(
  longitude: number | null | undefined
): { nakshatra: string; pada: number; index: number } | null {
  if (typeof longitude !== 'number' || !Number.isFinite(longitude)) {
    return null;
  }

  const normalized = ((longitude % 360) + 360) % 360;
  const nakshatraSpan = 360 / 27; // 13.3333°
  const padaSpan = nakshatraSpan / 4; // 3.3333°

  const index = Math.floor(normalized / nakshatraSpan);
  const withinNakshatra = normalized - index * nakshatraSpan;
  const pada = Math.floor(withinNakshatra / padaSpan) + 1;

  return {
    nakshatra: NAKSHATRA_NAMES[index] || 'Unknown',
    pada,
    index,
  };
}

/**
 * Build a full positional detail record for a single planet
 *
 * Prefers values directly supplied by the API; falls back to deriving
 * sign / nakshatra / pada from the raw longitude when absent.
 */
export function buildPlanetDetail(planet: any): PlanetPositionDetail {
  const longitude =
    typeof planet?.longitude === 'number' ? planet.longitude : null;

  const derivedSignIndex = computeSignIndex(longitude);
  const derivedNakshatra = computeNakshatra(longitude);
  const derivedDegree = computeDegreeInSign(longitude);

  // API-provided values take precedence (authoritative source)
  const sign =
    planet?.sign ||
    (derivedSignIndex !== null ? SIGN_NAMES[derivedSignIndex] : 'Unknown');

  const nakshatra =
    planet?.nakshatra ||
    (derivedNakshatra ? derivedNakshatra.nakshatra : 'Unknown');

  const pada =
    typeof planet?.nakshatra_pada === 'number'
      ? planet.nakshatra_pada
      : typeof planet?.pada === 'number'
      ? planet.pada
      : derivedNakshatra
      ? derivedNakshatra.pada
      : null;

  const degree = typeof planet?.degreesInSign === 'number'
    ? planet.degreesInSign
    : derivedDegree ? derivedDegree.degrees : null;

  const degreeDisplay =
    planet?.degreeDisplay ||
    (typeof planet?.degreesInSign === 'number'
      ? `${Math.floor(planet.degreesInSign)}°${String(Math.round((planet.degreesInSign - Math.floor(planet.degreesInSign)) * 60)).padStart(2, '0')}'`
      : derivedDegree?.display ||
        (typeof planet?.degree === 'number' ? `${planet.degree}°` : '—'));

  return {
    name: planet?.name || 'Unknown',
    sign,
    nakshatra,
    pada,
    degree,
    degreeDisplay,
    longitude,
    retrograde: planet?.isRetrograde === true || planet?.retrograde === true,
    house: typeof planet?.house === 'number' ? planet.house : null,
  };
}

/**
 * Build detail records for a list of planets, sorted by longitude
 */
export function buildPlanetDetails(planets: any[] | undefined | null): PlanetPositionDetail[] {
  if (!Array.isArray(planets)) {
    return [];
  }

  return planets
    .map(buildPlanetDetail)
    .sort((a, b) => (a.longitude ?? 0) - (b.longitude ?? 0));
}
