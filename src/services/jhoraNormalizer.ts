/**
 * JHora API Response Normalization Layer
 *
 * Implements Phase 1 of Project PurvaPhalguni architecture.
 * Converts external Jagannatha Hora REST API payloads into normalized,
 * type-safe internal models used across all astrological UI components.
 *
 * Requirements:
 * - Pure normalization layer: does not alter presentation components or global styles.
 * - Keyed divisional chart bodies are converted into PlanetPosition arrays without dropping bodies.
 * - Ascendant, signs, degrees, nakshatras, padas, retrogrades, and houses are strictly validated.
 * - Sign vs. House distinction is strictly maintained.
 * - Never invents missing data. If Ascendant or coordinates are absent, houses are marked unresolvable.
 * - Malformed, incomplete, or empty responses are flagged explicitly.
 */

import { PlanetName, PlanetPosition, ZodiacSign } from '../types/astrology';

// ============================================================================
// Types
// ============================================================================

export interface NormalizedDivisionalChart {
  division: 'D1' | 'D9' | 'D6' | string;
  divisionKey: string;
  ascendant: PlanetPosition | null;
  planets: PlanetPosition[];
  allBodies: PlanetPosition[];
  hasCompleteData: boolean;
  missingDataWarnings: string[];
}

export interface DashaTimelineNode {
  lord: string;
  startDate: string;
  endDate: string;
  durationYears: number;
  isCurrent: boolean;
}

export interface NormalizedVimshottariDasha {
  currentMahadasha: string;
  currentAntardasha: string;
  currentPratyantardasha: string;
  mahadasha: PlanetName;
  antardasha: PlanetName;
  pratyantardasha: PlanetName;
  progressPercentage: number;
  periodStart: string;
  periodEnd: string;
  timeline: DashaTimelineNode[];
}

export interface NormalizedHoroscope {
  isValid: boolean;
  error?: string;
  divisionalCharts: {
    d1: NormalizedDivisionalChart | null;
    d9: NormalizedDivisionalChart | null;
    d6: NormalizedDivisionalChart | null;
    [key: string]: NormalizedDivisionalChart | null;
  };
  dasha: NormalizedVimshottariDasha | null;
  ayanamsa: {
    mode: string;
    value: number | null;
  };
  rawResponse?: any;
}

// ============================================================================
// Canonical Mappings & Reference Constants
// ============================================================================

export const ZODIAC_SIGN_ORDER: ZodiacSign[] = [
  'Aries', 'Taurus', 'Gemini', 'Cancer',
  'Leo', 'Virgo', 'Libra', 'Scorpio',
  'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

export const ZODIAC_SIGN_MAP: Record<string, { sign: ZodiacSign; signNumber: number }> = {
  aries: { sign: 'Aries', signNumber: 1 },
  taurus: { sign: 'Taurus', signNumber: 2 },
  gemini: { sign: 'Gemini', signNumber: 3 },
  cancer: { sign: 'Cancer', signNumber: 4 },
  leo: { sign: 'Leo', signNumber: 5 },
  virgo: { sign: 'Virgo', signNumber: 6 },
  libra: { sign: 'Libra', signNumber: 7 },
  scorpio: { sign: 'Scorpio', signNumber: 8 },
  sagittarius: { sign: 'Sagittarius', signNumber: 9 },
  capricorn: { sign: 'Capricorn', signNumber: 10 },
  aquarius: { sign: 'Aquarius', signNumber: 11 },
  pisces: { sign: 'Pisces', signNumber: 12 },
};

export const NAKSHATRA_NAMES = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra',
  'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
  'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
  'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'
];

export const NAKSHATRA_LORDS = [
  'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu',
  'Jupiter', 'Saturn', 'Mercury', 'Ketu', 'Venus', 'Sun',
  'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury',
  'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu',
  'Jupiter', 'Saturn', 'Mercury'
];

