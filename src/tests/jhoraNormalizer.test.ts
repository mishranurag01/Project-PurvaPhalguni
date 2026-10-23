import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeJHoraResponse,
  normalizeDivisionalChart,
  normalizePlanetPosition,
  normalizeVimshottariDasha,
  calculateWholeSignHouse,
  calculateAbsoluteLongitude,
  calculateNakshatraFromLongitude,
  normalizeGrahaName,
  getSignInfo,
} from '../services/jhoraNormalizer';

describe('JHora Normalization Layer & UI Data Structure Suite', () => {
  describe('Helper Functions & House Mathematics', () => {
    it('normalizes transliterated Graha and Lord names accurately', () => {
      assert.equal(normalizeGrahaName('surya'), 'Sun');
      assert.equal(normalizeGrahaName('chandra'), 'Moon');
      assert.equal(normalizeGrahaName('mangal'), 'Mars');
      assert.equal(normalizeGrahaName('mangala'), 'Mars');
      assert.equal(normalizeGrahaName('budha'), 'Mercury');
      assert.equal(normalizeGrahaName('guru'), 'Jupiter');
      assert.equal(normalizeGrahaName('brihaspati'), 'Jupiter');
      assert.equal(normalizeGrahaName('shukra'), 'Venus');
      assert.equal(normalizeGrahaName('shani'), 'Saturn');
      assert.equal(normalizeGrahaName('raagu'), 'Rahu');
      assert.equal(normalizeGrahaName('kethu'), 'Ketu');
      assert.equal(normalizeGrahaName('lagna'), 'Ascendant');
    });

    it('resolves zodiac signs and 1-based sign indices accurately', () => {
      const aries = getSignInfo('Aries');
      assert.equal(aries?.sign, 'Aries');
      assert.equal(aries?.signNumber, 1);

      const leo = getSignInfo('leo');
      assert.equal(leo?.sign, 'Leo');
      assert.equal(leo?.signNumber, 5);

      const pisces = getSignInfo('PISCES');
      assert.equal(pisces?.sign, 'Pisces');
      assert.equal(pisces?.signNumber, 12);

      assert.equal(getSignInfo('UnknownSign'), null);
      assert.equal(getSignInfo(null), null);
    });

    it('calculates Whole Sign Houses (Bhava) without conflating sign with house', () => {
      // If Ascendant is Leo (sign 5):
      // House 1 is Leo (sign 5)
      assert.equal(calculateWholeSignHouse(5, 5), 1);
      // House 2 is Virgo (sign 6)
      assert.equal(calculateWholeSignHouse(6, 5), 2);
      // House 3 is Libra (sign 7)
      assert.equal(calculateWholeSignHouse(7, 5), 3);
      // House 9 is Aries (sign 1) -> (1 - 5 + 12)%12 + 1 = 8 + 1 = 9
      assert.equal(calculateWholeSignHouse(1, 5), 9);
      // House 12 is Cancer (sign 4) -> (4 - 5 + 12)%12 + 1 = 11 + 1 = 12
      assert.equal(calculateWholeSignHouse(4, 5), 12);
    });

    it('returns null for whole sign house when ascendant or planet sign is invalid (no invented houses)', () => {
      assert.equal(calculateWholeSignHouse(null, 5), null);
      assert.equal(calculateWholeSignHouse(3, null), null);
      assert.equal(calculateWholeSignHouse(13, 5), null);
      assert.equal(calculateWholeSignHouse(0, 5), null);
    });

    it('calculates absolute sidereal longitude and nakshatra pada correctly', () => {
      // 0° Aries = 0°
      const absAries0 = calculateAbsoluteLongitude(1, 0);
      assert.equal(absAries0, 0);
      const nak0 = calculateNakshatraFromLongitude(absAries0);
      assert.equal(nak0?.nakshatra, 'Ashwini');
      assert.equal(nak0?.pada, 1);
      assert.equal(nak0?.nakshatraLord, 'Ketu');

      // 10° Taurus = (2 - 1) * 30 + 10 = 40°
      const absTaurus10 = calculateAbsoluteLongitude(2, 10);
      assert.equal(absTaurus10, 40);
      const nakTaurus = calculateNakshatraFromLongitude(absTaurus10);
      // 40 / 13.333333 = 3 -> index 3 is Rohini
      assert.equal(nakTaurus?.nakshatra, 'Rohini');
      assert.equal(nakTaurus?.nakshatraLord, 'Moon');

      // Out of bounds degrees
      assert.equal(calculateAbsoluteLongitude(1, 35), null);
      assert.equal(calculateAbsoluteLongitude(13, 10), null);
      assert.equal(calculateNakshatraFromLongitude(null), null);
    });
  });

  describe('normalizePlanetPosition & Dignities', () => {
    it('normalizes celestial body with complete metadata, badges, and retrogrades', () => {
      const rawSun = {
        sign: 'Leo',
        longitude: 15.5,
        retrograde: false,
      };

      const { position, warnings } = normalizePlanetPosition('Surya', rawSun, 5); // Ascendant in Leo
      assert.ok(position);
      assert.equal(warnings.length, 0);
      assert.equal(position.name, 'Sun');
      assert.equal(position.sanskrit, 'Surya');
      assert.equal(position.sign, 'Leo');
      assert.equal(position.signNumber, 5);
      assert.equal(position.degreesInSign, 15.5);
      assert.equal(position.house, 1); // Leo with Leo Ascendant = House 1
      assert.equal(position.isRetrograde, false);
      assert.equal(position.karaka, 'Soul / Father');
      assert.equal(position.nakshatra, 'Purva Phalguni');
      assert.equal(position.nakshatraLord, 'Venus');
    });

    it('does not invent house when Ascendant is absent', () => {
      const rawMars = {
        sign: 'Aries',
        longitude: 10.0,
      };

      const { position, warnings } = normalizePlanetPosition('Mars', rawMars, null);
      assert.ok(position);
      assert.equal(position.house, null);
      assert.ok(warnings.some((w) => w.includes('Ascendant unavailable')));
    });

    it('marks retrograde and planetary dignities from planetary_states', () => {
      const rawSaturn = {
        sign: 'Libra',
        longitude: 20.0,
      };
      const planetaryStates = {
        exalted_planets: ['Saturn'],
        retrograde_planets: ['Saturn'],
      };

      const { position } = normalizePlanetPosition('Shani', rawSaturn, 1, undefined, planetaryStates);
      assert.ok(position);
      assert.equal(position.isRetrograde, true);
      assert.equal(position.dignity, 'Exalted');
      assert.equal(position.house, 7); // Libra (sign 7) with Aries Ascendant (sign 1) = House 7
    });
  });

  describe('normalizeDivisionalChart (D1, D9, D6)', () => {
    const mockD1Payload = {
      Ascendant: { sign: 'Taurus', longitude: 12.4 },
      Sun: { sign: 'Leo', longitude: 5.2 },
      Moon: { sign: 'Cancer', longitude: 18.3 },
      Mars: { sign: 'Aries', longitude: 22.1 },
      Mercury: { sign: 'Virgo', longitude: 10.0 },
      Jupiter: { sign: 'Sagittarius', longitude: 8.7 },
      Venus: { sign: 'Pisces', longitude: 27.5 },
      Saturn: { sign: 'Aquarius', longitude: 14.9 },
      Rahu: { sign: 'Pisces', longitude: 2.1 },
      Ketu: { sign: 'Virgo', longitude: 2.1 },
    };

    it('correctly parses verified JHora D1 divisional chart', () => {
      const chart = normalizeDivisionalChart('D-1_rasi', mockD1Payload);
      assert.equal(chart.division, 'D1');
      assert.equal(chart.hasCompleteData, true);
      assert.ok(chart.ascendant);
      assert.equal(chart.ascendant?.sign, 'Taurus');
      assert.equal(chart.ascendant?.house, 1);
      assert.equal(chart.planets.length, 9);

      // Verify Sun in Leo (sign 5) with Taurus Ascendant (sign 2):
      // (5 - 2 + 12)%12 + 1 = 4 (House 4)
      const sun = chart.planets.find((p) => p.name === 'Sun');
      assert.ok(sun);
      assert.equal(sun.house, 4);
      assert.equal(sun.sign, 'Leo');
    });

    it('returns clear incomplete data status when required bodies or ascendant are missing', () => {
      const incomplete = {
        Sun: { sign: 'Leo', longitude: 5.2 },
        // Ascendant missing
      };

      const chart = normalizeDivisionalChart('D-1_rasi', incomplete);
      assert.equal(chart.hasCompleteData, false);
      assert.equal(chart.ascendant, null);
      assert.ok(chart.missingDataWarnings.length > 0);
    });

    it('safely handles null or malformed divisional charts', () => {
      const chart = normalizeDivisionalChart('D-9_navamsa', null);
      assert.equal(chart.hasCompleteData, false);
      assert.equal(chart.planets.length, 0);
      assert.ok(chart.missingDataWarnings[0].includes('null or invalid'));
    });
  });

  describe('normalizeVimshottariDasha', () => {
    const mockVimsottariList = [
      ['Su-Su-Su', '2024-01-01 00:00:00'],
      ['Su-Su-Mo', '2024-01-20 00:00:00'],
      ['Su-Mo-Mo', '2024-05-01 00:00:00'],
      ['Mo-Mo-Mo', '2026-01-01 00:00:00'],
      ['Mo-Mo-Ma', '2026-06-01 00:00:00'],
      ['Ma-Ma-Ma', '2036-01-01 00:00:00'],
      ['Ra-Ra-Ra', '2043-01-01 00:00:00'],
      ['Ju-Ju-Ju', '2061-01-01 00:00:00'],
      ['Sa-Sa-Sa', '2077-01-01 00:00:00'],
      ['Me-Me-Me', '2096-01-01 00:00:00'],
    ];

    it('extracts active Mahadasha, Antardasha, and 9-lord sequence for current reference date', () => {
      const refDate = new Date('2026-03-15T12:00:00Z');
      const dasha = normalizeVimshottariDasha(mockVimsottariList, refDate);
      assert.ok(dasha);
      assert.equal(dasha.currentMahadasha, 'Moon');
      assert.equal(dasha.currentAntardasha, 'Moon');
      assert.equal(dasha.mahadasha, 'Moon');
      assert.ok(dasha.timeline.length > 0);

      // Verify that Moon block in timeline is marked as current
      const currentBlock = dasha.timeline.find((t) => t.isCurrent);
      assert.ok(currentBlock);
      assert.equal(currentBlock.lord, 'Moon');
    });

    it('gracefully handles missing or malformed dasha entries', () => {
      assert.equal(normalizeVimshottariDasha([]), null);
      assert.equal(normalizeVimshottariDasha(null), null);
      assert.equal(normalizeVimshottariDasha([['invalid']] as any), null);
    });
  });

  describe('normalizeJHoraResponse Full Integration', () => {
    const fullMockResponse = {
      birth_details: {
        date: '2026-10-22',
        time: '12:00:00',
        place: 'Varanasi',
        latitude: 25.3176,
        longitude: 82.9739,
        timezone: 5.5,
        request_settings: {
          ayanamsa_mode: 'LAHIRI',
        },
      },
      horoscope: {
        ayanamsa_value: 24.234,
        divisional_charts: {
          'D-1_rasi': {
            Lagna: { sign: 'Virgo', longitude: 14.5 },
            Surya: { sign: 'Libra', longitude: 5.1 },
            Chandra: { sign: 'Aquarius', longitude: 22.4 },
            Mangal: { sign: 'Gemini', longitude: 16.0 },
            Budha: { sign: 'Virgo', longitude: 28.9 },
            Guru: { sign: 'Taurus', longitude: 27.2 },
            Shukra: { sign: 'Scorpio', longitude: 9.3 },
            Shani: { sign: 'Pisces', longitude: 19.8 },
            Raagu: { sign: 'Pisces', longitude: 11.2 },
            Kethu: { sign: 'Virgo', longitude: 11.2 },
          },
          'D-9_navamsa': {
            Lagna: { sign: 'Capricorn', longitude: 10.0 },
            Sun: { sign: 'Sagittarius', longitude: 12.0 },
            Moon: { sign: 'Gemini', longitude: 4.0 },
            Mars: { sign: 'Aries', longitude: 15.0 },
            Mercury: { sign: 'Taurus', longitude: 20.0 },
            Jupiter: { sign: 'Cancer', longitude: 8.0 },
            Venus: { sign: 'Leo', longitude: 25.0 },
            Saturn: { sign: 'Scorpio', longitude: 14.0 },
            Rahu: { sign: 'Aries', longitude: 1.0 },
            Ketu: { sign: 'Libra', longitude: 1.0 },
          },
          'D-6_shashthamsa': {
            Lagna: { sign: 'Aries', longitude: 5.0 },
            Sun: { sign: 'Leo', longitude: 10.0 },
            Moon: { sign: 'Cancer', longitude: 12.0 },
            Mars: { sign: 'Scorpio', longitude: 18.0 },
            Mercury: { sign: 'Virgo', longitude: 22.0 },
            Jupiter: { sign: 'Pisces', longitude: 14.0 },
            Venus: { sign: 'Taurus', longitude: 7.0 },
            Saturn: { sign: 'Capricorn', longitude: 9.0 },
            Rahu: { sign: 'Aquarius', longitude: 3.0 },
            Ketu: { sign: 'Leo', longitude: 3.0 },
          },
        },
        graha_dashas: {
          vimsottari: [
            ['Ju-Ju-Ju', '2020-01-01 00:00:00'],
            ['Ju-Sa-Sa', '2022-01-01 00:00:00'],
            ['Sa-Sa-Sa', '2036-01-01 00:00:00'],
          ],
        },
        planetary_states: {
          exalted_planets: ['Mercury'],
          debilitated_planets: ['Sun'],
          retrograde_planets: ['Jupiter', 'Saturn'],
        },
      },
      engine_revision: 2,
    };

    it('normalizes complete JHora horoscope into internal chart model without dropping bodies', () => {
      const normalized = normalizeJHoraResponse(fullMockResponse, new Date('2026-10-22'));
      assert.equal(normalized.isValid, true);
      assert.equal(normalized.error, undefined);

      // Verify D1
      const d1 = normalized.divisionalCharts.d1;
      assert.ok(d1);
      assert.equal(d1.hasCompleteData, true);
      assert.equal(d1.ascendant?.sign, 'Virgo');
      assert.equal(d1.ascendant?.house, 1);
      assert.equal(d1.planets.length, 9);
      assert.equal(d1.allBodies.length, 10); // Ascendant + 9 grahas

      // Verify D9 and D6
      const d9 = normalized.divisionalCharts.d9;
      assert.ok(d9);
      assert.equal(d9.hasCompleteData, true);

      const d6 = normalized.divisionalCharts.d6;
      assert.ok(d6);
      assert.equal(d6.hasCompleteData, true);

      // Verify Dasha
      assert.ok(normalized.dasha);
      assert.equal(normalized.dasha?.mahadasha, 'Jupiter');

      // Verify retrograde and dignities
      const mercury = d1.planets.find((p) => p.name === 'Mercury');
      assert.equal(mercury?.dignity, 'Exalted');

      const sun = d1.planets.find((p) => p.name === 'Sun');
      assert.equal(sun?.dignity, 'Debilitated');

      const jupiter = d1.planets.find((p) => p.name === 'Jupiter');
      assert.equal(jupiter?.isRetrograde, true);
    });

    it('safely handles empty or malformed top-level payload', () => {
      const emptyNorm = normalizeJHoraResponse(null);
      assert.equal(emptyNorm.isValid, false);
      assert.ok(emptyNorm.error?.includes('Empty or invalid'));

      const badNorm = normalizeJHoraResponse({});
      assert.equal(badNorm.isValid, false);
      assert.ok(badNorm.error?.includes('Horoscope data missing'));
    });
  });
});
