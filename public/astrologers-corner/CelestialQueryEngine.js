(function () {
  const boot = () => {
      const CHEVRON_SVG = `<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
      const PRECESSION_DEG_PER_YR = 50.28796195 / 3600;

      const AYANAMSHAS = [
        { id: "lahiri",   label: "Lahiri",   full: "Lahiri (Chitrapaksha)", j2000: 23.853055 },
        { id: "kp",       label: "KP",       full: "KP (Krishnamurti)",     j2000: 23.758055 },
        { id: "raman",    label: "Raman",    full: "B.V. Raman",            j2000: 22.403889 },
        { id: "tropical", label: "Tropical", full: "Western Tropical",      j2000: 0.0, isTropical: true },
      ];

      function getAyanamsaDeg(id, jd) {
        if (!Number.isFinite(jd)) throw new RangeError("Ayanamsha requires a finite Julian date.");
        const cfg = AYANAMSHAS.find(a => a.id === id) || AYANAMSHAS[0];
        return cfg.isTropical ? 0 : cfg.j2000 + PRECESSION_DEG_PER_YR * ((jd - 2451545.0) / 365.25);
      }

      const PLANETS = [
        { id: "Sun",     glyph: "☉", short: "Su", color: "#b57e22" },
        { id: "Moon",    glyph: "☽", short: "Mo", color: "#5e6f88" },
        { id: "Mars",    glyph: "♂", short: "Ma", color: "#b04942" },
        { id: "Mercury", glyph: "☿", short: "Me", color: "#3d7a64" },
        { id: "Jupiter", glyph: "♃", short: "Ju", color: "#bd7928" },
        { id: "Venus",   glyph: "♀", short: "Ve", color: "#a45a7c" },
        { id: "Saturn",  glyph: "♄", short: "Sa", color: "#585e91" },
        { id: "Rahu",    glyph: "☊", short: "Ra", color: "#686e78", alwaysRetro: true },
        { id: "Ketu",    glyph: "☋", short: "Ke", color: "#7f7a70", alwaysRetro: true },
        { id: "Uranus",  glyph: "♅", short: "Ur", color: "#2f7c8a", isOuter: true },
        { id: "Neptune", glyph: "♆", short: "Ne", color: "#4d67a8", isOuter: true },
        { id: "Pluto",   glyph: "♇", short: "Pl", color: "#7a4d66", isOuter: true },
      ];

      const SIGNS = [
        { short: "Ari", full: "Aries (Mesh)" }, { short: "Tau", full: "Taurus (Vrishabha)" },
        { short: "Gem", full: "Gemini (Mithun)" }, { short: "Can", full: "Cancer (Kark)" },
        { short: "Leo", full: "Leo (Simha)" }, { short: "Vir", full: "Virgo (Kanya)" },
        { short: "Lib", full: "Libra (Tula)" }, { short: "Sco", full: "Scorpio (Vrishchik)" },
        { short: "Sag", full: "Sagittarius (Dhanu)" }, { short: "Cap", full: "Capricorn (Makar)" },
        { short: "Aqu", full: "Aquarius (Kumbh)" }, { short: "Pis", full: "Pisces (Meen)" },
      ];

      const NAKSHATRAS = [
        "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra",
        "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni",
        "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha",
        "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta",
        "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati",
      ];

      // Classical Vedic Dignity Table (0=Ari ... 11=Pis)
      const DIGNITY = {
        Sun:     { exalted: 0,  debil: 6,  own: [4],     moola: [4, 0, 20] },
        Moon:    { exalted: 1,  debil: 7,  own: [3],     moola: [1, 3, 30] },
        Mars:    { exalted: 9,  debil: 3,  own: [0, 7],  moola: [0, 0, 12] },
        Mercury: { exalted: 5,  debil: 11, own: [2, 5],  moola: [5, 15, 20] },
        Jupiter: { exalted: 3,  debil: 9,  own: [8, 11], moola: [8, 0, 10] },
        Venus:   { exalted: 11, debil: 5,  own: [1, 6],  moola: [6, 0, 15] },
        Saturn:  { exalted: 6,  debil: 0,  own: [9, 10], moola: [10, 0, 20] },
      };

      function getPlanetDignity(planetId, signIndex, degInSign) {
        const d = DIGNITY[planetId];
        if (!d) return null;
        if (signIndex === d.exalted) return "exalted";
        if (signIndex === d.debil) return "debil";
        if (d.moola && signIndex === d.moola[0] && degInSign >= d.moola[1] && degInSign < d.moola[2]) return "moola";
        if (d.own.includes(signIndex)) return "own";
        return null;
      }

      const DIGNITY_LABEL = {
        exalted: "Exalted",
        moola: "Moolatrikona",
        own: "Own",
        debil: "Debilitated",
      };

      const PANCHANG_YOGAS = [
        "Vishkambha","Priti","Ayushman","Saubhagya","Shobhana","Atiganda","Sukarma","Dhriti","Shula",
        "Ganda","Vriddhi","Dhruva","Vyaghata","Harshana","Vajra","Siddhi","Vyatipata","Variyan",
        "Parigha","Shiva","Siddha","Sadhya","Shubha","Shukla","Brahma","Indra","Vaidhriti"
      ];
      const PANCHANG_TITHIS = [
        "Pratipada","Dwitiya","Tritiya","Chaturthi","Panchami","Shashthi","Saptami","Ashtami",
        "Navami","Dashami","Ekadashi","Dwadashi","Trayodashi","Chaturdashi","Purnima",
        "Pratipada","Dwitiya","Tritiya","Chaturthi","Panchami","Shashthi","Saptami","Ashtami",
        "Navami","Dashami","Ekadashi","Dwadashi","Trayodashi","Chaturdashi","Amavasya"
      ];
      const MOVABLE_KARANAS = ["Bava","Balava","Kaulava","Taitila","Gara","Vanija","Vishti"];

      const ORBITAL_ELEMENTS = {
        Earth:   [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193,   0.0,
                  0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364,  0.0],
        Mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593,
                  0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
        Venus:   [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255,
                  0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
        Mars:    [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891,
                  0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
        Jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909,
                  -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
        Saturn:  [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448,
                  -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
        Uranus:  [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503,
                  -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
        Neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574,
                  0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
        Pluto:   [39.48211675, 0.24882730, 17.14001206, 238.92903833, 224.06891629, 110.30393684,
                  -0.00031596, 0.00005170, 0.00004818, 145.20780515, -0.04062942, -0.01183482],
      };

      const DEG2RAD = Math.PI / 180;
      const RAD2DEG = 180 / Math.PI;
      const NAK_SPAN = 360 / 27;
      const NAVAMSHA_SPAN = 30 / 9;

      const mod360 = x => ((x % 360) + 360) % 360;
      const msToJD = utcMs => utcMs / 86400000 + 2440587.5;
      const fmtDM = deg => {
        if (!Number.isFinite(deg)) return "—";
        const totalMinutes = Math.round(deg * 60);
        const degrees = Math.floor(totalMinutes / 60);
        const minutes = ((totalMinutes % 60) + 60) % 60;
        return `${degrees}°${String(minutes).padStart(2, "0")}′`;
      };

      function getNakshatrasForSign(signIndex) {
        if (signIndex !== null && signIndex !== undefined && (!Number.isInteger(signIndex) || signIndex < 0 || signIndex > 11)) return [];
        if (signIndex === null || signIndex === undefined) {
          return NAKSHATRAS.map((name, idx) => ({ idx, name, padas: [1, 2, 3, 4] }));
        }
        const map = new Map();
        for (let gp = signIndex * 9; gp < signIndex * 9 + 9; gp++) {
          const nakIdx = Math.floor(gp / 4), pada = (gp % 4) + 1;
          if (!map.has(nakIdx)) map.set(nakIdx, { idx: nakIdx, name: NAKSHATRAS[nakIdx], padas: [] });
          map.get(nakIdx).padas.push(pada);
        }
        return Array.from(map.values());
      }
      function getValidPadas(signIndex, nakName) {
        if (signIndex === null || signIndex === undefined || !nakName) return [1, 2, 3, 4];
        const found = getNakshatrasForSign(signIndex).find(x => x.name === nakName);
        return found ? found.padas : [1, 2, 3, 4];
      }
      function formatPadaRange(padas) {
        if (padas.length === 4) return "P1–4";
        if (padas.length === 1) return `Pada ${padas[0]}`;
        return `P${padas[0]}–${padas[padas.length - 1]}`;
      }

      function heliocentricXYZ(body, jd) {
        const T = (jd - 2451545.0) / 36525.0;
        const el = ORBITAL_ELEMENTS[body];
        if (!el || !Number.isFinite(jd)) throw new RangeError(`Unsupported orbital body or Julian date: ${body}`);
        const a = el[0] + el[6] * T, e = el[1] + el[7] * T, I = (el[2] + el[8] * T) * DEG2RAD;
        const L = mod360(el[3] + el[9] * T), wBar = mod360(el[4] + el[10] * T), Odeg = mod360(el[5] + el[11] * T);
        const O = Odeg * DEG2RAD, w = mod360(wBar - Odeg) * DEG2RAD, M = (mod360(L - wBar + 180) - 180) * DEG2RAD;
        let E = M + e * Math.sin(M);
        for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        const xOrb = a * (Math.cos(E) - e), yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
        const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
        return [(cw * cO - sw * sO * cI) * xOrb + (-sw * cO - cw * sO * cI) * yOrb, (cw * sO + sw * cO * cI) * xOrb + (-sw * sO + cw * cO * cI) * yOrb];
      }

      function tropicalLon(planetId, jd) {
        const T = (jd - 2451545.0) / 36525.0;
        if (planetId === "Moon") {
          const Lp = mod360(218.3164477 + 481267.88123421 * T);
          const D = mod360(297.8501921 + 445267.1114034 * T) * DEG2RAD;
          const M = mod360(357.5291092 + 35999.0502909 * T) * DEG2RAD;
          const Mp = mod360(134.9633964 + 477198.8675055 * T) * DEG2RAD;
          const F = mod360(93.2720950 + 483202.0175233 * T) * DEG2RAD;
          return mod360(Lp + 6.289 * Math.sin(Mp) + 1.274 * Math.sin(2 * D - Mp) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * Mp) - 0.186 * Math.sin(M) - 0.114 * Math.sin(2 * F));
        }
        if (planetId === "Rahu" || planetId === "Ketu") {
          const rahu = mod360(125.04452 - 1934.136261 * T);
          return planetId === "Rahu" ? rahu : mod360(rahu + 180);
        }
        const [ex, ey] = heliocentricXYZ("Earth", jd);
        if (planetId === "Sun") return mod360(Math.atan2(-ey, -ex) * RAD2DEG);
        const [px, py] = heliocentricXYZ(planetId, jd);
        return mod360(Math.atan2(py - ey, px - ex) * RAD2DEG);
      }

      function getPlanetState(planetId, utcMs, ayanamshaId) {
        if (!Number.isFinite(utcMs)) throw new RangeError("Planet state requires a finite UTC timestamp.");
        if (!PLANETS.some(planet => planet.id === planetId)) throw new RangeError(`Unknown planet: ${planetId}`);
        const jd = msToJD(utcMs);
        const trop = tropicalLon(planetId, jd);
        const dt = 1 / 24;
        const speed = (mod360(tropicalLon(planetId, jd + dt) - tropicalLon(planetId, jd - dt) + 180) - 180) / (2 * dt);
        const shift = getAyanamsaDeg(ayanamshaId, jd);
        if (![trop, speed, shift].every(Number.isFinite)) throw new RangeError(`Non-finite ephemeris result for ${planetId}.`);
        const lon = mod360(trop - shift);
        const signIndex = Math.floor(lon / 30) % 12;
        const degInSign = lon % 30;
        const tropSignIndex = Math.floor(trop / 30) % 12;
        const nakIndex = Math.floor(lon / NAK_SPAN) % 27;
        const pada = Math.floor((lon % NAK_SPAN) / (NAK_SPAN / 4)) + 1;
        // Exact D9 Navamsha sign & degree (each 3°20' maps sequentially 0..107 mod 12)
        const d9Total = Math.floor(lon / NAVAMSHA_SPAN);
        const d9SignIndex = d9Total % 12;
        const d9Deg = (lon % NAVAMSHA_SPAN) * 9;
        const isVargottama = signIndex === d9SignIndex;
        const dignity = getPlanetDignity(planetId, signIndex, degInSign);
        const d9Dignity = getPlanetDignity(planetId, d9SignIndex, d9Deg);
        return {
          planet: planetId, longitude: lon, tropicalLon: trop,
          tropSignShort: SIGNS[tropSignIndex].short, tropDegInSign: trop % 30,
          ayanamshaShift: shift, speed, isRetrograde: speed < 0,
          signIndex, signName: SIGNS[signIndex].full, signShort: SIGNS[signIndex].short,
          degInSign, nakshatra: NAKSHATRAS[nakIndex], pada,
          d9SignIndex, d9SignShort: SIGNS[d9SignIndex].short, d9SignName: SIGNS[d9SignIndex].full, d9Deg,
          isVargottama, dignity, d9Dignity,
        };
      }

      function getAllPlanetsSnapshot(utcMs, ayanamshaId) {
        const planets = {};
        PLANETS.forEach(p => { planets[p.id] = getPlanetState(p.id, utcMs, ayanamshaId); });
        return { ayanamshaId, shiftDeg: getAyanamsaDeg(ayanamshaId, msToJD(utcMs)), utcMs, planets };
      }

      function angularSeparation(a, b) {
        const d = Math.abs(a - b) % 360;
        return Math.min(d, 360 - d);
      }

      // Timezone Formatting Helper
      function getTzOptions(tz) {
        return tz === "local" ? {} : { timeZone: tz };
      }
      function getTzShortLabel(tz) {
        if (tz === "Asia/Kolkata") return "IST";
        if (tz === "UTC") return "UTC";
        if (tz === "local") return "Local";
        if (tz === "Europe/London") return "LDN";
        if (tz === "Asia/Dubai") return "GST";
        if (tz === "America/New_York") return "ET";
        return tz;
      }
      function formatInTz(utcMs) {
        if (!Number.isFinite(utcMs)) return "Date unavailable";
        const d = new Date(utcMs);
        const opts = getTzOptions(state.timezone);
        const dateStr = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", ...opts });
        const timeStr = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, ...opts });
        return `${dateStr}, ${timeStr} ${getTzShortLabel(state.timezone)}`;
      }
      function getWeekdayInTz(utcMs) {
        if (!Number.isFinite(utcMs)) return "Unknown";
        return new Date(utcMs).toLocaleDateString("en-US", { weekday: "long", ...getTzOptions(state.timezone) });
      }
      function computePanchang(snap) {
        const sun = snap.planets.Sun.longitude;
        const moon = snap.planets.Moon.longitude;
        const diff = mod360(moon - sun);
        const tithiIdx = Math.floor(diff / 12) % 30;
        const paksha = tithiIdx < 15 ? "Shukla" : "Krishna";
        const tithiName = `${paksha} ${PANCHANG_TITHIS[tithiIdx]}`;
        const yogaIdx = Math.floor(mod360(moon + sun) / NAK_SPAN) % 27;
        const karanaNum = Math.floor(diff / 6); // 0..59
        let karanaName = "Kimstughna";
        if (karanaNum === 0) karanaName = "Kimstughna";
        else if (karanaNum >= 57) karanaName = ["Shakuni", "Chatushpada", "Naga"][karanaNum - 57];
        else karanaName = MOVABLE_KARANAS[(karanaNum - 1) % 7];
        return {
          tithi: tithiName,
          vara: getWeekdayInTz(snap.utcMs),
          nakshatra: `${snap.planets.Moon.nakshatra} P${snap.planets.Moon.pada}`,
          yoga: PANCHANG_YOGAS[yogaIdx],
          karana: karanaName,
        };
      }

      // Validation & Search
      function validateRules(placements, aspects) {
        const warnings = [], byPlanet = {};
        for (const r of placements) {
          if ((r.planet === "Rahu" || r.planet === "Ketu") && r.retrograde === "false") warnings.push(`${r.planet} (mean node) is always retrograde.`);
          if ((r.planet === "Rahu" || r.planet === "Ketu") && r.dignity) warnings.push(`Classical dignity filter applies to Sun–Saturn; clear dignity on ${r.planet}.`);
          (byPlanet[r.planet] ||= []).push(r);
        }
        for (const [pl, rules] of Object.entries(byPlanet)) {
          if (rules.length > 1) {
            if (new Set(rules.map(x => x.signIndex).filter(x => x !== null)).size > 1) warnings.push(`Conflicting signs for ${pl}.`);
            if (new Set(rules.map(x => x.nakshatra).filter(Boolean)).size > 1) warnings.push(`Conflicting nakshatras for ${pl}.`);
            if (new Set(rules.map(x => x.pada).filter(x => x !== null)).size > 1) warnings.push(`Conflicting padas for ${pl}.`);
            if (new Set(rules.map(x => x.retrograde).filter(x => x !== "any")).size > 1) warnings.push(`Conflicting motion for ${pl}.`);
          }
        }
        for (const a of aspects) if (a.planetA === a.planetB) warnings.push(`Aspect compares ${a.planetA} with itself.`);
        return Array.from(new Set(warnings));
      }

      function evaluateQuery(query, utcMs) {
        const states = {};
        for (const pid of query.requiredPlanets) states[pid] = getPlanetState(pid, utcMs, query.ayanamshaId);
        let matched = 0, maxError = 0;
        for (const r of query.placements) {
          const st = states[r.planet];
          let ok = true;
          if (r.signIndex !== null && st.signIndex !== r.signIndex) ok = false;
          if (r.nakshatra && st.nakshatra !== r.nakshatra) ok = false;
          if (r.pada !== null && st.pada !== r.pada) ok = false;
          if (r.retrograde === "true" && !st.isRetrograde) ok = false;
          if (r.retrograde === "false" && st.isRetrograde) ok = false;
          if (r.dignity) {
            if (r.dignity === "own") {
              if (st.dignity !== "own" && st.dignity !== "moola") ok = false;
            } else if (st.dignity !== r.dignity) ok = false;
          }
          if (ok) matched++;
        }
        for (const a of query.aspects) {
          const err = Math.abs(angularSeparation(states[a.planetA].longitude, states[a.planetB].longitude) - a.angle);
          if (err <= a.orb) matched++;
          if (err > maxError) maxError = err;
        }
        const total = query.placements.length + query.aspects.length;
        return { allMatched: total > 0 && matched === total, matched, total, maxError };
      }

      function chooseCoarseStepMs(query) {
        const minOrb = query.aspects.length > 0 ? Math.min(...query.aspects.map(a => a.orb)) : 5;
        if (query.requiredPlanets.includes("Moon")) return minOrb <= 1 ? 1800000 : minOrb <= 2.5 ? 3600000 : 9000000;
        if (query.requiredPlanets.some(p => ["Mercury", "Venus", "Sun"].includes(p))) return minOrb <= 1 ? 10800000 : 36000000;
        if (query.requiredPlanets.includes("Mars")) return minOrb <= 1 ? 28800000 : 86400000;
        return minOrb <= 1 ? 86400000 : 259200000;
      }

      function binarySearchBoundary(query, tIn, tOut, prec = 60000) {
        let lo = tIn, hi = tOut, iterations = 0;
        if (![lo, hi, prec].every(Number.isFinite) || prec <= 0) return lo;
        while (Math.abs(hi - lo) > prec && iterations++ < 64) {
          const mid = lo + (hi - lo) / 2;
          if (!Number.isFinite(mid)) break;
          if (evaluateQuery(query, mid).allMatched) lo = mid; else hi = mid;
        }
        return lo;
      }
      function findPeakMs(query, s, e) {
        if (!query.aspects.length) return s + (e - s) / 2;
        let bestT = s + (e - s) / 2, bestErr = Infinity;
        for (let i = 0; i <= 24; i++) {
          const t = s + ((e - s) * i) / 24;
          const err = evaluateQuery(query, t).maxError;
          if (err < bestErr) { bestErr = err; bestT = t; }
        }
        return bestT;
      }

      let activeSearchToken = 0;
      function runFutureSearchAsync(query, startUtcMs, yearsSpan, maxResults, direction, onProgress, onDone) {
        const token = ++activeSearchToken;
        const t0 = performance.now();
        const isPast = direction === "past";
        const spanMs = Number(yearsSpan) * 365.25 * 86400 * 1000;
        const limitUtcMs = isPast ? startUtcMs - spanMs : startUtcMs + spanMs;
        const stepMs = chooseCoarseStepMs(query) * (isPast ? -1 : 1);
        const maxSteps = Math.ceil(spanMs / Math.abs(stepMs)) + 1;
        if (!Number.isFinite(startUtcMs) || !Number.isFinite(spanMs) || spanMs <= 0 ||
            !Number.isFinite(limitUtcMs) || !Number.isFinite(stepMs) || stepMs === 0 ||
            !Number.isFinite(maxSteps) || maxSteps < 1 || !Number.isInteger(maxResults) || maxResults < 1) {
          onDone({ windows: [], bestPartial: null, elapsedMs: 0, error: new RangeError("The search range or sampling step is invalid.") });
          return;
        }
        const windows = [];
        let scanned = 0, bestPartial = null, inWindow = false, edgeA = null, prevT = null, t = startUtcMs;
        const withinLimit = cur => Number.isFinite(cur) && (isPast ? cur >= limitUtcMs : cur <= limitUtcMs);

        function pushWin(a, b) {
          if (!Number.isFinite(a) || !Number.isFinite(b)) return;
          const s = Math.min(a, b), e = Math.max(a, b), peakMs = findPeakMs(query, s, e);
          windows.push({ startMs: s, endMs: e, peakMs, hasAspect: query.aspects.length > 0, snapshot: getAllPlanetsSnapshot(peakMs, query.ayanamshaId) });
        }
        function chunk() {
          if (token !== activeSearchToken) return;
          let failure = null;
          try {
            const cs = performance.now();
            while (withinLimit(t) && windows.length < maxResults && scanned < maxSteps) {
              const res = evaluateQuery(query, t);
              const score = res.total > 0 ? res.matched / res.total : 0;
              if (!res.allMatched && (!bestPartial || score > bestPartial.score)) bestPartial = { score, utcMs: t, matched: res.matched, total: res.total };
              if (res.allMatched && !inWindow) { edgeA = prevT === null ? t : binarySearchBoundary(query, t, prevT); inWindow = true; }
              else if (!res.allMatched && inWindow && prevT !== null && edgeA !== null) { pushWin(edgeA, binarySearchBoundary(query, prevT, t)); inWindow = false; edgeA = null; }
              prevT = t;
              t += stepMs;
              scanned++;
              if (performance.now() - cs >= 18) break;
            }
            onProgress(Math.min(100, Math.round((scanned / Math.max(1, maxSteps)) * 100)));
          } catch (error) {
            failure = error;
          }
          if (failure) {
            if (token === activeSearchToken) onDone({ windows: [], bestPartial: null, elapsedMs: Math.round(performance.now() - t0), error: failure });
            return;
          }
          if (withinLimit(t) && windows.length < maxResults && scanned < maxSteps) setTimeout(chunk, 0);
          else {
            if (inWindow && edgeA !== null && windows.length < maxResults) pushWin(edgeA, limitUtcMs);
            onDone({ windows, bestPartial, elapsedMs: Math.round(performance.now() - t0), error: null });
          }
        }
        chunk();
      }

      function formatIcsUtc(utcMs) {
        const d = new Date(utcMs), p = n => String(n).padStart(2, "0");
        return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00Z`;
      }
      function formatCountdown(fromMs, toMs) {
        const isPast = toMs < fromMs;
        const days = Math.floor(Math.abs(toMs - fromMs) / 86400000);
        if (days === 0) return isPast ? "Recent" : "Soon";
        const y = Math.floor(days / 365), m = Math.floor((days % 365) / 30), d = (days % 365) % 30;
        const label = [y && `${y}y`, m && `${m}m`, (d || (!y && !m)) && `${d}d`].filter(Boolean).join(" ");
        return isPast ? `${label} ago` : `In ${label}`;
      }
      function formatDuration(ms) {
        const h = ms / 3600000;
        return h < 48 ? `${h.toFixed(1)}h` : `${(h / 24).toFixed(1)}d`;
      }
      function copyText(text) {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => showToast("Copied summary")).catch(() => fallbackCopy(text));
        else fallbackCopy(text);
      }
      function fallbackCopy(text) {
        const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); showToast("Copied summary"); } catch { showToast("Copy unavailable"); }
        document.body.removeChild(ta);
      }
      function downloadIcs(w, idx) {
        const desc = Object.values(w.snapshot.planets).map(st => `${st.planet}: ${st.signShort} ${st.degInSign.toFixed(1)}° (${st.nakshatra} P${st.pada})${st.isRetrograde ? " [R]" : ""}`).join("\\n");
        const ics = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Purvaphalguni//EN","BEGIN:VEVENT",
          `UID:purvaphalguni-${Math.round(w.startMs)}-${idx}@studio`,`DTSTAMP:${formatIcsUtc(Date.now())}`,
          `DTSTART:${formatIcsUtc(w.startMs)}`,`DTEND:${formatIcsUtc(w.endMs)}`,
          `SUMMARY:Purvaphalguni Alignment #${idx + 1}`,`DESCRIPTION:${desc}`,"END:VEVENT","END:VCALENDAR"].join("\r\n");
        const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
        const a = document.createElement("a"); a.href = url; a.download = `purvaphalguni-window-${idx + 1}.ics`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast("Calendar (.ics) saved");
      }

      const HORIZONS = [1, 3, 5, 10, 20, 30];
      const MAX_OPTS = [3, 5, 10];
      const ANGLES = [{ val: 0, label: "0°" }, { val: 60, label: "60°" }, { val: 90, label: "90°" }, { val: 120, label: "120°" }, { val: 180, label: "180°" }];
      const DIGNITY_CHIPS = [{ val: "", label: "Any" }, { val: "exalted", label: "Exalted" }, { val: "own", label: "Own" }, { val: "debil", label: "Debil." }];

      const PRESETS = [
        { label: "Exalted Jupiter + Pushya Moon", ayanamshaId: "lahiri", horizon: 3, placements: [
          { planet: "Jupiter", signIndex: null, nakshatra: "", pada: null, retrograde: "any", dignity: "exalted" },
          { planet: "Moon", signIndex: null, nakshatra: "Pushya", pada: null, retrograde: "any", dignity: "" },
        ], aspects: [] },
        { label: "Budhaditya Yoga", ayanamshaId: "lahiri", horizon: 2, placements: [], aspects: [{ planetA: "Sun", planetB: "Mercury", angle: 0, orb: 3 }] },
        { label: "Gajakesari", ayanamshaId: "lahiri", horizon: 1, placements: [], aspects: [{ planetA: "Moon", planetB: "Jupiter", angle: 0, orb: 1.5 }] },
        { label: "Saturn in Own Sign", ayanamshaId: "lahiri", horizon: 5, placements: [
          { planet: "Saturn", signIndex: null, nakshatra: "", pada: null, retrograde: "any", dignity: "own" }
        ], aspects: [] },
      ];

      const state = {
        direction: "future",
        ayanamshaId: "lahiri",
        timezone: "Asia/Kolkata",
        horizon: 3,
        maxResults: 5,
        chartStyle: "north",
        varga: "d1",       // "d1" or "d9"
        lagnaSign: 0,      // 0 = Aries default (top-center House 1 in North Indian chart)
        showOuter: false,  // Uranus, Neptune, Pluto hidden by default
        placements: [],
        aspects: [],
        results: [],
        selectedWindowIdx: -1,
        activePresetIdx: -1,
        currentSnapshot: null,
        currentHighlighted: [],
        focusedPlanet: null,
        currentSubtitle: "",
        nextId: 1,
      };

      const el = id => document.getElementById(id);
      function cancelActiveSearch() {
        activeSearchToken++;
        state.results = [];
        state.selectedWindowIdx = -1;
        const button = el("searchBtn");
        if (button) { button.disabled = false; button.textContent = state.direction === "past" ? "Find Past Dates" : "Find Future Dates"; }
        const cancel = el("cancelBtn");
        if (cancel) cancel.style.display = "none";
        const progress = el("progressWrap");
        if (progress) progress.classList.remove("active");
        const fill = el("progressFill"), label = el("progressLabel");
        if (fill) fill.style.width = "0%";
        if (label) label.textContent = "0%";
        const results = el("resultsContainer");
        if (results) results.innerHTML = '<p class="quiet-empty">Search parameters changed. Run the search again to refresh the matching windows.</p>';
        const meta = el("resultsMeta");
        if (meta) meta.textContent = "Search parameters changed · run a new search";
        const badge = el("computeBadge");
        if (badge) badge.style.display = "none";
      }
      const REQUIRED_DOM_IDS = ["chartTooltip","toast","startDateInput","lagnaSelect","resetLagnaBtn","ayanamshaShiftNote","ayanamshaChips","horizonChips","maxResultsChips","presetBar","validationBox","placementsContainer","aspectsContainer","chartHeading","posTableTitle","chartDateLabel","chartSubtitle","chartSvg","panchangStrip","planetTableBody","planetModalContent","planetModalBackdrop","transitsList","transitsAyanamshaLabel","searchBtn","cancelBtn","progressWrap","progressFill","progressLabel","computeBadge","resultsMeta","resultsContainer","horizonLabel","resultsHeading","addPlacementBtn","addAspectBtn","resetBtn","pmCloseBtn","showTodayBtn"];
      const missingDomIds = REQUIRED_DOM_IDS.filter(id => !el(id));
      if (missingDomIds.length) {
        console.error("[Celestial Query Engine] Required markup is missing:", missingDomIds);
        const alert = document.createElement("div");
        alert.className = "inline-alert";
        alert.setAttribute("role", "alert");
        alert.textContent = "The celestial engine could not start because part of its interface is missing. Please refresh this page.";
        (document.querySelector(".page") || document.body).prepend(alert);
        return;
      }
      const getVisiblePlanets = () => state.showOuter ? PLANETS : PLANETS.filter(p => !p.isOuter);
      function setOuterPlanets(enabled) {
        cancelActiveSearch();
        state.showOuter = Boolean(enabled);
        document.querySelectorAll("[data-outer-toggle]").forEach(btn => {
          btn.classList.toggle("active", state.showOuter);
          btn.setAttribute("aria-pressed", String(state.showOuter));
        });
        // If turning off, remove any outer-planet query filters gracefully
        if (!state.showOuter) {
          const outerIds = new Set(["Uranus", "Neptune", "Pluto"]);
          const pBefore = state.placements.length, aBefore = state.aspects.length;
          state.placements = state.placements.filter(r => !outerIds.has(r.planet));
          state.aspects = state.aspects.filter(a => !outerIds.has(a.planetA) && !outerIds.has(a.planetB));
          if (state.placements.length !== pBefore || state.aspects.length !== aBefore) renderPlacements(), renderAspects();
          if (state.focusedPlanet && outerIds.has(state.focusedPlanet)) { state.focusedPlanet = null; el("chartTooltip").textContent = ""; }
        }
        renderPlacements();
        renderAspects();
        renderChartView();
        renderNextTransits();
        showToast(state.showOuter ? "Showing outer planets (Uranus, Neptune, Pluto)" : "Showing 9 traditional Grahas");
      }
      let toastTimer = null;
      function showToast(msg) { const t = el("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2400); }

      function getStartUtcMs() {
        const val = el("startDateInput").value;
        if (!val) return Date.now();
        const [y, m, d] = val.split("-").map(Number);
        if (![y, m, d].every(Number.isInteger) || m < 1 || m > 12 || d < 1 || d > 31) return Date.now();
        const start = Date.UTC(y, m - 1, d, 0, 0, 0) - 5.5 * 3600000;
        return Number.isFinite(start) ? start : Date.now();
      }

      function populateLagnaSelect() {
        const sel = el("lagnaSelect");
        sel.innerHTML = SIGNS.map((s, i) => `<option value="${i}" ${state.lagnaSign === i ? "selected" : ""}>${i + 1} · ${s.full}</option>`).join("");
        el("resetLagnaBtn").style.display = state.lagnaSign !== 0 ? "inline-flex" : "none";
      }

      function setLagnaSign(signIdx) {
        state.lagnaSign = ((signIdx % 12) + 12) % 12;
        populateLagnaSelect();
        renderChartView();
        showToast(`Chart rotated: ${SIGNS[state.lagnaSign].full} is now House 1`);
      }

      function updateAyanamshaReadout(utcMs) {
        const cfg = AYANAMSHAS.find(a => a.id === state.ayanamshaId) || AYANAMSHAS[0];
        const shift = getAyanamsaDeg(state.ayanamshaId, msToJD(utcMs || getStartUtcMs()));
        const headerReadout = el("headerAyanamshaReadout");
        if (headerReadout) headerReadout.innerHTML = cfg.isTropical ? `Tropical <span>0°00′</span>` : `${cfg.label} <span>−${fmtDM(shift)}</span>`;
        el("ayanamshaShiftNote").textContent = cfg.isTropical ? "0° (Western)" : `−${shift.toFixed(2)}° shift`;
      }

      function renderAyanamshaChips() {
        const box = el("ayanamshaChips"); box.innerHTML = "";
        AYANAMSHAS.forEach(a => {
          const b = document.createElement("button"); b.type = "button";
          b.className = "chip" + (state.ayanamshaId === a.id ? " active" : ""); b.textContent = a.label;
          b.addEventListener("click", () => {
            cancelActiveSearch();
            state.ayanamshaId = a.id; state.activePresetIdx = -1;
            renderPresets(); renderAyanamshaChips();
            if (state.currentSnapshot) showSnapshot(getAllPlanetsSnapshot(state.currentSnapshot.utcMs, state.ayanamshaId), state.currentSubtitle, state.currentHighlighted);
            renderNextTransits();
          });
          box.appendChild(b);
        });
      }
      function renderHorizonChips() {
        const box = el("horizonChips"); box.innerHTML = "";
        HORIZONS.forEach(yrs => {
          const b = document.createElement("button"); b.type = "button";
          b.className = "chip compact" + (state.horizon === yrs ? " active" : ""); b.textContent = `${yrs}Y`;
          b.addEventListener("click", () => { cancelActiveSearch(); state.horizon = yrs; state.activePresetIdx = -1; renderPresets(); renderHorizonChips(); });
          box.appendChild(b);
        });
      }
      function renderMaxResultsChips() {
        const box = el("maxResultsChips"); box.innerHTML = "";
        MAX_OPTS.forEach(n => {
          const b = document.createElement("button"); b.type = "button";
          b.className = "chip compact" + (state.maxResults === n ? " active" : ""); b.textContent = `${n}`;
          b.addEventListener("click", () => { cancelActiveSearch(); state.maxResults = n; renderMaxResultsChips(); });
          box.appendChild(b);
        });
      }
      function renderPresets() {
        const bar = el("presetBar"); bar.innerHTML = "";
        PRESETS.forEach((p, idx) => {
          const b = document.createElement("button"); b.type = "button";
          b.className = "chip compact" + (idx === state.activePresetIdx ? " active" : ""); b.textContent = p.label;
          b.addEventListener("click", () => applyPreset(idx));
          bar.appendChild(b);
        });
      }
      function showValidationBanner() {
        const warnings = validateRules(state.placements, state.aspects), box = el("validationBox");
        if (!warnings.length) { box.classList.add("hidden"); return; }
        box.className = "inline-alert"; box.innerHTML = warnings.map(w => `• ${w}`).join("<br>");
      }

      function renderPlacements() {
        cancelActiveSearch();
        const box = el("placementsContainer"); box.innerHTML = "";
        if (!state.placements.length) { box.innerHTML = `<p class="quiet-empty">No placement filters yet.</p>`; showValidationBanner(); return; }
        state.placements.forEach(rule => {
          const isNode = rule.planet === "Rahu" || rule.planet === "Ketu";
          const availNaks = getNakshatrasForSign(rule.signIndex);
          const validPadas = getValidPadas(rule.signIndex, rule.nakshatra);
          const item = document.createElement("div");
          item.className = "rule-item" + (isNode && (rule.retrograde === "false" || rule.dignity) ? " has-warning" : "");

          const planetOpts = getVisiblePlanets().map(p => `<option value="${p.id}" ${p.id === rule.planet ? "selected" : ""}>${p.glyph} ${p.id}</option>`).join("");
          const signOpts = `<option value="">Any Sign</option>` + SIGNS.map((s, i) => `<option value="${i}" ${rule.signIndex === i ? "selected" : ""}>${s.full}</option>`).join("");
          const nakOpts = `<option value="">Any${rule.signIndex !== null ? ` in ${SIGNS[rule.signIndex].short}` : ""}</option>` + availNaks.map(it =>
            `<option value="${it.name}" ${rule.nakshatra === it.name ? "selected" : ""}>${it.name}${rule.signIndex !== null ? ` (${formatPadaRange(it.padas)})` : ""}</option>`).join("");

          item.innerHTML = `
            <div class="rule-top">
              <div class="rule-grow"><span class="sub-label">Planet</span><div class="select-wrap"><select data-field="planet">${planetOpts}</select>${CHEVRON_SVG}</div></div>
              <button type="button" class="remove-btn" data-action="remove" aria-label="Remove">✕</button>
            </div>
            <div class="rule-2col">
              <div><span class="sub-label">Sign (Rashi)</span><div class="select-wrap"><select data-field="signIndex">${signOpts}</select>${CHEVRON_SVG}</div></div>
              <div><span class="sub-label">Nakshatra</span><div class="select-wrap"><select data-field="nakshatra">${nakOpts}</select>${CHEVRON_SVG}</div></div>
            </div>
            <div class="rule-flex">
              <div><span class="sub-label">Pada</span><div class="chip-group">${[null, ...validPadas].map(pd => `<button type="button" class="chip compact ${rule.pada === pd ? "active" : ""}" data-pada="${pd === null ? "" : pd}">${pd === null ? "Any" : pd}</button>`).join("")}</div></div>
              <div><span class="sub-label">Motion</span><div class="chip-group">
                <button type="button" class="chip compact ${rule.retrograde === "any" ? "active" : ""}" data-motion="any">Any</button>
                <button type="button" class="chip compact ${rule.retrograde === "false" ? "active" : ""}" data-motion="false" ${isNode ? "disabled" : ""}>Direct</button>
                <button type="button" class="chip compact ${rule.retrograde === "true" ? "active" : ""}" data-motion="true">Retro</button>
              </div></div>
            </div>
            <div>
              <span class="sub-label">Dignity</span>
              <div class="chip-group">
                ${DIGNITY_CHIPS.map(d => `<button type="button" class="chip compact ${(rule.dignity || "") === d.val ? "active" : ""}" data-dignity="${d.val}" ${isNode && d.val ? "disabled" : ""}>${d.label}</button>`).join("")}
              </div>
            </div>
          `;

          item.querySelector('[data-field="planet"]').addEventListener("change", e => {
            rule.planet = e.target.value;
            if (rule.planet === "Rahu" || rule.planet === "Ketu") { if (rule.retrograde === "false") rule.retrograde = "any"; rule.dignity = ""; }
            state.activePresetIdx = -1; renderPresets(); renderPlacements();
          });
          item.querySelector('[data-field="signIndex"]').addEventListener("change", e => {
            rule.signIndex = e.target.value === "" ? null : Number(e.target.value);
            if (rule.signIndex !== null) {
              const allowed = getNakshatrasForSign(rule.signIndex);
              if (rule.nakshatra && !allowed.some(x => x.name === rule.nakshatra)) { rule.nakshatra = ""; rule.pada = null; showToast(`Cleared incompatible nakshatra`); }
              else if (rule.nakshatra && rule.pada !== null && !getValidPadas(rule.signIndex, rule.nakshatra).includes(rule.pada)) rule.pada = null;
            }
            state.activePresetIdx = -1; renderPresets(); renderPlacements();
          });
          item.querySelector('[data-field="nakshatra"]').addEventListener("change", e => {
            rule.nakshatra = e.target.value;
            if (rule.signIndex !== null && rule.nakshatra && rule.pada !== null && !getValidPadas(rule.signIndex, rule.nakshatra).includes(rule.pada)) rule.pada = null;
            state.activePresetIdx = -1; renderPresets(); renderPlacements();
          });
          item.querySelectorAll("[data-pada]").forEach(b => b.addEventListener("click", () => { rule.pada = b.dataset.pada === "" ? null : Number(b.dataset.pada); state.activePresetIdx = -1; renderPresets(); renderPlacements(); }));
          item.querySelectorAll("[data-motion]").forEach(b => b.addEventListener("click", () => { rule.retrograde = b.dataset.motion; state.activePresetIdx = -1; renderPresets(); renderPlacements(); }));
          item.querySelectorAll("[data-dignity]").forEach(b => b.addEventListener("click", () => { rule.dignity = b.dataset.dignity; state.activePresetIdx = -1; renderPresets(); renderPlacements(); }));
          item.querySelector('[data-action="remove"]').addEventListener("click", () => { state.placements = state.placements.filter(r => r.uid !== rule.uid); state.activePresetIdx = -1; renderPresets(); renderPlacements(); });
          box.appendChild(item);
        });
        showValidationBanner();
      }

      function renderAspects() {
        cancelActiveSearch();
        const box = el("aspectsContainer"); box.innerHTML = "";
        if (!state.aspects.length) { box.innerHTML = `<p class="quiet-empty">No aspect rules yet.</p>`; showValidationBanner(); return; }
        state.aspects.forEach(asp => {
          const item = document.createElement("div"); item.className = "rule-item" + (asp.planetA === asp.planetB ? " has-warning" : "");
          const oA = getVisiblePlanets().map(p => `<option value="${p.id}" ${p.id === asp.planetA ? "selected" : ""}>${p.glyph} ${p.id}</option>`).join("");
          const oB = getVisiblePlanets().map(p => `<option value="${p.id}" ${p.id === asp.planetB ? "selected" : ""}>${p.glyph} ${p.id}</option>`).join("");
          item.innerHTML = `
            <div class="rule-top">
              <div class="rule-grow"><span class="sub-label">Planet A</span><div class="select-wrap"><select data-field="planetA">${oA}</select>${CHEVRON_SVG}</div></div>
              <div class="rule-grow"><span class="sub-label">Planet B</span><div class="select-wrap"><select data-field="planetB">${oB}</select>${CHEVRON_SVG}</div></div>
              <button type="button" class="remove-btn" data-action="remove" aria-label="Remove">✕</button>
            </div>
            <div class="rule-flex">
              <div><span class="sub-label">Angle</span><div class="chip-group">${ANGLES.map(o => `<button type="button" class="chip compact ${asp.angle === o.val ? "active" : ""}" data-angle="${o.val}">${o.label}</button>`).join("")}</div></div>
              <div><span class="sub-label">Orb</span><div class="orb-box"><span>±</span><input data-field="orb" type="number" min="0.5" max="15" step="0.5" value="${asp.orb}" /><span>°</span></div></div>
            </div>`;
          item.querySelector('[data-field="planetA"]').addEventListener("change", e => { asp.planetA = e.target.value; state.activePresetIdx = -1; renderPresets(); renderAspects(); });
          item.querySelector('[data-field="planetB"]').addEventListener("change", e => { asp.planetB = e.target.value; state.activePresetIdx = -1; renderPresets(); renderAspects(); });
          item.querySelectorAll("[data-angle]").forEach(b => b.addEventListener("click", () => { asp.angle = Number(b.dataset.angle); state.activePresetIdx = -1; renderPresets(); renderAspects(); }));
          item.querySelector('[data-field="orb"]').addEventListener("input", e => { const v = parseFloat(e.target.value); asp.orb = Number.isFinite(v) && v >= 0.5 ? Math.min(15, v) : 1; state.activePresetIdx = -1; renderPresets(); });
          item.querySelector('[data-action="remove"]').addEventListener("click", () => { state.aspects = state.aspects.filter(a => a.uid !== asp.uid); state.activePresetIdx = -1; renderPresets(); renderAspects(); });
          box.appendChild(item);
        });
        showValidationBanner();
      }

      // Helper to read sign index & degree depending on D1 or D9 view
      function getVargaData(st) {
        if (state.varga === "d9") return { signIndex: st.d9SignIndex, signShort: st.d9SignShort, signName: st.d9SignName, deg: st.d9Deg, dignity: st.d9Dignity, lon: st.d9SignIndex * 30 + st.d9Deg };
        return { signIndex: st.signIndex, signShort: st.signShort, signName: st.signName, deg: st.degInSign, dignity: st.dignity, lon: st.longitude };
      }

      function focusPlanet(id) {
        state.focusedPlanet = state.focusedPlanet === id ? null : id;
        if (!state.currentSnapshot) return;
        if (state.focusedPlanet) {
          const st = state.currentSnapshot.planets[state.focusedPlanet];
          const vd = getVargaData(st);
          const vNote = st.isVargottama ? " · Vargottama" : "";
          const dNote = vd.dignity ? ` · ${DIGNITY_LABEL[vd.dignity]}` : "";
          el("chartTooltip").textContent = `${st.planet} (${state.varga.toUpperCase()}): ${vd.signName} ${vd.deg.toFixed(1)}° · ${st.nakshatra} P${st.pada}${dNote}${vNote}`;
        } else {
          el("chartTooltip").textContent = "";
        }
        renderChartView();
      }

      // North Indian chart rotated dynamically so state.lagnaSign sits in House 1 (top diamond)!
      function renderNorthIndianSvg(snap) {
        const pad = 16, size = 328, half = size / 2;
        const x0 = pad, y0 = pad, x1 = pad + size, y1 = pad + size, mx = pad + half, my = pad + half;
        let svg = `
          <rect x="${x0}" y="${y0}" width="${size}" height="${size}" rx="22" fill="var(--bg-sheet)" stroke="var(--gold-line)" stroke-width="1.35" />
          <line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="var(--hairline)" stroke-width="1" />
          <line x1="${x1}" y1="${y0}" x2="${x0}" y2="${y1}" stroke="var(--hairline)" stroke-width="1" />
          <polygon points="${mx},${y0} ${x1},${my} ${mx},${y1} ${x0},${my}" fill="none" stroke="var(--gold-line)" stroke-width="1.2" />
        `;
        // Fixed visual positions for HOUSES 1..12 (counter-clockwise from top-center diamond)
        const houseCentres = [
          [mx, y0 + 82],      // House 1 (Lagna)
          [x0 + 82, y0 + 34], // House 2
          [x0 + 34, y0 + 82], // House 3
          [x0 + 82, my],      // House 4
          [x0 + 34, y1 - 82], // House 5
          [x0 + 82, y1 - 34], // House 6
          [mx, y1 - 82],      // House 7
          [x1 - 82, y1 - 34], // House 8
          [x1 - 34, y1 - 82], // House 9
          [x1 - 82, my],      // House 10
          [x1 - 34, y0 + 82], // House 11
          [x1 - 82, y0 + 34], // House 12
        ];

        houseCentres.forEach(([cx, cy], houseIdx) => {
          const signIdx = (state.lagnaSign + houseIdx) % 12;
          const grouped = getVisiblePlanets().filter(p => getVargaData(snap.planets[p.id]).signIndex === signIdx);
          const isH1 = houseIdx === 0;
          const labelY = cy - (grouped.length > 0 ? 19 : 0);

          // Clickable sign label to rotate this sign into House 1!
          svg += `<g class="house-rotate-target" data-rotate-sign="${signIdx}">`;
          svg += `<title>Click to set ${SIGNS[signIdx].full} as House 1 (Lagna)</title>`;
          svg += `<text x="${cx}" y="${labelY}" fill="${isH1 ? "var(--gold)" : "var(--ink-muted)"}" font-size="${isH1 ? "9.5" : "9"}" font-weight="${isH1 ? "700" : "500"}" text-anchor="middle">${signIdx + 1} · ${SIGNS[signIdx].short}${isH1 ? " ★" : ""}</text>`;
          svg += `</g>`;

          grouped.forEach((p, gi) => {
            const st = snap.planets[p.id];
            const isFocus = state.focusedPlanet === p.id, isHi = state.currentHighlighted.includes(p.id);
            const cols = grouped.length <= 2 ? grouped.length : 2;
            const px = cx + (cols === 1 ? 0 : (gi % cols === 0 ? -19 : 19));
            const py = cy + 3 + Math.floor(gi / cols) * 17;
            svg += `<g class="planet-node" data-planet="${p.id}">`;
            if (isFocus || isHi) svg += `<rect x="${px - 15}" y="${py - 11}" width="30" height="16" rx="8" fill="var(--gold-soft)" stroke="${isFocus ? "var(--gold)" : "none"}" stroke-width="1" />`;
            svg += `<text x="${px}" y="${py + 1}" fill="${isFocus ? "var(--gold)" : p.color}" font-size="10.5" font-weight="${isFocus || isHi ? 700 : 600}" text-anchor="middle">${p.short}${st.isRetrograde ? "ᴿ" : ""}</text></g>`;
          });
        });
        return svg;
      }

      function renderSouthIndianSvg(snap) {
        const pad = 16, size = 328, cell = size / 4;
        let svg = `<rect x="${pad}" y="${pad}" width="${size}" height="${size}" rx="20" fill="var(--bg-sheet)" stroke="var(--gold-line)" stroke-width="1.35" />`;
        svg += `<rect x="${pad + cell}" y="${pad + cell}" width="${cell * 2}" height="${cell * 2}" fill="var(--bg-subtle)" stroke="var(--hairline)" stroke-width="1" />`;
        const cfg = AYANAMSHAS.find(a => a.id === snap.ayanamshaId) || AYANAMSHAS[0];
        svg += `<text x="${pad + size / 2}" y="${pad + size / 2 - 8}" fill="var(--gold)" font-size="14" font-weight="500" text-anchor="middle" font-family="var(--font-serif)">${state.varga.toUpperCase()} · ${cfg.label}</text>`;
        svg += `<text x="${pad + size / 2}" y="${pad + size / 2 + 12}" fill="var(--ink-muted)" font-size="9" text-anchor="middle">${cfg.isTropical ? "0°" : "−" + snap.shiftDeg.toFixed(2) + "°"}</text>`;
        const cells = [[11,0,0],[0,1,0],[1,2,0],[2,3,0],[10,0,1],[3,3,1],[9,0,2],[4,3,2],[8,0,3],[7,1,3],[6,2,3],[5,3,3]];
        cells.forEach(([sign, c, r]) => {
          const x = pad + c * cell, y = pad + r * cell;
          const isLagna = sign === state.lagnaSign;
          svg += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${isLagna ? "var(--gold-soft)" : "none"}" stroke="var(--hairline)" stroke-width="1" />`;
          svg += `<text x="${x + 8}" y="${y + 15}" fill="${isLagna ? "var(--gold)" : "var(--ink-muted)"}" font-size="8.5" font-weight="${isLagna ? "700" : "500"}">${SIGNS[sign].short}${isLagna ? " (L)" : ""}</text>`;
          getVisiblePlanets().filter(p => getVargaData(snap.planets[p.id]).signIndex === sign).forEach((p, gi) => {
            const st = snap.planets[p.id], isFocus = state.focusedPlanet === p.id, isHi = state.currentHighlighted.includes(p.id);
            const px = x + 22 + (gi % 2) * 34, py = y + 36 + Math.floor(gi / 2) * 18;
            svg += `<g class="planet-node" data-planet="${p.id}">`;
            if (isFocus || isHi) svg += `<rect x="${px - 14}" y="${py - 11}" width="28" height="15" rx="7" fill="var(--gold-soft)" stroke="${isFocus ? "var(--gold)" : "none"}" stroke-width="1" />`;
            svg += `<text x="${px}" y="${py}" fill="${isFocus ? "var(--gold)" : p.color}" font-size="10.5" font-weight="${isFocus || isHi ? 700 : 600}" text-anchor="middle">${p.short}${st.isRetrograde ? "ᴿ" : ""}</text></g>`;
          });
        });
        return svg;
      }

      function resolveCircularAngles(items, minGap = 14) {
        const arr = items.map(it => ({ ...it, dLon: it.lon })).sort((a, b) => a.dLon - b.dLon);
        for (let pass = 0; pass < 3; pass++) {
          for (let i = 0; i < arr.length; i++) {
            const ni = (i + 1) % arr.length, diff = mod360(arr[ni].dLon - arr[i].dLon);
            if (diff < minGap && arr.length > 1) { const push = (minGap - diff) / 2; arr[i].dLon = mod360(arr[i].dLon - push); arr[ni].dLon = mod360(arr[ni].dLon + push); }
          }
        }
        return arr;
      }

      function renderWesternWheelSvg(snap) {
        const cx = 180, cy = 180, rOuter = 162, rSign = 132, rInner = 62;
        const cfg = AYANAMSHAS.find(a => a.id === snap.ayanamshaId) || AYANAMSHAS[0];
        let svg = `<circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="var(--bg-sheet)" stroke="var(--gold-line)" stroke-width="1.3" /><circle cx="${cx}" cy="${cy}" r="${rSign}" fill="var(--bg-subtle)" stroke="var(--hairline)" stroke-width="1" /><circle cx="${cx}" cy="${cy}" r="${rInner}" fill="var(--bg-sheet)" stroke="var(--hairline)" stroke-width="1" />`;
        for (let i = 0; i < 12; i++) {
          const rad = (180 - i * 30) * DEG2RAD;
          svg += `<line x1="${(cx + rInner * Math.cos(rad)).toFixed(1)}" y1="${(cy - rInner * Math.sin(rad)).toFixed(1)}" x2="${(cx + rOuter * Math.cos(rad)).toFixed(1)}" y2="${(cy - rOuter * Math.sin(rad)).toFixed(1)}" stroke="var(--hairline)" stroke-width="1" />`;
          const midRad = (180 - (i * 30 + 15)) * DEG2RAD;
          svg += `<text x="${(cx + 147 * Math.cos(midRad)).toFixed(1)}" y="${(cy - 147 * Math.sin(midRad)).toFixed(1)}" fill="var(--ink-muted)" font-size="9" font-weight="500" text-anchor="middle" dominant-baseline="central">${SIGNS[i].short}</text>`;
        }
        resolveCircularAngles(getVisiblePlanets().map(p => ({ ...p, st: snap.planets[p.id], lon: getVargaData(snap.planets[p.id]).lon })), 14).forEach(it => {
          const isFocus = state.focusedPlanet === it.id, isHi = state.currentHighlighted.includes(it.id);
          const eRad = (180 - it.lon) * DEG2RAD, dRad = (180 - it.dLon) * DEG2RAD;
          svg += `<line x1="${(cx + (rSign - 4) * Math.cos(eRad)).toFixed(1)}" y1="${(cy - (rSign - 4) * Math.sin(eRad)).toFixed(1)}" x2="${(cx + (rSign + 3) * Math.cos(eRad)).toFixed(1)}" y2="${(cy - (rSign + 3) * Math.sin(eRad)).toFixed(1)}" stroke="${it.color}" stroke-width="${isFocus || isHi ? 2 : 1.2}" />`;
          const pr = isFocus ? 108 : isHi ? 102 : 93, px = cx + pr * Math.cos(dRad), py = cy - pr * Math.sin(dRad);
          svg += `<g class="planet-node" data-planet="${it.id}"><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isFocus ? 13 : 10}" fill="var(--bg-sheet)" stroke="${isFocus ? "var(--gold)" : it.color}" stroke-width="${isFocus ? 2 : 1.1}" /><text x="${px.toFixed(1)}" y="${py.toFixed(1)}" fill="${it.color}" font-size="11" font-weight="600" text-anchor="middle" dominant-baseline="central">${it.glyph}</text></g>`;
        });
        svg += `<text x="${cx}" y="${cy - 6}" fill="var(--gold)" font-size="12" font-weight="500" text-anchor="middle" font-family="var(--font-serif)">${state.varga.toUpperCase()} · ${cfg.label}</text><text x="${cx}" y="${cy + 10}" fill="var(--ink-muted)" font-size="8.5" text-anchor="middle">${cfg.isTropical ? "0°" : "−" + snap.shiftDeg.toFixed(2) + "°"}</text>`;
        return svg;
      }

      function renderChartView() {
        const snap = state.currentSnapshot; if (!snap) return;
        const cfg = AYANAMSHAS.find(a => a.id === snap.ayanamshaId) || AYANAMSHAS[0];
        const vLabel = state.varga.toUpperCase();
        el("chartHeading").textContent = state.chartStyle === "south" ? "South Indian" : state.chartStyle === "western" ? "Western Wheel" : "North Indian";
        el("posTableTitle").textContent = `Positions · ${vLabel} ${cfg.label}`;
        el("chartDateLabel").textContent = formatInTz(snap.utcMs);
        el("chartSubtitle").textContent = state.currentSubtitle;

        document.querySelectorAll("#styleTabs .chart-tab").forEach(tab => {
          const active = tab.dataset.style === state.chartStyle;
          tab.classList.toggle("active", active); tab.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll("#vargaTabs .chart-tab").forEach(tab => {
          const active = tab.dataset.varga === state.varga;
          tab.classList.toggle("active", active); tab.setAttribute("aria-selected", String(active));
        });


        const svg = el("chartSvg");
        svg.innerHTML = state.chartStyle === "south" ? renderSouthIndianSvg(snap) : state.chartStyle === "western" ? renderWesternWheelSvg(snap) : renderNorthIndianSvg(snap);
        svg.querySelectorAll(".planet-node").forEach(n => n.addEventListener("click", () => focusPlanet(n.dataset.planet)));
        svg.querySelectorAll(".house-rotate-target").forEach(n => n.addEventListener("click", () => setLagnaSign(Number(n.dataset.rotateSign))));

        // Daily Panchang strip
        const pan = computePanchang(snap);
        el("panchangStrip").innerHTML = `
          <div class="panchang-item"><span class="panchang-k">Tithi</span><span class="panchang-v">${pan.tithi}</span></div>
          <div class="panchang-item"><span class="panchang-k">Vara</span><span class="panchang-v">${pan.vara}</span></div>
          <div class="panchang-item"><span class="panchang-k">Nakshatra</span><span class="panchang-v">${pan.nakshatra}</span></div>
          <div class="panchang-item"><span class="panchang-k">Yoga</span><span class="panchang-v">${pan.yoga}</span></div>
          <div class="panchang-item"><span class="panchang-k">Karana</span><span class="panchang-v">${pan.karana}</span></div>
        `;


        const tbody = el("planetTableBody");
        tbody.innerHTML = getVisiblePlanets().map(p => {
          const st = snap.planets[p.id], vd = getVargaData(st);
          const digBadge = vd.dignity ? `<span class="tiny-tag ${vd.dignity}">${DIGNITY_LABEL[vd.dignity]}</span>` : "";
          const vargoBadge = (state.varga === "d9" && st.isVargottama) ? `<span class="tiny-tag vargo">Vargottama</span>` : "";
          const houseNum = ((vd.signIndex - state.lagnaSign + 12) % 12) + 1;
          return `
            <div class="pos-row ${state.currentHighlighted.includes(p.id) ? "is-highlighted" : ""} ${state.focusedPlanet === p.id ? "is-focused" : ""}" data-planet="${p.id}">
              <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                <span style="color:${p.color}; width:14px; text-align:center;">${p.glyph}</span>
                <span style="font-weight:500;">${p.id}</span>
                ${st.isRetrograde ? `<span class="tiny-tag retro">R</span>` : ""}
                ${digBadge}${vargoBadge}
              </div>
              <div style="text-align:right;">
                <div style="font-weight:500;">${vd.signShort} ${vd.deg.toFixed(1)}° <span style="color:var(--ink-muted); font-size:0.67rem;">H${houseNum}</span></div>
                <div style="font-size:0.67rem; color:var(--ink-muted);">${st.nakshatra} · P${st.pada}</div>
              </div>
            </div>`;
        }).join("");
        tbody.querySelectorAll(".pos-row").forEach(r => r.addEventListener("click", () => focusPlanet(r.dataset.planet)));
      }

      // Planet Profiles & Detail Modal
      const PLANET_PROFILES = {
        Sun: { sanskrit: "Surya · Atmakaraka", keywords: ["Leadership","Vitality","Authority","Purpose"], summary: "Signifies identity, confidence, willpower, leadership, and the father figure. Acts steadily and decisively, illuminating whichever house it occupies.", aspects: ["7th"], aspectNote: "Full aspect directly opposite its occupied house.", nakshatraLords: ["Krittika","Uttara Phalguni","Uttara Ashadha"] },
        Moon: { sanskrit: "Chandra · Mind & Emotion", keywords: ["Emotions","Intuition","Nurturing","Home"], summary: "Signifies the mind, emotional rhythm, memory, comfort, and the mother. Acts swiftly, shifting signs every ~2.25 days to reflect mood and inner peace.", aspects: ["7th"], aspectNote: "Full aspect directly opposite its occupied house.", nakshatraLords: ["Rohini","Hasta","Shravana"] },
        Mars: { sanskrit: "Mangala · Energy & Courage", keywords: ["Warriorship","Drive","Action","Protection"], summary: "Signifies courage, stamina, ambition, discipline, and conflict resolution. Acts directly and intensely—sparking initiative and decisive breakthroughs.", aspects: ["4th","7th","8th"], aspectNote: "Special Parashari aspects on the 4th and 8th houses alongside the 7th.", nakshatraLords: ["Mrigashira","Chitra","Dhanishta"] },
        Mercury: { sanskrit: "Budha · Intellect & Speech", keywords: ["Analysis","Communication","Trade","Learning"], summary: "Signifies logic, wit, language, commerce, and adaptability. Acts quickly and flexibly, governing planning, writing, negotiation, and skill-building.", aspects: ["7th"], aspectNote: "Full aspect directly opposite its occupied house.", nakshatraLords: ["Ashlesha","Jyeshtha","Revati"] },
        Jupiter: { sanskrit: "Brihaspati / Guru · Wisdom", keywords: ["Wisdom","Dharma","Expansion","Fortune"], summary: "Signifies higher knowledge, ethics, teachers, optimism, children, and growth. Acts generously and protectively, broadening horizons through insight.", aspects: ["5th","7th","9th"], aspectNote: "Special trinal Parashari aspects on the 5th and 9th houses alongside the 7th.", nakshatraLords: ["Punarvasu","Vishakha","Purva Bhadrapada"] },
        Venus: { sanskrit: "Shukra · Harmony & Value", keywords: ["Love","Beauty","Luxury","Diplomacy"], summary: "Signifies relationships, artistic taste, comfort, and creative attraction. Acts gracefully and magnetically, seeking balance, fairness, and aesthetic ease.", aspects: ["7th"], aspectNote: "Full aspect directly opposite its occupied house.", nakshatraLords: ["Bharani","Purva Phalguni","Purva Ashadha"] },
        Saturn: { sanskrit: "Shani · Karma & Structure", keywords: ["Discipline","Patience","Responsibility","Time"], summary: "Signifies persistence, accountability, endurance, boundaries, and earned mastery. Acts slowly and deliberately to build durable foundations.", aspects: ["3rd","7th","10th"], aspectNote: "Special Parashari aspects on the 3rd and 10th houses alongside the 7th.", nakshatraLords: ["Pushya","Anuradha","Uttara Bhadrapada"] },
        Rahu: { sanskrit: "North Node · Ambition", keywords: ["Desire","Innovation","Unconventional","Reach"], summary: "Signifies intense curiosity, worldly ambition, sudden breakthroughs, and stepping outside tradition. Acts disruptively and magnetically.", aspects: ["5th","7th","9th"], aspectNote: "Always retrograde (backward-moving): count these aspects in reverse (anti-zodiacal) order from its house.", nakshatraLords: ["Ardra","Swati","Shatabhisha"] },
        Ketu: { sanskrit: "South Node · Detachment", keywords: ["Liberation","Intuition","Minimalism","Mastery"], summary: "Signifies spiritual insight, letting go, razor-sharp intuition, and innate detachment. Acts quietly and inwardly to sharpen clarity.", aspects: ["5th","7th","9th"], aspectNote: "Always retrograde (backward-moving): count these aspects in reverse (anti-zodiacal) order from its house.", nakshatraLords: ["Ashwini","Magha","Mula"] },
        Uranus: {
          isOuter: true,
          sanskrit: "Harshal / Prajapati · Outer Planet",
          keywords: ["Innovation","Awakening","Freedom","Disruption"],
          summary: "The awakener and pattern-breaker. Represents sudden breakthroughs, scientific and technological leaps, rebellion against rigid systems, and original thinking.",
          aspects: ["7th","0° / 90° / 120° / 180°"],
          aspectNote: "No classical Parashari special house aspects; read the 7th opposition and tight degree aspects within ~3° orb.",
          nakshatraLords: ["Shatabhisha"],
          discovered: "1781",
          cycle: "84 years",
          perSign: "~7 years",
          coRuler: "Aquarius (with Saturn)",
          classicalLord: "Saturn",
          higherOctave: "Higher octave of Mercury & revolutionary edge of Saturn",
          overview: "Because Uranus takes about 7 years to cross a single zodiac sign, its sign placement shapes an entire generation rather than daily moods. In modern Vedic astrology, it acts as a catalyst that breaks outdated structures—whether in technology, ideology, or personal identity—often through sudden, unexpected turns.",
          expressions: [
            ["Mind & Intellect", "Original insight, coding/science brilliance, astrology & research", "Erratic thinking, nervous restlessness, rejecting advice"],
            ["Career & Path", "Innovation, tech breakthroughs, independent leadership", "Sudden job disruptions, intolerance for routine or authority"],
            ["Relationships", "Authentic freedom, progressive partnerships", "Sudden detachment, emotional unpredictability"],
            ["Core Lesson", "Authentic awakening & constructive reform", "Rebellion without purpose"]
          ],
          triggers: [
            "<strong>Ascendant / Kendra contact:</strong> Sits on or within ~3° of Lagna, 4th, 7th, or 10th cusp—triggers visible turning points.",
            "<strong>Personal planet conjunction:</strong> Closely aspects or conjuncts Sun, Moon, or Jupiter (within 3° orb).",
            "<strong>Sign ingress / station:</strong> When Uranus stations retrograde or direct on a natal planet's exact degree."
          ]
        },
        Neptune: {
          isOuter: true,
          sanskrit: "Varuna · Outer Planet",
          keywords: ["Intuition","Mysticism","Creativity","Illusion"],
          summary: "The planet of dreams, cosmic waters, and the unseen. Governs spiritual longing, artistic inspiration, deep empathy—and when unchecked, fog, illusion, or escapism.",
          aspects: ["7th","0° / 90° / 120° / 180°"],
          aspectNote: "No classical Parashari special house aspects; read the 7th opposition and tight degree aspects within ~3° orb.",
          nakshatraLords: ["Purva Bhadrapada"],
          discovered: "1846",
          cycle: "165 years",
          perSign: "~14 years",
          coRuler: "Pisces (with Jupiter)",
          classicalLord: "Jupiter",
          higherOctave: "Higher octave of Venus & mystic layer of Moon",
          overview: "Neptune spends roughly 14 years in one sign, weaving collective eras of art, cinema, devotion, and idealism. Unlike Uranus's lightning flash, Neptune dissolves boundaries gently—elevating imagination, compassion, and intuitive insight while warning against blind idealism, confusion, or deception.",
          expressions: [
            ["Mind & Emotion", "Vivid intuition, poetic imagination, deep empathy", "Brain fog, escapism, difficulty setting boundaries"],
            ["Career & Crafts", "Film, music, healing, oceans, chemicals, overseas trade", "Lack of direction, unrealistic promises, financial scams"],
            ["Spirituality", "Devotion, mysticism, selfless compassion", "False gurus, self-deception, spiritual bypassing"],
            ["Core Lesson", "Surrender paired with discernment", "Losing grounding in fantasy"]
          ],
          triggers: [
            "<strong>Ascendant / Kendra contact:</strong> Sits closely on Lagna or Moon—heightens sensitivity, dreams, and intuition.",
            "<strong>Venus / Jupiter aspect:</strong> Tight degree aspects (~3° orb) amplify artistic fame or spiritual pull.",
            "<strong>Affliction with malefics:</strong> Conjunct Saturn/Rahu/Mars may obscure clarity—verify practical facts before major commitments."
          ]
        },
        Pluto: {
          isOuter: true,
          sanskrit: "Yama · Outer Planet",
          keywords: ["Rebirth","Power","Depth","Truth"],
          summary: "The planet of profound transformation and the subconscious. Governs endings that clear space for renewal, hidden forces, deep research, and mastering personal power.",
          aspects: ["7th","0° / 90° / 120° / 180°"],
          aspectNote: "No classical Parashari special house aspects; read the 7th opposition and tight degree aspects within ~3° orb.",
          nakshatraLords: ["Jyeshtha","Anuradha"],
          discovered: "1930",
          cycle: "248 years",
          perSign: "~15–25 years",
          coRuler: "Scorpio (with Mars)",
          classicalLord: "Mars",
          higherOctave: "Higher octave of Mars & transformational depth of Ketu",
          overview: "Pluto moves slowly along an eccentric orbit, staying 15 to 25 years in each sign—making it the deepest generational indicator of collective power shifts, crises, and rebirth. In Vedic symbolism it parallels Yama: stripping away what is hollow or unsustainable so something truer can be rebuilt.",
          expressions: [
            ["Psychology", "Resilience, shadow-work mastery, fearless honesty", "Obsession, secrecy, deep-seated control fears"],
            ["Career & Power", "Investigation, surgery, nuclear/deep science, crisis turnaround", "Power struggles, scandals, manipulative politics"],
            ["Transformation", "Complete renewal, healing after major loss", "Resistance to change causing sudden upheaval"],
            ["Core Lesson", "Release ego control to regenerate", "Clinging to dying structures"]
          ],
          triggers: [
            "<strong>Exact transit over Sun/Moon/Lagna:</strong> Often marks a once-in-a-lifetime personal reinvention over 1–2 years.",
            "<strong>8th / 12th / 10th house emphasis:</strong> Intensifies research, hidden finances, or executive transformation.",
            "<strong>Station degrees:</strong> Retrograde/direct turns on a natal degree repeatedly test and purify that life area."
          ]
        },
      };
      const COMBUST_ORB = { Moon: 12, Mars: 17, Mercury: 14, Jupiter: 11, Venus: 10, Saturn: 15 };

      function findUpcomingTransits(planetId, startMs, ayanamshaId, count = 4) {
        const stepH = { Moon:1, Sun:6, Mercury:6, Venus:8, Mars:12, Jupiter:24, Saturn:48, Rahu:48, Ketu:48, Uranus:120, Neptune:168, Pluto:240 }[planetId];
        const maxD = { Moon:60, Sun:160, Mercury:260, Venus:320, Mars:540, Jupiter:1800, Saturn:4200, Rahu:2400, Ketu:2400, Uranus:12000, Neptune:22000, Pluto:32000 }[planetId];
        if (!Number.isFinite(startMs) || !Number.isFinite(stepH) || stepH <= 0 || !Number.isFinite(maxD) || maxD <= 0 || !Number.isFinite(count) || count <= 0) return [];
        const stepMs = stepH * 3600000, endMs = startMs + maxD * 86400000, events = [];
        const maxSteps = Math.ceil(maxD * 24 / stepH) + 1;
        let prevT = startMs, prevSt = getPlanetState(planetId, prevT, ayanamshaId), scanned = 0;
        for (let t = startMs + stepMs; t <= endMs && events.length < count && scanned++ < maxSteps; t += stepMs) {
          const curSt = getPlanetState(planetId, t, ayanamshaId);
          if (curSt.signIndex !== prevSt.signIndex) {
            let lo = prevT, hi = t;
            let iterations = 0;
            while (hi - lo > 60000 && iterations++ < 64) { const mid = lo + (hi - lo) / 2; if (!Number.isFinite(mid)) break; if (getPlanetState(planetId, mid, ayanamshaId).signIndex === prevSt.signIndex) lo = mid; else hi = mid; }
            const atEv = getPlanetState(planetId, hi, ayanamshaId);
            events.push({ planetId, fromShort: prevSt.signShort, toSign: atEv.signName.split(" ")[0], toShort: atEv.signShort, nakshatra: atEv.nakshatra, pada: atEv.pada, exactMs: hi, isRetrograde: atEv.isRetrograde });
            prevT = hi + Math.min(3600000, stepMs / 10); prevSt = getPlanetState(planetId, prevT, ayanamshaId); t = prevT; continue;
          }
          prevT = t; prevSt = curSt;
        }
        return events;
      }

      function findPlanetEvents(planetId, startMs, ayanamshaId) {
        const events = [];
        if (planetId === "Rahu" || planetId === "Ketu") { events.push({ title: "Always Retrograde (Mean Node)", detail: "Moves backward (~19.3°/year) along the eclipse axis.", ms: null, tag: "Ongoing" }); return events; }
        if (planetId === "Moon") {
          let prevDiff = mod360(getPlanetState("Moon", startMs, ayanamshaId).longitude - getPlanetState("Sun", startMs, ayanamshaId).longitude);
          for (let t = startMs + 10800000; t <= startMs + 35 * 86400000 && events.length < 3; t += 10800000) {
            const diff = mod360(getPlanetState("Moon", t, ayanamshaId).longitude - getPlanetState("Sun", t, ayanamshaId).longitude);
            if (prevDiff > 300 && diff < 60) { const st = getPlanetState("Moon", t, ayanamshaId); events.push({ title: "New Moon (Amavasya)", detail: `Sun–Moon conjunction in ${st.signShort} · ${st.nakshatra}`, ms: t, tag: "Phase" }); }
            else if (prevDiff < 180 && diff >= 180) { const st = getPlanetState("Moon", t, ayanamshaId); events.push({ title: "Full Moon (Purnima)", detail: `Moon full in ${st.signShort} · ${st.nakshatra}`, ms: t, tag: "Phase" }); }
            prevDiff = diff;
          }
          return events;
        }
        if (planetId === "Sun") {
          findUpcomingTransits("Sun", startMs, ayanamshaId, 2).forEach(ev => events.push({ title: `${ev.toSign} Sankranti`, detail: `Solar month begins · ${ev.nakshatra} P${ev.pada}`, ms: ev.exactMs, tag: "Sankranti" }));
          return events;
        }
        const isOuterP = planetId === "Uranus" || planetId === "Neptune" || planetId === "Pluto";
        const scanDays = planetId === "Mercury" ? 200 : isOuterP ? 540 : 480;
        const stepMs = planetId === "Mercury" ? 43200000 : isOuterP ? 5 * 86400000 : 86400000;
        let prevSt = getPlanetState(planetId, startMs, ayanamshaId);
        let prevComb = angularSeparation(prevSt.longitude, getPlanetState("Sun", startMs, ayanamshaId).longitude) <= (COMBUST_ORB[planetId] || 0);
        for (let t = startMs + stepMs; t <= startMs + scanDays * 86400000 && events.length < 4; t += stepMs) {
          const curSt = getPlanetState(planetId, t, ayanamshaId);
          if (curSt.isRetrograde !== prevSt.isRetrograde) {
            let lo = t - stepMs, hi = t;
            let iterations = 0;
            while (hi - lo > 3600000 && iterations++ < 32) { const mid = lo + (hi - lo) / 2; if (!Number.isFinite(mid)) break; if (getPlanetState(planetId, mid, ayanamshaId).isRetrograde === prevSt.isRetrograde) lo = mid; else hi = mid; }
            const atS = getPlanetState(planetId, hi, ayanamshaId);
            events.push({ title: atS.isRetrograde ? "Stations Retrograde (Vakri)" : "Stations Direct (Margi)", detail: `Turns in ${atS.signShort} ${atS.degInSign.toFixed(1)}° · ${atS.nakshatra} P${atS.pada}`, ms: hi, tag: atS.isRetrograde ? "Vakri" : "Margi" });
          }
          const orb = COMBUST_ORB[planetId];
          if (orb) {
            const curComb = angularSeparation(curSt.longitude, getPlanetState("Sun", t, ayanamshaId).longitude) <= orb;
            if (curComb !== prevComb && events.length < 4) events.push({ title: curComb ? "Enters Combustion (Asta)" : "Exits Combustion (Udaya)", detail: `Within ±${orb}° of Sun in ${curSt.signShort} ${curSt.degInSign.toFixed(1)}°`, ms: t, tag: curComb ? "Asta" : "Rise" });
            prevComb = curComb;
          }
          prevSt = curSt;
        }
        return events.slice(0, 4);
      }

      function openPlanetDetail(planetId) {
        const p = PLANETS.find(x => x.id === planetId), profile = PLANET_PROFILES[planetId]; if (!p || !profile) return;
        const nowMs = Date.now(), cfg = AYANAMSHAS.find(a => a.id === state.ayanamshaId) || AYANAMSHAS[0];
        const live = getPlanetState(planetId, nowMs, state.ayanamshaId);
        const transits = findUpcomingTransits(planetId, nowMs, state.ayanamshaId, 4);
        const events = findPlanetEvents(planetId, nowMs, state.ayanamshaId);
        const isNode = planetId === "Rahu" || planetId === "Ketu";

        if (profile.isOuter) {
          el("planetModalContent").innerHTML = `
            <div class="pm-hero">
              <div class="pm-emblem" style="color:${p.color}; border-color:${p.color}55; background:${p.color}14;">${p.glyph}</div>
              <div><h2 class="pm-name" id="planetModalTitle">${p.id}</h2><div class="pm-sanskrit">${profile.sanskrit} · ${cfg.label}</div></div>
            </div>
            <div class="pm-stat-strip">
              <div class="pm-stat-box"><div class="pm-stat-k">Discovered</div><div class="pm-stat-v">${profile.discovered}</div></div>
              <div class="pm-stat-box"><div class="pm-stat-k">Full Orbit</div><div class="pm-stat-v">${profile.cycle}</div></div>
              <div class="pm-stat-box"><div class="pm-stat-k">Per Sign</div><div class="pm-stat-v">${profile.perSign}</div></div>
            </div>
            <div class="pm-grid">
              <div>
                <div class="pm-step-head"><span class="pm-step-num">01</span><span class="pm-step-title">Overview &amp; Role</span></div>
                <p class="pm-desc" style="margin-top:0;">${profile.overview}</p>
                <div class="pm-keywords">${profile.keywords.map(k => `<span class="pm-kw">${k}</span>`).join("")}</div>
              </div>
              <div class="pm-live-box">
                <span class="micro-label">Current Sky</span>
                <div class="pm-live-main">${live.signShort} ${live.degInSign.toFixed(1)}°${live.isRetrograde ? ' <span class="tiny-tag retro">R</span>' : ""}</div>
                <div class="pm-live-sub">${live.signName}</div>
                <div class="pm-live-sub">${live.nakshatra} · Pada ${live.pada}</div>
                ${live.isVargottama ? `<div class="pm-live-sub" style="color:var(--gold);">Vargottama</div>` : ""}
              </div>
            </div>
            <div class="pm-section">
              <div class="pm-step-head"><span class="pm-step-num">02</span><span class="pm-step-title">Constructive vs. Challenging Expression</span></div>
              <table class="pm-edu-table">
                <thead><tr><th>Domain</th><th>Balanced / High</th><th>Challenging / Low</th></tr></thead>
                <tbody>
                  ${profile.expressions.map(r => `<tr><td>${r[0]}</td><td class="good">${r[1]}</td><td class="warn">${r[2]}</td></tr>`).join("")}
                </tbody>
              </table>
            </div>
            <div class="pm-section">
              <div class="pm-step-head"><span class="pm-step-num">03</span><span class="pm-step-title">Rulership, Aspects &amp; Nakshatra Affinity</span></div>
              <table class="pm-edu-table">
                <thead><tr><th>Attribute</th><th>Modern Practical Use</th><th>Traditional Vedic Note</th></tr></thead>
                <tbody>
                  <tr><td>Sign Co-Ruler</td><td><strong>${profile.coRuler}</strong></td><td>Classical lord remains <strong>${profile.classicalLord}</strong></td></tr>
                  <tr><td>Aspects</td><td>${profile.aspects.join(" · ")}</td><td>No special Parashari house aspects</td></tr>
                  <tr><td>Nakshatra Affinity</td><td>${profile.nakshatraLords.join(", ")}</td><td>No official Vimshottari Dasha lordship</td></tr>
                  <tr><td>Higher Octave</td><td>${profile.higherOctave}</td><td>Supplementary generational layer</td></tr>
                </tbody>
              </table>
            </div>
            <div class="pm-section">
              <div class="pm-step-head"><span class="pm-step-num">04</span><span class="pm-step-title">When It Becomes Personal</span></div>
              <ul class="pm-checklist">${profile.triggers.map(t => `<li>${t}</li>`).join("")}</ul>
            </div>
            <div class="pm-section">
              <div class="pm-step-head" style="justify-content:space-between;">
                <div><span class="pm-step-num">05</span> <span class="pm-step-title">Next ${transits.length} Sign Transits</span></div>
                <span class="transit-sub">Tap to inspect chart</span>
              </div>
              ${transits.length ? transits.map((ev, i) => `<div class="pm-list-row" data-jump-ms="${ev.exactMs}" data-jump-planet="${planetId}"><div class="pm-row-main"><strong>${i + 1}. ${ev.fromShort} → ${ev.toSign}</strong><div class="transit-sub">${ev.nakshatra} · Pada ${ev.pada}</div></div><div class="pm-row-meta"><span class="pm-row-date">${formatInTz(ev.exactMs)}</span>${ev.isRetrograde ? `<span class="tiny-tag retro" style="margin-left:0;">R</span>` : ""}<span class="sage-pill">${formatCountdown(nowMs, ev.exactMs)}</span></div></div>`).join("") : `<p class="quiet-empty">No sign ingress found in the current scan horizon.</p>`}
            </div>
            <div class="pm-section">
              <div class="label-row" style="margin-bottom:6px;"><span class="micro-label">Upcoming Retrograde / Direct Stations</span></div>
              ${events.length ? events.map(ev => `<div class="pm-list-row pm-event-row"><div class="pm-row-main"><strong>${ev.title}</strong><div class="transit-sub">${ev.detail}</div></div><div class="pm-row-meta">${ev.ms ? `<span class="pm-row-date">${formatInTz(ev.ms)}</span>` : ""}<span class="reentry-tag">${ev.tag}</span></div></div>`).join("") : `<p class="quiet-empty">No major stations in the next 18 months.</p>`}
            </div>`;
        } else {
          el("planetModalContent").innerHTML = `
            <div class="pm-hero">
              <div class="pm-emblem" style="color:${p.color};">${p.glyph}</div>
              <div><h2 class="pm-name" id="planetModalTitle">${p.id}</h2><div class="pm-sanskrit">${profile.sanskrit} · ${cfg.label}</div></div>
            </div>
            <div class="pm-grid">
              <div><span class="micro-label">Significations &amp; Nature</span><p class="pm-desc">${profile.summary}</p><div class="pm-keywords">${profile.keywords.map(k => `<span class="pm-kw">${k}</span>`).join("")}</div></div>
              <div class="pm-live-box">
                <span class="micro-label">Current Sky</span>
                <div class="pm-live-main">${live.signShort} ${live.degInSign.toFixed(1)}°${live.isRetrograde ? ' <span class="tiny-tag retro">R</span>' : ""}</div>
                <div class="pm-live-sub">${live.signName}</div>
                <div class="pm-live-sub">${live.nakshatra} · Pada ${live.pada}</div>
                ${live.dignity ? `<div class="pm-live-sub" style="color:var(--gold);">${DIGNITY_LABEL[live.dignity]}${live.isVargottama ? " · Vargottama" : ""}</div>` : (live.isVargottama ? `<div class="pm-live-sub" style="color:var(--gold);">Vargottama</div>` : "")}
              </div>
            </div>
            <div class="pm-ref-grid">
              <div class="pm-ref-card">
                <span class="micro-label">Aspects (Drishti)</span>
                <div class="pm-ref-pills">${profile.aspects.map(a => `<span class="pm-aspect-pill">${a}</span>`).join("")}</div>
                <p class="pm-ref-note">${profile.aspectNote}</p>
              </div>
              <div class="pm-ref-card">
                <span class="micro-label">Nakshatra Lordship</span>
                <div class="pm-ref-pills">${profile.nakshatraLords.map(n => `<span class="pm-nak-pill">${n}</span>`).join("")}</div>
                <p class="pm-ref-note">Rules these 3 Nakshatras in Vimshottari order.</p>
              </div>
            </div>
            <div class="pm-section">
              <div class="label-row" style="margin-bottom:6px;"><span class="micro-label">Next ${transits.length} Sign Transits</span><span class="transit-sub">Tap to inspect chart</span></div>
              ${transits.map((ev, i) => `<div class="pm-list-row" data-jump-ms="${ev.exactMs}" data-jump-planet="${planetId}"><div class="pm-row-main"><strong>${i + 1}. ${ev.fromShort} → ${ev.toSign}</strong><div class="transit-sub">${ev.nakshatra} · Pada ${ev.pada}</div></div><div class="pm-row-meta"><span class="pm-row-date">${formatInTz(ev.exactMs)}</span>${ev.isRetrograde && !isNode ? `<span class="tiny-tag retro" style="margin-left:0;">R</span>` : ""}<span class="sage-pill">${formatCountdown(nowMs, ev.exactMs)}</span></div></div>`).join("")}
            </div>
            <div class="pm-section">
              <div class="label-row" style="margin-bottom:6px;"><span class="micro-label">Upcoming Planetary Events</span></div>
              ${events.length ? events.map(ev => `<div class="pm-list-row pm-event-row"><div class="pm-row-main"><strong>${ev.title}</strong><div class="transit-sub">${ev.detail}</div></div><div class="pm-row-meta">${ev.ms ? `<span class="pm-row-date">${formatInTz(ev.ms)}</span>` : ""}<span class="reentry-tag">${ev.tag}</span></div></div>`).join("") : `<p class="quiet-empty">No major stations or combustion events in the immediate window.</p>`}
            </div>`;
        }

        el("planetModalContent").querySelectorAll("[data-jump-ms]").forEach(row => {
          row.addEventListener("click", () => {
            const ms = Number(row.dataset.jumpMs), pid = row.dataset.jumpPlanet;
            closePlanetDetail();
            showSnapshot(getAllPlanetsSnapshot(ms + 60000, state.ayanamshaId), `${pid} transit · ${formatCountdown(nowMs, ms)}`, [pid]);
            el("chartHeading").scrollIntoView({ behavior: "smooth", block: "start" });
          });
        });
        el("planetModalBackdrop").classList.add("open"); document.body.style.overflow = "hidden";
      }
      function closePlanetDetail() { el("planetModalBackdrop").classList.remove("open"); document.body.style.overflow = ""; }

      let transitRenderToken = 0;
      function renderNextTransits() {
        const list = el("transitsList"); if (!list) return;
        const cfg = AYANAMSHAS.find(a => a.id === state.ayanamshaId) || AYANAMSHAS[0];
        const label = el("transitsAyanamshaLabel");
        if (label) label.textContent = cfg.label;
        const token = ++transitRenderToken, baseMs = Date.now(), planets = getVisiblePlanets();
        list.innerHTML = "";
        const status = document.createElement("p");
        status.className = "quiet-empty";
        status.textContent = "Calculating planetary transits…";
        list.appendChild(status);
        let index = 0;
        function renderNextPlanet() {
          if (token !== transitRenderToken) return;
          if (index >= planets.length) { status.remove(); return; }
          const p = planets[index++];
          try {
            if (p.id === "Uranus") {
              const div = document.createElement("div");
              div.className = "transit-divider";
              div.textContent = "Outer Planets · Generational Guide";
              list.appendChild(div);
            }
            const events = findUpcomingTransits(p.id, baseMs, state.ayanamshaId, p.id === "Jupiter" ? 2 : 1);
            const displayEvents = (events.length === 2 && events[0].isRetrograde) ? events : [events[0]].filter(Boolean);
            displayEvents.forEach((ev, idx) => {
              const row = document.createElement("div"); row.className = "transit-row";
              const isNode = p.id === "Rahu" || p.id === "Ketu";
              const badge = ev.isRetrograde ? `<span class="tiny-tag retro" style="margin-left:0;">${isNode ? "Mean Retro" : "Retrograde"}</span>` : (idx === 1 ? `<span class="reentry-tag">Final / Direct</span>` : "");
              row.innerHTML = `
                <div class="transit-planet"><span style="color:${p.color}; width:16px; text-align:center;">${p.glyph}</span><span>${p.id}${idx === 1 ? " <span style='font-size:0.68rem; color:var(--ink-muted); font-weight:400;'>(2nd)</span>" : ""}</span></div>
                <div class="transit-move"><div>${ev.fromShort} → <strong>${ev.toSign}</strong></div><div class="transit-sub">${ev.nakshatra} · Pada ${ev.pada}</div></div>
                <div class="transit-time"><span>${formatInTz(ev.exactMs)}</span><span class="transit-sub">${ev.isRetrograde && !isNode ? "Backward crossing" : "Forward ingress"}</span></div>
                <div class="transit-tags">${badge}<span class="sage-pill">${formatCountdown(baseMs, ev.exactMs)}</span></div>`;
              row.addEventListener("click", () => openPlanetDetail(p.id));
              list.appendChild(row);
            });
            status.remove();
          } catch (error) {
            console.error("[Celestial Query Engine] Transit calculation failed for", p.id, error);
            status.textContent = "Some transit data could not be calculated.";
          }
          if (index < planets.length) setTimeout(renderNextPlanet, 0);
          else status.remove();
        }
        setTimeout(renderNextPlanet, 0);
      }

      function showSnapshot(snap, subtitle, highlighted) {
        state.currentSnapshot = snap; state.currentSubtitle = subtitle; state.currentHighlighted = highlighted || [];
        updateAyanamshaReadout(snap.utcMs); renderChartView();
      }

      function executeSearch() {
        if (!state.placements.length && !state.aspects.length) { el("validationBox").className = "inline-alert"; el("validationBox").textContent = "Add a planet placement or aspect rule first."; return; }
        showValidationBanner();
        const req = new Set(); state.placements.forEach(r => req.add(r.planet)); state.aspects.forEach(a => { req.add(a.planetA); req.add(a.planetB); });
        const query = { ayanamshaId: state.ayanamshaId, placements: state.placements.map(r => ({ ...r })), aspects: state.aspects.map(a => ({ ...a })), requiredPlanets: Array.from(req) };
        const startUtcMs = getStartUtcMs(), dir = state.direction, dirWord = dir === "past" ? "Past" : "Future";

        el("searchBtn").disabled = true; el("searchBtn").textContent = "Scanning…"; el("cancelBtn").style.display = "inline-flex"; el("progressWrap").classList.add("active");
        runFutureSearchAsync(query, startUtcMs, state.horizon, state.maxResults, dir,
          pct => { el("progressFill").style.width = `${pct}%`; el("progressLabel").textContent = `${pct}%`; },
          ({ windows, bestPartial, elapsedMs, error }) => {
            el("searchBtn").disabled = false; el("searchBtn").textContent = `Find ${dirWord} Dates`; el("cancelBtn").style.display = "none"; el("progressWrap").classList.remove("active");
            if (error) {
              console.error("[Celestial Query Engine] Search failed:", error);
              el("validationBox").className = "inline-alert";
              el("validationBox").textContent = "The search could not complete. Please review your filters and try again.";
              return;
            }
            state.results = windows; state.selectedWindowIdx = windows.length ? 0 : -1;
            const cfg = AYANAMSHAS.find(a => a.id === query.ayanamshaId) || AYANAMSHAS[0];
            el("computeBadge").style.display = "inline-flex"; el("computeBadge").textContent = `${elapsedMs} ms`;
            el("resultsMeta").textContent = windows.length ? `${windows.length} ${dir === "past" ? "past" : "upcoming"} ${cfg.label} window${windows.length > 1 ? "s" : ""} within ${state.horizon}Y` : `No exact ${dir} match within ${state.horizon}Y`;
            renderResults(startUtcMs, query.requiredPlanets, bestPartial, cfg.label);
            if (windows.length) showSnapshot(windows[0].snapshot, `Match #1 · ${formatCountdown(startUtcMs, dir === "past" ? windows[0].endMs : windows[0].startMs)}`, query.requiredPlanets);
            else if (bestPartial) showSnapshot(getAllPlanetsSnapshot(bestPartial.utcMs, query.ayanamshaId), `Closest partial (${Math.round(bestPartial.score * 100)}%)`, query.requiredPlanets);
          });
      }

      function renderResults(startUtcMs, highlighted, bestPartial, ayanamshaLabel) {
        const box = el("resultsContainer"); box.innerHTML = "";
        if (!state.results.length) {
          box.innerHTML = bestPartial ? `<div class="inline-alert info" style="margin-top:0;">Closest partial match: <strong>${Math.round(bestPartial.score * 100)}%</strong> around <strong>${formatInTz(bestPartial.utcMs)}</strong>.</div>` : `<p class="quiet-empty">No exact ${ayanamshaLabel} alignment found in this horizon.</p>`;
          return;
        }
        state.results.forEach((w, idx) => {
          const row = document.createElement("div"); row.className = "match-row" + (idx === state.selectedWindowIdx ? " selected" : "");
          const summaryLine = highlighted.map(pid => { const st = w.snapshot.planets[pid]; return `${pid} ${st.signShort} ${st.degInSign.toFixed(1)}° · ${st.nakshatra} P${st.pada}${st.dignity ? ` [${DIGNITY_LABEL[st.dignity]}]` : ""}${st.isRetrograde ? " [R]" : ""}`; }).join("  ·  ");
          row.innerHTML = `
            <div class="match-top"><div class="match-badge-group"><span class="rank-num">${idx + 1}</span><span class="sage-pill">${formatCountdown(startUtcMs, state.direction === "past" ? w.endMs : w.startMs)}</span></div><span style="font-size:0.73rem; color:var(--ink-muted);">${formatDuration(w.endMs - w.startMs)}</span></div>
            <div class="match-times"><div>Start <strong>${formatInTz(w.startMs)}</strong></div><div>End <strong>${formatInTz(w.endMs)}</strong></div></div>
            <div class="match-planets">${summaryLine}</div>
            <div class="match-actions"><button type="button" class="text-btn muted" data-action="copy">Copy</button><button type="button" class="text-btn muted" data-action="ics">Export .ics</button></div>`;
          row.addEventListener("click", e => { if (e.target.closest("[data-action]")) return; state.selectedWindowIdx = idx; renderResults(startUtcMs, highlighted, bestPartial, ayanamshaLabel); showSnapshot(w.snapshot, `Match #${idx + 1} · ${formatCountdown(startUtcMs, state.direction === "past" ? w.endMs : w.startMs)}`, highlighted); });
          row.querySelector('[data-action="copy"]').addEventListener("click", () => copyText(`Match #${idx + 1} (${ayanamshaLabel})\nStart: ${formatInTz(w.startMs)}\nEnd: ${formatInTz(w.endMs)}\n${summaryLine}`));
          row.querySelector('[data-action="ics"]').addEventListener("click", () => downloadIcs(w, idx));
          box.appendChild(row);
        });
      }

      function applyPreset(idx) {
        const p = PRESETS[idx]; state.activePresetIdx = idx; state.ayanamshaId = p.ayanamshaId; state.horizon = p.horizon;
        state.placements = p.placements.map(r => ({ ...r, uid: state.nextId++ }));
        state.aspects = p.aspects.map(a => ({ ...a, uid: state.nextId++ }));
        renderPresets(); renderAyanamshaChips(); renderHorizonChips(); renderMaxResultsChips();
        renderPlacements(); renderAspects(); executeSearch();
      }

      // Events
      function syncDirectionUI() {
        const isPast = state.direction === "past";
        document.querySelectorAll("#directionTabs .chart-tab").forEach(tab => { const a = tab.dataset.dir === state.direction; tab.classList.toggle("active", a); tab.setAttribute("aria-selected", String(a)); });
        el("horizonLabel").textContent = isPast ? "Past Lookback" : "Future Horizon";
        el("searchBtn").textContent = isPast ? "Find Past Dates" : "Find Future Dates";
        el("resultsHeading").textContent = isPast ? "Past Windows" : "Upcoming Windows";
      }
      document.querySelectorAll("#directionTabs .chart-tab").forEach(tab => tab.addEventListener("click", () => { cancelActiveSearch(); state.direction = tab.dataset.dir; syncDirectionUI(); }));
      document.querySelectorAll("#styleTabs .chart-tab").forEach(tab => tab.addEventListener("click", () => { state.chartStyle = tab.dataset.style; renderChartView(); }));
      document.querySelectorAll("#vargaTabs .chart-tab").forEach(tab => tab.addEventListener("click", () => { state.varga = tab.dataset.varga; renderChartView(); }));

      el("lagnaSelect").addEventListener("change", e => setLagnaSign(Number(e.target.value)));
      el("resetLagnaBtn").addEventListener("click", () => setLagnaSign(0));
      document.querySelectorAll("[data-outer-toggle]").forEach(btn => {
        btn.addEventListener("click", () => setOuterPlanets(!state.showOuter));
      });

      el("startDateInput").addEventListener("change", cancelActiveSearch);
      el("timezoneSelect")?.addEventListener("change", e => {
        state.timezone = e.target.value;
        renderChartView();
        renderNextTransits();
        if (state.results.length) {
          const cfg = AYANAMSHAS.find(a => a.id === state.ayanamshaId) || AYANAMSHAS[0];
          const req = new Set(); state.placements.forEach(r => req.add(r.planet)); state.aspects.forEach(a => { req.add(a.planetA); req.add(a.planetB); });
          renderResults(getStartUtcMs(), Array.from(req), null, cfg.label);
        }
        showToast(`Timezone: ${getTzShortLabel(state.timezone)}`);
      });

      el("themeToggleBtn")?.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "linen" ? "night" : "linen";
        document.documentElement.setAttribute("data-theme", next);
        const icon = el("themeIcon"), label = el("themeLabel");
        if (icon) icon.textContent = next === "linen" ? "☾" : "☀";
        if (label) label.textContent = next === "linen" ? "Night Sky" : "Linen";
      });
      el("addPlacementBtn").addEventListener("click", () => { state.placements.push({ uid: state.nextId++, planet: "Jupiter", signIndex: 4, nakshatra: "", pada: null, retrograde: "any", dignity: "" }); state.activePresetIdx = -1; renderPresets(); renderPlacements(); });
      el("addAspectBtn").addEventListener("click", () => { state.aspects.push({ uid: state.nextId++, planetA: "Sun", planetB: "Mercury", angle: 0, orb: 3 }); state.activePresetIdx = -1; renderPresets(); renderAspects(); });
      el("searchBtn").addEventListener("click", executeSearch);
      el("cancelBtn").addEventListener("click", cancelActiveSearch);
      el("resetBtn").addEventListener("click", () => { cancelActiveSearch(); state.placements = []; state.aspects = []; state.results = []; state.activePresetIdx = -1; renderPresets(); renderPlacements(); renderAspects(); el("resultsContainer").innerHTML = `<p class="quiet-empty">Add rules or choose a preset above.</p>`; el("resultsMeta").textContent = "Showing today's live transit above"; el("computeBadge").style.display = "none"; el("validationBox").classList.add("hidden"); });
      el("pmCloseBtn").addEventListener("click", closePlanetDetail);
      el("planetModalBackdrop").addEventListener("click", e => { if (e.target === el("planetModalBackdrop")) closePlanetDetail(); });
      document.addEventListener("keydown", e => { if (e.key === "Escape") closePlanetDetail(); });
      el("showTodayBtn").addEventListener("click", () => { showSnapshot(getAllPlanetsSnapshot(Date.now(), state.ayanamshaId), `Live transit · Today (${AYANAMSHAS.find(a => a.id === state.ayanamshaId).label})`, []); });

      (function init() {
        try {
          const nowMs = Date.now(), nowD = new Date(nowMs);
          el("startDateInput").value = nowD.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
          populateLagnaSelect(); renderPresets(); renderAyanamshaChips(); renderHorizonChips(); renderMaxResultsChips();
          renderPlacements(); renderAspects();
          showSnapshot(getAllPlanetsSnapshot(nowMs, "lahiri"), "Live transit · Today (Lahiri)", []);
          renderNextTransits();
          el("resultsContainer").innerHTML = `<p class="quiet-empty">Select a preset above or add rules and click <strong>Find Future Dates</strong>.</p>`;
          el("resultsMeta").textContent = "Showing today's live transit above";
        } catch (error) {
          console.error("[Celestial Query Engine] Initialization failed:", error);
          const alert = document.createElement("div");
          alert.className = "inline-alert";
          alert.setAttribute("role", "alert");
          alert.textContent = "The celestial engine could not initialize. Please refresh the page; if the problem continues, contact support.";
          (document.querySelector(".page") || document.body).prepend(alert);
        }
      })();
    // Keep the iframe content-sized so the host page (and its footer) share
    // one natural document scroll instead of nested, competing scroll regions.
    const reportDocumentHeight = () => {
      const root = document.documentElement;
      const body = document.body;
      const height = Math.max(
        root.scrollHeight, root.offsetHeight, root.clientHeight,
        body.scrollHeight, body.offsetHeight, body.clientHeight
      );
      window.parent.postMessage({ type: "purvaphalguni:engine-height", height }, "*");
    };
    let heightFrame = 0;
    const scheduleHeightReport = () => {
      if (heightFrame) cancelAnimationFrame(heightFrame);
      heightFrame = requestAnimationFrame(reportDocumentHeight);
    };
    const heightObserver = new ResizeObserver(scheduleHeightReport);
    heightObserver.observe(document.documentElement);
    heightObserver.observe(document.body);
    const contentObserver = new MutationObserver(scheduleHeightReport);
    contentObserver.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    window.addEventListener("load", scheduleHeightReport, { once: true });
    window.addEventListener("resize", scheduleHeightReport);
    scheduleHeightReport();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