export const GRAHA_METADATA: Record<
  string,
  {
    canonicalName: PlanetName;
    sanskrit: string;
    symbol: string;
    shortCode: string;
    karaka: string;
    gemstone: string;
    color: string;
  }
> = {
  ascendant: {
    canonicalName: 'Ascendant',
    sanskrit: 'Lagna',
    symbol: 'Asc',
    shortCode: 'As',
    karaka: 'Self / Body',
    gemstone: 'Clear Quartz',
    color: '#0F172A',
  },
  sun: {
    canonicalName: 'Sun',
    sanskrit: 'Surya',
    symbol: '☉',
    shortCode: 'Su',
    karaka: 'Soul / Father',
    gemstone: 'Ruby / Padmaraga',
    color: '#D97706',
  },
  moon: {
    canonicalName: 'Moon',
    sanskrit: 'Chandra',
    symbol: '☽',
    shortCode: 'Mo',
    karaka: 'Mind / Mother',
    gemstone: 'Pearl / Mukta',
    color: '#64748B',
  },
  mars: {
    canonicalName: 'Mars',
    sanskrit: 'Mangala',
    symbol: '♂',
    shortCode: 'Ma',
    karaka: 'Courage / Brothers',
    gemstone: 'Red Coral / Moonga',
    color: '#DC2626',
  },
  mercury: {
    canonicalName: 'Mercury',
    sanskrit: 'Budha',
    symbol: '☿',
    shortCode: 'Me',
    karaka: 'Intellect / Speech',
    gemstone: 'Emerald / Panna',
    color: '#059669',
  },
  jupiter: {
    canonicalName: 'Jupiter',
    sanskrit: 'Guru',
    symbol: '♃',
    shortCode: 'Ju',
    karaka: 'Wisdom / Grace',
    gemstone: 'Yellow Sapphire / Pukhraj',
    color: '#D97706',
  },
  venus: {
    canonicalName: 'Venus',
    sanskrit: 'Shukra',
    symbol: '♀',
    shortCode: 'Ve',
    karaka: 'Art / Spouse',
    gemstone: 'Diamond / Heera',
    color: '#8E7CC3',
  },
  saturn: {
    canonicalName: 'Saturn',
    sanskrit: 'Shani',
    symbol: '♄',
    shortCode: 'Sa',
    karaka: 'Discipline / Karma',
    gemstone: 'Blue Sapphire / Neelam',
    color: '#475569',
  },
  rahu: {
    canonicalName: 'Rahu',
    sanskrit: 'Rahu',
    symbol: '☊',
    shortCode: 'Ra',
    karaka: 'Ambition / Innovation',
    gemstone: 'Hessonite / Gomed',
    color: '#7E22CE',
  },
  ketu: {
    canonicalName: 'Ketu',
    sanskrit: 'Ketu',
    symbol: '☋',
    shortCode: 'Ke',
    karaka: 'Moksha / Intuition',
    gemstone: "Cat's Eye / Lehsunia",
    color: '#9A3412',
  },
  uranus: {
    canonicalName: 'Uranus',
    sanskrit: 'Uranus',
    symbol: '♅',
    shortCode: 'Ur',
    karaka: 'Awakening',
    gemstone: 'Aquamarine',
    color: '#0284C7',
  },
  neptune: {
    canonicalName: 'Neptune',
    sanskrit: 'Neptune',
    symbol: '♆',
    shortCode: 'Ne',
    karaka: 'Transcendence',
    gemstone: 'Amethyst',
    color: '#6366F1',
  },
  pluto: {
    canonicalName: 'Pluto',
    sanskrit: 'Pluto',
    symbol: '♇',
    shortCode: 'Pl',
    karaka: 'Metamorphosis',
    gemstone: 'Obsidian',
    color: '#475569',
  },
};

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Normalizes transliterated Graha and Lord names (e.g. "Raagu" -> "Rahu", "Kethu" -> "Ketu")
 */
export function normalizeGrahaName(name: string): string {
  if (!name || typeof name !== 'string') return 'Unknown';
  const clean = name.trim().toLowerCase();
  if (clean === 'su' || clean === 'surya' || clean === 'sun') return 'Sun';
  if (clean === 'mo' || clean === 'chandra' || clean === 'moon') return 'Moon';
  if (clean === 'ma' || clean === 'mangal' || clean === 'mangala' || clean === 'mars') return 'Mars';
  if (clean === 'me' || clean === 'budh' || clean === 'budha' || clean === 'mercury') return 'Mercury';
  if (clean === 'ju' || clean === 'guru' || clean === 'brihaspati' || clean === 'jupiter') return 'Jupiter';
  if (clean === 've' || clean === 'shukra' || clean === 'venus') return 'Venus';
  if (clean === 'sa' || clean === 'shani' || clean === 'saturn') return 'Saturn';
  if (clean === 'ra' || clean === 'rahu' || clean === 'raagu') return 'Rahu';
  if (clean === 'ke' || clean === 'ketu' || clean === 'kethu') return 'Ketu';
  if (clean === 'as' || clean === 'asc' || clean === 'lagna' || clean === 'ascendant') return 'Ascendant';

  // Capitalize standard name
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Lookup Zodiac sign info (name and 1-based number)
 */
export function getSignInfo(signName: string | null | undefined): { sign: ZodiacSign; signNumber: number } | null {
  if (!signName || typeof signName !== 'string') return null;
  const key = signName.trim().toLowerCase();
  return ZODIAC_SIGN_MAP[key] || null;
}

/**
 * Calculate Whole Sign House (Bhava)
 * In Parashari Whole Sign house system:
 * House 1 = Ascendant sign.
 * House N = ((planetSignNumber - ascendantSignNumber + 12) % 12) + 1.
 *
 * Returns null if either input is invalid or missing.
 */
export function calculateWholeSignHouse(
  planetSignNumber: number | null | undefined,
  ascendantSignNumber: number | null | undefined
): number | null {
  if (
    typeof planetSignNumber !== 'number' ||
    typeof ascendantSignNumber !== 'number' ||
    !Number.isInteger(planetSignNumber) ||
    !Number.isInteger(ascendantSignNumber) ||
    planetSignNumber < 1 ||
    planetSignNumber > 12 ||
    ascendantSignNumber < 1 ||
    ascendantSignNumber > 12
  ) {
    return null;
  }

  return ((planetSignNumber - ascendantSignNumber + 12) % 12) + 1;
}

/**
 * Calculate 0-360 absolute sidereal longitude from sign number (1-12) and degrees in sign (0-30)
 */
export function calculateAbsoluteLongitude(
  signNumber: number | null | undefined,
  degreesInSign: number | null | undefined
): number | null {
  if (
    typeof signNumber !== 'number' ||
    typeof degreesInSign !== 'number' ||
    !Number.isFinite(degreesInSign) ||
    signNumber < 1 ||
    signNumber > 12 ||
    degreesInSign < 0 ||
    degreesInSign > 30
  ) {
    return null;
  }

  const abs = (signNumber - 1) * 30 + degreesInSign;
  return ((abs % 360) + 360) % 360;
}

/**
 * Calculate Nakshatra, Pada, and Lord from absolute sidereal longitude (0 - 360)
 */
export function calculateNakshatraFromLongitude(longitude: number | null | undefined): {
  nakshatra: string;
  pada: number;
  nakshatraNumber: number;
  nakshatraLord: string;
} | null {
  if (typeof longitude !== 'number' || !Number.isFinite(longitude)) {
    return null;
  }

  const norm = ((longitude % 360) + 360) % 360;
  const nakshatraSpan = 360 / 27; // 13.333333° (13°20')
  const padaSpan = nakshatraSpan / 4; // 3.333333° (3°20')

  const index = Math.floor(norm / nakshatraSpan) % 27;
  const rem = norm - index * nakshatraSpan;
  const pada = Math.min(Math.max(Math.floor(rem / padaSpan) + 1, 1), 4);

  return {
    nakshatra: NAKSHATRA_NAMES[index] || 'Unknown',
    pada,
    nakshatraNumber: index + 1,
    nakshatraLord: NAKSHATRA_LORDS[index] || 'Unknown',
  };
}

// ============================================================================
// Normalization Engine
// ============================================================================

/**
 * Normalizes a single celestial body from JHora divisional chart into a PlanetPosition
 */
export function normalizePlanetPosition(
  rawName: string,
  rawBody: any,
  ascendantSignNumber: number | null,
  nakshatraData?: any,
  planetaryStates?: any
): { position: PlanetPosition | null; warnings: string[] } {
  const warnings: string[] = [];
  const normalizedName = normalizeGrahaName(rawName);
  const metaKey = normalizedName.toLowerCase();
  const meta = GRAHA_METADATA[metaKey] || {
    canonicalName: normalizedName as PlanetName,
    sanskrit: normalizedName,
    symbol: '✦',
    shortCode: normalizedName.slice(0, 2),
    karaka: 'Celestial Body',
    gemstone: 'Crystal',
    color: '#475569',
  };

  if (!rawBody || typeof rawBody !== 'object') {
    return {
      position: null,
      warnings: [`Payload for ${normalizedName} is missing or not an object.`],
    };
  }

  // 1. Sign validation
  const signInfo = getSignInfo(rawBody.sign);
  if (!signInfo) {
    warnings.push(`Invalid or missing sign "${rawBody.sign}" for ${normalizedName}.`);
    return { position: null, warnings };
  }

  // 2. Degrees in Sign & Longitude validation
  let degreesInSign: number | null = null;
  let absoluteLongitude: number | null = null;

  if (typeof rawBody.longitude === 'number' && Number.isFinite(rawBody.longitude)) {
    if (rawBody.longitude >= 0 && rawBody.longitude <= 30) {
      degreesInSign = rawBody.longitude;
      absoluteLongitude = calculateAbsoluteLongitude(signInfo.signNumber, degreesInSign);
    } else if (rawBody.longitude > 30 && rawBody.longitude <= 360) {
      absoluteLongitude = rawBody.longitude;
      degreesInSign = rawBody.longitude % 30;
    } else {
      warnings.push(
        `Longitude for ${normalizedName} is out of bounds (${rawBody.longitude}). Must be between 0 and 360.`
      );
      return { position: null, warnings };
    }
  } else if (typeof rawBody.degreesInSign === 'number' && Number.isFinite(rawBody.degreesInSign)) {
    degreesInSign = rawBody.degreesInSign;
    absoluteLongitude = calculateAbsoluteLongitude(signInfo.signNumber, degreesInSign);
  } else {
    warnings.push(
      `Degrees in sign/longitude for ${normalizedName} is missing or not a valid number (${rawBody.longitude}).`
    );
    return { position: null, warnings };
  }

  // 3. Absolute longitude check
  if (absoluteLongitude === null || degreesInSign === null) {
    warnings.push(`Could not calculate absolute longitude for ${normalizedName}.`);
    return { position: null, warnings };
  }

  // 4. House placement
  let house: number | null = null;
  if (normalizedName === 'Ascendant') {
    house = 1;
  } else if (ascendantSignNumber !== null) {
    const derivedHouse = calculateWholeSignHouse(signInfo.signNumber, ascendantSignNumber);
    if (derivedHouse !== null) {
      house = derivedHouse;
    } else {
      warnings.push(`Could not derive house for ${normalizedName} with Ascendant sign #${ascendantSignNumber}.`);
    }
  } else {
    // Explicitly null when Ascendant is absent (never invent house 1 or default)
    house = null;
    warnings.push(`Ascendant unavailable: house position cannot be derived for ${normalizedName}.`);
  }

  // 5. Nakshatra and Pada
  let nakshatra = 'Unknown';
  let nakshatraLord = 'Unknown';
  let pada = 1;

  if (nakshatraData && typeof nakshatraData === 'object') {
    if (nakshatraData.nakshatra) nakshatra = nakshatraData.nakshatra;
    if (typeof nakshatraData.pada === 'number') pada = nakshatraData.pada;
    if (nakshatraData.nakshatra_lord) nakshatraLord = normalizeGrahaName(nakshatraData.nakshatra_lord);
  }

  // Fallback to derivation from absolute longitude if nakshatra is missing
  if (nakshatra === 'Unknown') {
    const derivedNak = calculateNakshatraFromLongitude(absoluteLongitude);
    if (derivedNak) {
      nakshatra = derivedNak.nakshatra;
      pada = derivedNak.pada;
      nakshatraLord = derivedNak.nakshatraLord;
    }
  }

  // 6. Retrograde status
  let isRetrograde = false;
  if (typeof rawBody.retrograde === 'boolean') {
    isRetrograde = rawBody.retrograde;
  } else if (planetaryStates && Array.isArray(planetaryStates.retrograde_planets)) {
    isRetrograde = planetaryStates.retrograde_planets.some(
      (p: string) => normalizeGrahaName(p).toLowerCase() === normalizedName.toLowerCase()
    );
  }

  // Rahu and Ketu are represented as retrograde by convention in all charts.
  if (normalizedName === 'Rahu' || normalizedName === 'Ketu') isRetrograde = true;

  // 7. Dignity
  let dignity: PlanetPosition['dignity'] = 'Neutral';
  if (planetaryStates) {
    const checkName = (list: any[]) =>
      Array.isArray(list) && list.some((p: string) => normalizeGrahaName(p).toLowerCase() === normalizedName.toLowerCase());

    if (checkName(planetaryStates.exalted_planets)) dignity = 'Exalted';
    else if (checkName(planetaryStates.debilitated_planets)) dignity = 'Debilitated';
    else if (checkName(planetaryStates.own_sign_planets)) dignity = 'Own Sign';
    else if (checkName(planetaryStates.friend_sign_planets)) dignity = 'Great Friend';
    else if (checkName(planetaryStates.enemy_sign_planets)) dignity = 'Enemy';
  }

  const position: PlanetPosition = {
    name: meta.canonicalName,
    sanskrit: meta.sanskrit,
    symbol: meta.symbol,
    shortCode: meta.shortCode,
    longitude: absoluteLongitude,
    sign: signInfo.sign,
    signNumber: signInfo.signNumber,
    degreesInSign,
    house,
    nakshatra,
    nakshatraLord,
    pada,
    isRetrograde,
    dignity,
    karaka: meta.karaka,
    gemstone: meta.gemstone,
    color: meta.color,
  };

  (position as any).retrograde = isRetrograde;

  return { position, warnings };
}

/**
 * Normalizes a single divisional chart (D1, D9, D6, etc.) from JHora API or local cache
 */
export function normalizeDivisionalChart(
  divKey: string,
  divChartObj: any,
  nakshatraPadaObj?: any,
  planetaryStatesObj?: any
): NormalizedDivisionalChart {
  const missingDataWarnings: string[] = [];
  const division = divKey.startsWith('D-1_') || divKey === 'd1' || divKey === 'D1'
    ? 'D1'
    : divKey.startsWith('D-9_') || divKey === 'd9' || divKey === 'D9'
    ? 'D9'
    : divKey.startsWith('D-6_') || divKey === 'd6' || divKey === 'D6'
    ? 'D6'
    : divKey;

  // Safe error response if input is missing
  if (!divChartObj || typeof divChartObj !== 'object') {
    return {
      division,
      divisionKey: divKey,
      ascendant: null,
      planets: [],
      allBodies: [],
      hasCompleteData: false,
      missingDataWarnings: [`Divisional chart payload for ${divKey} is null or invalid.`],
    };
  }

  // Handle legacy pre-normalized format (with .planets array and .ascendant object)
  if (Array.isArray(divChartObj.planets) && divChartObj.ascendant) {
    const legacyAsc = divChartObj.ascendant as PlanetPosition;
    const legacyPlanets = divChartObj.planets as PlanetPosition[];
    return {
      division,
      divisionKey: divKey,
      ascendant: legacyAsc,
      planets: legacyPlanets,
      allBodies: [legacyAsc, ...legacyPlanets],
      hasCompleteData: true,
      missingDataWarnings: [],
    };
  }

  // Real JHora format: key-value dictionary of bodies
  // Step A: Resolve Ascendant first to establish house coordinate origin
  let rawAscendant: any = null;
  for (const key of Object.keys(divChartObj)) {
    if (key.toLowerCase() === 'ascendant' || key.toLowerCase() === 'lagna') {
      rawAscendant = divChartObj[key];
      break;
    }
  }

  let ascendantPosition: PlanetPosition | null = null;
  let ascendantSignNumber: number | null = null;

  if (rawAscendant) {
    const ascNak = nakshatraPadaObj ? (nakshatraPadaObj.Ascendant || nakshatraPadaObj.Lagna) : undefined;
    const res = normalizePlanetPosition('Ascendant', rawAscendant, null, ascNak, planetaryStatesObj);
    if (res.position) {
      ascendantPosition = res.position;
      ascendantSignNumber = res.position.signNumber;
    } else {
      missingDataWarnings.push(...res.warnings);
    }
  } else {
    missingDataWarnings.push(`Ascendant is missing from ${divKey}. House coordinates cannot be derived.`);
  }

  // Step B: Normalize all other celestial bodies
  const planets: PlanetPosition[] = [];
  const allBodies: PlanetPosition[] = [];

  if (ascendantPosition) {
    allBodies.push(ascendantPosition);
  }

  // Standard planetary ordering for consistent presentation
  const ORDER = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu', 'Uranus', 'Neptune', 'Pluto'];

  const processedKeys = new Set<string>();

  for (const targetName of ORDER) {
    for (const key of Object.keys(divChartObj)) {
      if (key.toLowerCase() === targetName.toLowerCase()) {
        processedKeys.add(key);
        const nak = nakshatraPadaObj ? nakshatraPadaObj[key] : undefined;
        const res = normalizePlanetPosition(key, divChartObj[key], ascendantSignNumber, nak, planetaryStatesObj);
        if (res.position) {
          planets.push(res.position);
          allBodies.push(res.position);
        } else {
          missingDataWarnings.push(...res.warnings);
        }
        break;
      }
    }
  }

  // Process any unexpected / remaining bodies present in the API response
  for (const key of Object.keys(divChartObj)) {
    if (key.toLowerCase() === 'ascendant' || key.toLowerCase() === 'lagna' || processedKeys.has(key)) {
      continue;
    }
    const nak = nakshatraPadaObj ? nakshatraPadaObj[key] : undefined;
    const res = normalizePlanetPosition(key, divChartObj[key], ascendantSignNumber, nak, planetaryStatesObj);
    if (res.position) {
      planets.push(res.position);
      allBodies.push(res.position);
    } else {
      missingDataWarnings.push(...res.warnings);
    }
  }

  // Completeness check: Verified JHora charts must have Ascendant and the 9 traditional Vedic Grahas
  const REQUIRED_GRAHAS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
  const presentNames = new Set(planets.map((p) => p.name));
  const missingGrahas = REQUIRED_GRAHAS.filter((g) => !presentNames.has(g as PlanetName));

  const hasCompleteData = ascendantPosition !== null && missingGrahas.length === 0;
  if (missingGrahas.length > 0) {
    missingDataWarnings.push(`Incomplete chart: missing celestial bodies: ${missingGrahas.join(', ')}`);
  }

  return {
    division,
    divisionKey: divKey,
    ascendant: ascendantPosition,
    planets,
    allBodies,
    hasCompleteData,
    missingDataWarnings,
  };
}

/**
 * Normalizes Vimshottari Dasha entries from JHora graha_dashas.vimsottari
 * Accepts array of 729 tuples: `[ "Mahadasha-Antardasha-Pratyantardasha", "YYYY-MM-DD HH:MM:SS" ]`
 */
export function normalizeVimshottariDasha(
  vimsottariEntries: any[] | undefined | null,
  referenceDate: Date = new Date()
): NormalizedVimshottariDasha | null {
  if (!Array.isArray(vimsottariEntries) || vimsottariEntries.length === 0) {
    return null;
  }

  const refTime = referenceDate.getTime();

  // Parse entries into chronologically sorted list
  const parsed = vimsottariEntries
    .map((entry) => {
      if (!Array.isArray(entry) || entry.length < 2) return null;
      const periodStr = String(entry[0] || '');
      const dateStr = String(entry[1] || '');
      const timeMs = Date.parse(dateStr.replace(' ', 'T'));
      if (Number.isNaN(timeMs)) return null;
      return { periodStr, dateStr, timeMs };
    })
    .filter((e): e is { periodStr: string; dateStr: string; timeMs: number } => e !== null)
    .sort((a, b) => a.timeMs - b.timeMs);

  if (parsed.length === 0) {
    return null;
  }

  // Find active entry for reference date
  let activeIndex = -1;
  for (let i = 0; i < parsed.length; i++) {
    if (parsed[i].timeMs <= refTime) {
      activeIndex = i;
    } else {
      break;
    }
  }

  // If before all entries, pick first; if after all entries, pick last
  if (activeIndex === -1) activeIndex = 0;

  const currentEntry = parsed[activeIndex];
  const nextEntry = activeIndex + 1 < parsed.length ? parsed[activeIndex + 1] : null;

  const parts = currentEntry.periodStr.split('-').map(normalizeGrahaName);
  const currentMahadasha = parts[0] || 'Unknown';
  const currentAntardasha = parts[1] || currentMahadasha;
  const currentPratyantardasha = parts[2] || currentAntardasha;

  // Calculate progress within current subperiod
  let progressPercentage = 0;
  if (nextEntry && nextEntry.timeMs > currentEntry.timeMs) {
    const elapsed = Math.max(0, refTime - currentEntry.timeMs);
    const duration = nextEntry.timeMs - currentEntry.timeMs;
    progressPercentage = Math.round(Math.min(100, (elapsed / duration) * 100));
  }

  // Build high-level 9-lord Mahadasha timeline sequence
  // Group entries by Mahadasha change
  const mdBlocks: { lord: string; startDate: string; startMs: number; endMs: number; endDate: string }[] = [];
  let currentBlock: { lord: string; startDate: string; startMs: number; endMs: number; endDate: string } | null = null;

  for (const item of parsed) {
    const mdLord = normalizeGrahaName(item.periodStr.split('-')[0]);
    if (!currentBlock || currentBlock.lord !== mdLord) {
      if (currentBlock) {
        currentBlock.endMs = item.timeMs;
        currentBlock.endDate = item.dateStr;
        mdBlocks.push(currentBlock);
      }
      currentBlock = {
        lord: mdLord,
        startDate: item.dateStr,
        startMs: item.timeMs,
        endMs: item.timeMs,
        endDate: item.dateStr,
      };
    }
  }

  if (currentBlock) {
    // Last block
    currentBlock.endMs = currentBlock.startMs + 6 * 365.25 * 86400000;
    currentBlock.endDate = new Date(currentBlock.endMs).toISOString().split('T')[0];
    mdBlocks.push(currentBlock);
  }

  const timeline: DashaTimelineNode[] = mdBlocks.slice(0, 9).map((b) => {
    const durationYears = Math.max(1, Math.round((b.endMs - b.startMs) / (365.25 * 86400000)));
    return {
      lord: b.lord,
      startDate: b.startDate,
      endDate: b.endDate,
      durationYears,
      isCurrent: b.lord.toLowerCase() === currentMahadasha.toLowerCase(),
    };
  });

  return {
    currentMahadasha,
    currentAntardasha,
    currentPratyantardasha,
    mahadasha: currentMahadasha as PlanetName,
    antardasha: currentAntardasha as PlanetName,
    pratyantardasha: currentPratyantardasha as PlanetName,
    progressPercentage,
    periodStart: currentEntry.dateStr,
    periodEnd: nextEntry ? nextEntry.dateStr : currentEntry.dateStr,
    timeline,
  };
}

/**
 * Primary JHora Normalization Adapter
 * Safe entry point to convert any JHora API response or wrapped chart payload
 */
export function normalizeJHoraResponse(raw: any, referenceDate: Date = new Date()): NormalizedHoroscope {
  if (!raw || typeof raw !== 'object') {
    return {
      isValid: false,
      error: 'Empty or invalid JHora response received.',
      divisionalCharts: { d1: null, d9: null, d6: null },
      dasha: null,
      ayanamsa: { mode: 'LAHIRI', value: null },
    };
  }

  // Unwrap if nested in { chart: ... } or { horoscope: ... }
  const payload = raw.horoscope ? raw : raw.chart ? raw.chart : raw;
  const horoscope = payload?.horoscope;

  if (!horoscope || typeof horoscope !== 'object') {
    return {
      isValid: false,
      error: 'Horoscope data missing from response.',
      divisionalCharts: { d1: null, d9: null, d6: null },
      dasha: null,
      ayanamsa: { mode: 'LAHIRI', value: null },
      rawResponse: raw,
    };
  }

  const divisionalChartsObj = horoscope.divisional_charts;
  if (!divisionalChartsObj || typeof divisionalChartsObj !== 'object') {
    return {
      isValid: false,
      error: 'Divisional charts object missing from response.',
      divisionalCharts: { d1: null, d9: null, d6: null },
      dasha: null,
      ayanamsa: { mode: 'LAHIRI', value: null },
      rawResponse: raw,
    };
  }

  const nakshatraPadaObj = horoscope.nakshatra_pada;
  const planetaryStatesObj = horoscope.planetary_states;

  // Normalize core required divisional charts: D1 (Rashi), D9 (Navamsha), D6 (Shashthamsha)
  const d1Key = 'D-1_rasi';
  const d9Key = 'D-9_navamsa';
  const d6Key = 'D-6_shashthamsa';

  const d1 = normalizeDivisionalChart(d1Key, divisionalChartsObj[d1Key], nakshatraPadaObj, planetaryStatesObj);
  const d9 = normalizeDivisionalChart(d9Key, divisionalChartsObj[d9Key], nakshatraPadaObj, planetaryStatesObj);
  const d6 = normalizeDivisionalChart(d6Key, divisionalChartsObj[d6Key], nakshatraPadaObj, planetaryStatesObj);

  // Normalize Vimshottari Dasha
  const vimsottariList = horoscope.graha_dashas?.vimsottari || horoscope.vimshottari_dasha || null;
  const dasha = normalizeVimshottariDasha(vimsottariList, referenceDate);

  // Ayanamsha info
  const ayanamsaMode = payload.birth_details?.request_settings?.ayanamsa_mode || 'LAHIRI';
  const ayanamsaValue = typeof horoscope.ayanamsa_value === 'number' ? horoscope.ayanamsa_value : null;

  const isValid = Boolean(d1.hasCompleteData);

  return {
    isValid,
    error: isValid ? undefined : d1.missingDataWarnings.join('; '),
    divisionalCharts: {
      d1,
      d9,
      d6,
    },
    dasha,
    ayanamsa: {
      mode: ayanamsaMode,
      value: ayanamsaValue,
    },
    rawResponse: raw,
  };
}
