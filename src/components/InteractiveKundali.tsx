import React, { useState, useEffect, useMemo } from 'react';
import { type ChartResult, type ChartError } from '../services/currentSkyChartService';
import { Sparkles, Maximize2, RefreshCw, AlertTriangle } from 'lucide-react';
import { buildPlanetDetails } from '../utils/planetPosition';
import { getPlanetStatusSymbols, isVargottamFromCharts, ASTRO_SYMBOL_LEGEND } from '../utils/planetStatusSymbols';
import { normalizeJHoraResponse, type NormalizedHoroscope } from '../services/jhoraNormalizer';
import { HOUSE_DETAILS, ZODIAC_SIGNS } from '../utils/vedicCalculations';
import type { ChartType as DivisionalChartType } from './public/ChartTypeSelector';

/**
 * Interactive Kundali
 *
 * Displays Vedic astrology charts (D1, D9, D6) normalized from JHora API response.
 * Uses typed normalization layer to cleanly decouple API schemas from presentation.
 */

interface InteractiveKundaliProps {
  data?: any;
  isCalculating?: boolean;
  reducedMotion?: boolean;
  chartType?: DivisionalChartType | 'north' | 'south' | string;
}

type ChartPoint = { x: number; y: number };
type PlanetLabel = { text: string; x: number; y: number; fontSize: number };

function insidePolygon(point: ChartPoint, polygon: ChartPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Centred, deterministic planet constellations. No labels are discarded. */
function arrangeHouseBodies(points: string, sign: ChartPoint, bodies: any[], _houseNumber: number): PlanetLabel[] {
  const polygon = points.split(' ').map(pair => { const [x, y] = pair.split(',').map(Number); return { x, y }; });
  const centre = {
    x: polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length,
    y: polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length,
  };
  const names = bodies.map(body => (body.shortCode || body.name.slice(0, 2)) + (body.statusSymbols || ''));
  const count = names.length;
  if (!count) return [];

  // The centroid is the geometric centre of each convex house (triangles and diamonds).
  // With two bodies, their midpoint is the centroid; three form a triangle, etc.
  const orientations = count === 2 ? [0, Math.PI / 2] : [-Math.PI / 2, 0, Math.PI / 4, Math.PI / 2];
  for (const fontSize of [11, 10, 9, 8, 7, 6]) {
    const dimensions = names.map(name => ({ w: Math.max(12, name.length * fontSize * 0.7 + 4), h: fontSize + 5 }));
    const fits = (p: ChartPoint, size: { w: number; h: number }) => {
      const halfW = size.w / 2 + 3, halfH = size.h / 2 + 3;
      return [
        { x: p.x - halfW, y: p.y - halfH }, { x: p.x + halfW, y: p.y - halfH },
        { x: p.x - halfW, y: p.y + halfH }, { x: p.x + halfW, y: p.y + halfH },
      ].every(corner => insidePolygon(corner, polygon));
    };
    const noCollision = (positions: ChartPoint[]) => positions.every((p, i) => {
      const a = dimensions[i];
      const signClear = Math.abs(p.x - sign.x) >= (a.w + 16) / 2 + 2 || Math.abs(p.y - sign.y) >= (a.h + 16) / 2 + 2;
      return signClear && positions.every((q, j) => j <= i || Math.abs(p.x - q.x) >= (a.w + dimensions[j].w) / 2 + 3 || Math.abs(p.y - q.y) >= (a.h + dimensions[j].h) / 2 + 3);
    });
    for (const orientation of orientations) {
      // Try a compact regular n-gon first, expanding only until labels no longer overlap.
      // Every candidate is centred on the house centroid and stays well within its edges.
      for (let radius = count === 1 ? 0 : 13; radius <= 75; radius += 2) {
        const positions = names.map((_, i) => count === 1 ? centre : ({
          x: centre.x + radius * Math.cos(orientation + 2 * Math.PI * i / count),
          y: centre.y + radius * Math.sin(orientation + 2 * Math.PI * i / count),
        }));
        if (positions.every((p, i) => fits(p, dimensions[i])) && noCollision(positions)) {
          return positions.map((p, i) => ({ ...p, text: names[i], fontSize }));
        }
        if (count === 1) break;
      }
    }
  }
  // Extremely dense combinations are rendered at their actual house centre;
  // the chart never substitutes a +N indicator for a celestial body.
  return names.map((text, i) => ({ text, x: centre.x, y: centre.y + (i - (count - 1) / 2) * 7, fontSize: 6 }));
}

export const InteractiveKundali: React.FC<InteractiveKundaliProps> = ({
  data,
  isCalculating = false,
  reducedMotion = false,
  chartType: propChartType,
}) => {
  const [chartType, setChartType] = useState<'north' | 'south'>(
    propChartType === 'south' ? 'south' : 'north'
  );
  const [division, setDivision] = useState<'d1' | 'd9' | 'd6'>(() => {
    if (propChartType === 'D1' || propChartType === 'D9' || propChartType === 'D6') {
      return propChartType.toLowerCase() as 'd1' | 'd9' | 'd6';
    }
    return 'd1';
  });
  const [selectedHouse, setSelectedHouse] = useState<number | null>(1);

  useEffect(() => {
    if (propChartType === 'D1' || propChartType === 'D9' || propChartType === 'D6') {
      setDivision(propChartType.toLowerCase() as 'd1' | 'd9' | 'd6');
    } else if (propChartType === 'north' || propChartType === 'south') {
      setChartType(propChartType);
    }
  }, [propChartType]);

  // Normalize incoming payload via typed normalization layer
  const normalized: NormalizedHoroscope = useMemo(() => normalizeJHoraResponse(data), [data]);

  const currentDiv = division === 'd1'
    ? normalized.divisionalCharts.d1
    : division === 'd9'
    ? normalized.divisionalCharts.d9
    : normalized.divisionalCharts.d6;

  // Memoize derived chart data so unrelated UI changes avoid recomputation.
  const activePlanets = useMemo(() => currentDiv?.planets || [], [currentDiv]);
  const ascendant = currentDiv?.ascendant || null;
  const allBodies = useMemo(
    () => currentDiv?.allBodies || (ascendant ? [ascendant, ...activePlanets] : activePlanets),
    [currentDiv, ascendant, activePlanets]
  );
  const planetDetails = useMemo(() => buildPlanetDetails(allBodies), [allBodies]);
  const d1Bodies = normalized.divisionalCharts.d1?.planets || [];
  const d9Bodies = normalized.divisionalCharts.d9?.planets || [];
  const symbolsFor = (body: any) => getPlanetStatusSymbols(body, isVargottamFromCharts(body, d1Bodies, d9Bodies));
  const orderedPlanetDetails = useMemo(() => {
    const order = ['Ascendant', 'Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    return [...planetDetails].sort((a, b) => {
      const ai = order.findIndex(name => name.toLowerCase() === a.name?.toLowerCase());
      const bi = order.findIndex(name => name.toLowerCase() === b.name?.toLowerCase());
      return (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi);
    });
  }, [planetDetails]);

  // A reproducible symbolic indicator, not a prediction about an unspoken question.
  // Only the current D1 sky is used; changing chart style or selected house won't alter it.
  const celestialInclination = useMemo(() => {
    const sky = normalized.divisionalCharts.d1;
    const bodies = sky?.planets || [];
    if (!sky?.ascendant || bodies.length === 0) return null;
    const weighted = bodies.filter((body: any) =>
      ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn'].includes(String(body.name).toLowerCase()) &&
      Number.isFinite(body.signNumber) && body.signNumber >= 1 && body.signNumber <= 12
    );
    if (weighted.length < 5) return null;
    const supportiveSigns = new Set([1, 2, 4, 5, 7, 9, 11]);
    const supportive = weighted.reduce((total: number, body: any) =>
      total + (supportiveSigns.has(body.signNumber) ? 1 : 0), 0);
    // Deliberately limited to 20–80: this scale isn't a probability or a yes/no verdict.
    return Math.round(20 + (supportive / weighted.length) * 60);
  }, [normalized]);

  // Sign indices (1-12) for each house (1-12)
  // House 1 has sign ascendant.signNumber
  const getHouseSignNumber = (houseNum: number): number => {
    if (!ascendant || typeof ascendant.signNumber !== 'number') return houseNum;
    return ((ascendant.signNumber - 1 + (houseNum - 1)) % 12) + 1;
  };

  // Planets located in a given house
  const getHousePlanets = (houseNum: number): typeof activePlanets => {
    const list = activePlanets.filter((p: any) => p.house === houseNum);
    if (houseNum === 1 && ascendant) {
      return [ascendant, ...list];
    }
    return list;
  };

  // Selected house metadata
  const selectedHouseNum = selectedHouse || 1;
  const currentHouseSignNum = getHouseSignNumber(selectedHouseNum);
  const currentHouseSign = ZODIAC_SIGNS[currentHouseSignNum - 1];
  const currentHouseDetails = HOUSE_DETAILS[selectedHouseNum];
  const currentHousePlanets = getHousePlanets(selectedHouseNum);

  return (
    <div
      className="bg-white rounded-2xl border border-[#E8E2D8] p-3 sm:p-5 lg:p-7 shadow-sm transition-all duration-300 hover:shadow-md hover:border-[#C59B4B]/40"
    >
      {/* Chart Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E8E2D8]/60">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider text-[#C59B4B] font-semibold">
              {division === 'd1' ? 'Rasi Kundali (D1)' : division === 'd9' ? 'Navamsa Kundali (D9)' : 'Shashthamsha (D6)'}
            </span>
            <span className="text-xs text-[#94A3B8]">·</span>
            <span className="text-xs text-[#64748B]">Parashari Sidereal (Lahiri)</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-serif font-medium text-[#0F172A] mt-0.5">
            {chartType === 'north' ? 'North Indian Diamond Chart' : 'South Indian Square Chart'}
          </h3>
        </div>

        {/* Segmented Controls for Chart Style and Division */}
        <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center gap-2 w-full lg:w-auto">
          {/* Division Selector */}
          <div className="flex flex-wrap sm:inline-flex max-w-full p-1 bg-[#F5F2EB] rounded-xl text-[11px] sm:text-xs font-medium border border-[#E8E2D8]/60">
            <button
              onClick={() => setDivision('d1')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all duration-200 transform active:scale-95 cursor-pointer ${
                division === 'd1'
                  ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#C59B4B]/40'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
              }`}
            >
              D1 Rasi
            </button>
            <button
              onClick={() => setDivision('d9')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all duration-200 transform active:scale-95 cursor-pointer ${
                division === 'd9'
                  ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#C59B4B]/40'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
              }`}
            >
              D9 Navamsa
            </button>
            <button
              onClick={() => setDivision('d6')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all duration-200 transform active:scale-95 cursor-pointer ${
                division === 'd6'
                  ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#C59B4B]/40'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
              }`}
            >
              D6 Shashthamsha
            </button>
          </div>

          {/* Style Selector */}
          <div className="flex flex-wrap sm:inline-flex max-w-full p-1 bg-[#F5F2EB] rounded-xl text-[11px] sm:text-xs font-medium border border-[#E8E2D8]/60">
            <button
              onClick={() => setChartType('north')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all duration-200 transform active:scale-95 cursor-pointer ${
                chartType === 'north'
                  ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#C59B4B]/40'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
              }`}
            >
              North Diamond
            </button>
            <button
              onClick={() => setChartType('south')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all duration-200 transform active:scale-95 cursor-pointer ${
                chartType === 'south'
                  ? 'bg-white text-[#0F172A] shadow-md font-semibold scale-105 ring-1 ring-[#C59B4B]/40'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:scale-105'
              }`}
            >
              South Square
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-[10px] text-[#64748B]" aria-label="Planet status symbols legend">
        {ASTRO_SYMBOL_LEGEND.map(item => <span key={item.meaning}><strong className="text-[#A77A2C]">{item.symbol}</strong> {item.meaning}</span>)}
      </div>

      {/* Main Chart Canvas with subtle drawing animation */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-x-10 lg:gap-y-5 items-start">
        {/* SVG Chart Graphic */}
        <div className="min-w-0 flex flex-col items-center justify-start relative lg:col-start-1 lg:row-start-1">
          {isCalculating && (
            <div className="absolute inset-0 bg-white/80 backdrop-blur-xs z-20 flex flex-col items-center justify-center rounded-xl">
              <RefreshCw className="w-8 h-8 text-[#C59B4B] animate-spin mb-2" />
              <p className="text-sm font-serif text-[#0F172A]">Harmonizing sidereal coordinates...</p>
            </div>
          )}

          <div className="w-full max-w-[500px] aspect-square relative select-none mx-auto">
            {chartType === 'north' ? (
              /* North Indian Diamond Kundali (Authentic Geometric Construction) */
              <svg
                viewBox="0 0 400 400"
                className="w-full h-full drop-shadow-xs"
                style={{ overflow: 'visible' }}
              >
                <defs>
                  <filter id="goldGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="1" stdDeviation="1" floodColor="#C59B4B" floodOpacity="0.3" />
                  </filter>
                </defs>

                {/* Outer Bound Square */}
                <rect
                  x="10"
                  y="10"
                  width="380"
                  height="380"
                  fill="#FCFBF9"
                  stroke="#C59B4B"
                  strokeWidth="1.5"
                  className={reducedMotion ? '' : 'transition-all duration-700'}
                />

                {/* Diagonal lines crossing corners */}
                <line x1="10" y1="10" x2="390" y2="390" stroke="#C59B4B" strokeWidth="1.25" opacity="0.8" />
                <line x1="390" y1="10" x2="10" y2="390" stroke="#C59B4B" strokeWidth="1.25" opacity="0.8" />

                {/* Inner Diamond (Kendra diamond) */}
                <polygon
                  points="200,10 390,200 200,390 10,200"
                  fill="none"
                  stroke="#C59B4B"
                  strokeWidth="1.25"
                  opacity="0.85"
                />

                {/* 12 House Polygons (Clickable & Color-Reactive) */}
                {[
                  { h: 1, points: '200,10 295,105 200,200 105,105', signX: 200, signY: 150, px: 200, py: 83 },
                  { h: 2, points: '10,10 200,10 105,105', signX: 105, signY: 73, px: 105, py: 32 },
                  { h: 3, points: '10,10 10,200 105,105', signX: 73, signY: 105, px: 32, py: 105 },
                  { h: 4, points: '10,200 105,105 200,200 105,295', signX: 150, signY: 200, px: 83, py: 200 },
                  { h: 5, points: '10,200 10,390 105,295', signX: 73, signY: 295, px: 32, py: 295 },
                  { h: 6, points: '10,390 200,390 105,295', signX: 105, signY: 327, px: 105, py: 368 },
                  { h: 7, points: '200,200 105,295 200,390 295,295', signX: 200, signY: 250, px: 200, py: 317 },
                  { h: 8, points: '200,390 390,390 295,295', signX: 295, signY: 327, px: 295, py: 368 },
                  { h: 9, points: '390,200 390,390 295,295', signX: 327, signY: 295, px: 368, py: 295 },
                  { h: 10, points: '200,200 295,105 390,200 295,295', signX: 250, signY: 200, px: 317, py: 200 },
                  { h: 11, points: '390,10 390,200 295,105', signX: 327, signY: 105, px: 368, py: 105 },
                  { h: 12, points: '200,10 390,10 295,105', signX: 295, signY: 73, px: 295, py: 32 },
                ].map((house) => {
                  const housePlanets = getHousePlanets(house.h);
                  const isSelected = selectedHouse === house.h;
                  const signNum = getHouseSignNumber(house.h);

                  return (
                    <g key={house.h} className="cursor-pointer" onClick={() => setSelectedHouse(house.h)}>
                      {/* House polygon */}
                      <polygon
                        points={house.points}
                        fill={isSelected ? '#FAF3E3' : 'transparent'}
                        stroke={isSelected ? '#C59B4B' : 'transparent'}
                        strokeWidth="1.5"
                        className="transition-colors hover:fill-[#FBF7EE]"
                      />

                      {/* Sign Number */}
                      <text
                        x={house.signX}
                        y={house.signY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="font-mono text-xs font-bold fill-[#C59B4B] pointer-events-none select-none"
                      >
                        {signNum}
                      </text>

                      {/* Constellation-style placement: every body inside its own house. */}
                      {arrangeHouseBodies(house.points, { x: house.signX, y: house.signY }, housePlanets.map((body: any) => ({ ...body, statusSymbols: symbolsFor(body) })), house.h).map((label, idx) => {
                        const body = housePlanets[idx];
                        return <text key={body.name + idx} x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central" fontSize={label.fontSize} fontWeight="600" fontFamily="Georgia, serif" fill={body.isRetrograde ? '#B91C1C' : body.name === 'Ascendant' ? '#A77A2C' : '#0F172A'} className="pointer-events-none select-none">{body.shortCode || body.name.slice(0, 2)}<tspan fontSize="70%" baselineShift="super">{symbolsFor(body)}</tspan></text>;
                      })}
                    </g>
                  );
                })}
              </svg>
            ) : (
              /* South Indian Square Kundali (Authentic 4x4 Perimeter Grid) */
              <div className="relative w-full h-full bg-[#FCFBF9] rounded-xl border border-[#C59B4B] grid grid-cols-4 grid-rows-4 p-1 gap-1 text-xs select-none">
                {[
                  // Perimeter sign order (clockwise, starting top-left Pisces)
                  { row: 1, col: 1, signNum: 12, name: 'Pisces' },
                  { row: 1, col: 2, signNum: 1, name: 'Aries' },
                  { row: 1, col: 3, signNum: 2, name: 'Taurus' },
                  { row: 1, col: 4, signNum: 3, name: 'Gemini' },
                  { row: 2, col: 4, signNum: 4, name: 'Cancer' },
                  { row: 3, col: 4, signNum: 5, name: 'Leo' },
                  { row: 4, col: 4, signNum: 6, name: 'Virgo' },
                  { row: 4, col: 3, signNum: 7, name: 'Libra' },
                  { row: 4, col: 2, signNum: 8, name: 'Scorpio' },
                  { row: 4, col: 1, signNum: 9, name: 'Sagittarius' },
                  { row: 3, col: 1, signNum: 10, name: 'Capricorn' },
                  { row: 2, col: 1, signNum: 11, name: 'Aquarius' },
                ].map((b) => {
                  const derivedHouse = ascendant && typeof ascendant.signNumber === 'number'
                    ? ((b.signNum - ascendant.signNumber + 12) % 12) + 1
                    : b.signNum;
                  const planetsInSign = allBodies.filter((p: any) => p.signNumber === b.signNum);
                  const isLagna = ascendant && ascendant.signNumber === b.signNum;
                  const isSelected = selectedHouse === derivedHouse;

                  return (
                    <div
                      key={b.signNum}
                      onClick={() => setSelectedHouse(derivedHouse)}
                      style={{ gridRow: b.row, gridColumn: b.col }}
                      className={`p-1.5 rounded-lg border transition-all duration-200 cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-[#FAF3E3] border-[#C59B4B] shadow-xs'
                          : 'bg-white border-[#E8E2D8] hover:border-[#C59B4B]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-[#78716C]">{b.name.slice(0, 3)}</span>
                        {isLagna ? (
                          <span className="text-[9px] font-bold text-[#C59B4B] bg-[#FAF3E3] px-1 rounded border border-[#EBDAB5]">
                            ASC
                          </span>
                        ) : (
                          <span className="font-mono text-[9px] text-[#94A3B8]">H{derivedHouse}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1 mt-1">
                        {planetsInSign.map((p: any, idx: number) => (
                          <span
                            key={p.name + idx}
                            className={`text-[10px] font-serif font-bold ${
                              p.isRetrograde ? 'text-red-600' : p.name === 'Ascendant' ? 'text-[#C59B4B]' : 'text-[#0F172A]'
                            }`}
                          >
                            {p.shortCode || p.name.slice(0, 2)}<sup className="ml-px text-[8px] leading-none">{symbolsFor(p)}</sup>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}

                {/* Center 2x2 Region (Chart Info) */}
                <div
                  style={{ gridRow: '2 / span 2', gridColumn: '2 / span 2' }}
                  className="bg-[#FCFBF9] border border-[#E8E2D8] rounded-xl p-3 flex flex-col items-center justify-center text-center space-y-1"
                >
                  <span className="text-[10px] uppercase font-mono tracking-wider text-[#C59B4B] font-semibold">
                    {division.toUpperCase()} Chart
                  </span>
                  <div className="font-serif font-bold text-sm text-[#0F172A]">
                    {ascendant ? `${ascendant.sign} Lagna` : 'Vedic Chart'}
                  </div>
                  {ascendant?.degreesInSign != null && (
                    <span className="text-[10px] font-mono text-[#64748B]">
                      {ascendant.degreesInSign.toFixed(2)}°
                    </span>
                  )}
                  <span className="text-[9px] text-[#94A3B8]">
                    Click any box to inspect house
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Highlights fill the space below the chart on desktop; stack after it on mobile. */}
        <div className="min-w-0 w-full lg:col-start-1 lg:row-start-2">
        {/* Moon / Current Planet Highlight Panel */}
        <div>
          <h5 className="font-medium text-[#0F172A] mb-3">Current Planet Highlights</h5>
          <div className="space-y-4">
            {/* Moon position (most relevant to current sky) */}
            {planetDetails.find(p => p.name?.toLowerCase() === 'moon') && (
              (() => {
                const moon = planetDetails.find(p => p.name?.toLowerCase() === 'moon');
                return moon ? (
                  <div className="bg-[#FAF3E3] rounded-xl border border-[#C59B4B]/30 p-4">
                    <h6 className="text-sm font-bold text-[#C59B4B] mb-1">Moon (Chandra)</h6>
                    <div className="text-xs text-[#526071] space-y-0.5">
                      <p><span className="font-medium text-[#0F172A]">Sign:</span> {moon.sign}</p>
                      <p><span className="font-medium text-[#0F172A]">Degree:</span> {moon.degreeDisplay}</p>
                      <p><span className="font-medium text-[#0F172A]">Nakshatra:</span> {moon.nakshatra && moon.nakshatra !== 'Unknown' ? moon.nakshatra : 'Unavailable'} {moon.nakshatra !== 'Unknown' && moon.pada ? `(Pada ${moon.pada})` : ''}</p>
                      <p className="text-[11px] text-[#78716C] mt-1 italic">
                        The Moon governs emotional flow, sleep patterns, and subconscious rhythms in classical astrology.
                      </p>
                    </div>
                  </div>
                ) : null;
              })()
            )}

            {/* Sun position */}
            {planetDetails.find(p => p.name?.toLowerCase() === 'sun') && (
              (() => {
                const sun = planetDetails.find(p => p.name?.toLowerCase() === 'sun');
                return sun ? (
                  <div className="bg-[#FCFBF9] rounded-xl border border-[#E8E2D8] p-4">
                    <h6 className="text-sm font-bold text-[#C59B4B] mb-1">Sun (Surya)</h6>
                    <div className="text-xs text-[#526071] space-y-0.5">
                      <p><span className="font-medium text-[#0F172A]">Sign:</span> {sun.sign}</p>
                      <p><span className="font-medium text-[#0F172A]">Degree:</span> {sun.degreeDisplay}</p>
                      <p><span className="font-medium text-[#0F172A]">Nakshatra:</span> {sun.nakshatra && sun.nakshatra !== 'Unknown' ? sun.nakshatra : 'Unavailable'} {sun.nakshatra !== 'Unknown' && sun.pada ? `(Pada ${sun.pada})` : ''}</p>
                    </div>
                  </div>
                ) : null;
              })()
            )}
          </div>
        </div>

        </div>

        {/* House Details Sidebar */}
        <div className="min-w-0 w-full space-y-6 lg:col-start-2 lg:row-start-1 lg:row-span-2">
        {/* Planet Details */}
        <div>
          <h5 className="font-medium text-[#0F172A] mb-3">Planetary Positions</h5>
          <div className="space-y-3 text-sm text-[#526071]">
            {orderedPlanetDetails.map((planet, pIdx) => (
              <div key={pIdx} className="flex items-center gap-3">
                <span className="w-3 h-3 rounded-full bg-[#C59B4B]" />
                <span>
                  <strong>{planet.name}</strong> in {planet.sign} — {planet.degreeDisplay}
                  {planet.nakshatra && (
                    <span className="text-[#C59B4B]"> ({planet.nakshatra} {planet.pada ? `Pada ${planet.pada}` : ''})</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Selected House Information */}
        <div className="p-4 bg-[#FAF8F5] rounded-lg border border-[#E8E2D8]">
          <h4 className="font-semibold text-[#0F172A] mb-1">
            House {selectedHouseNum}: {currentHouseDetails?.sanskrit || `Bhava ${selectedHouseNum}`} ({currentHouseSign?.name || 'Zodiac Sign'})
          </h4>
          <p className="text-xs uppercase tracking-wider text-[#C59B4B] font-semibold mb-2">
            {currentHouseDetails?.theme || 'Theme & Focus'}
          </p>
          <p className="text-sm text-[#526071] leading-relaxed mb-3">
            {currentHouseDetails?.significance?.join(' · ') || 'Life significance and karmic domain.'}
          </p>
          <p className="text-xs text-[#64748B]">
            <strong>Planets in this house:</strong>{' '}
            {currentHousePlanets.length > 0
              ? currentHousePlanets.map((p: any) => `${p.name}${p.isRetrograde ? ' (℞)' : ''}`).join(', ')
              : 'None'}
          </p>
        </div>

        {/* Symbolic current-sky inclination: no question is requested or recorded. */}
        <section className="p-4 sm:p-5 rounded-xl border border-[#E8E2D8] bg-[#FCFBF9]" aria-label="Celestial yes-no inclination">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h4 className="font-serif text-lg text-[#0F172A]">Celestial Inclination</h4>
            <span className="text-xs font-semibold text-[#9A7435]">{celestialInclination === null ? 'Unavailable' : `${celestialInclination}% toward Yes`}</span>
          </div>
          <p className="text-xs text-[#64748B] mb-4">Hold a question in your mind. No typing or sharing required.</p>
          <div className="relative pt-1 pb-1" role="img" aria-label={celestialInclination === null ? 'Current sky inclination unavailable' : `Symbolic inclination: ${celestialInclination} percent toward Yes`}>
            <div className="h-3 rounded-full bg-gradient-to-r from-[#A9B7CC] via-[#E8D9B9] to-[#C59B4B]" />
            {celestialInclination !== null && (
              <div className="absolute top-0 -translate-x-1/2 w-1 h-5 rounded-full bg-[#0F172A] ring-2 ring-white shadow-sm" style={{ left: `${celestialInclination}%` }} />
            )}
          </div>
          <div className="flex justify-between mt-2 text-xs font-semibold text-[#526071]"><span>No · 0%</span><span>Yes · 100%</span></div>
          <p className="text-[11px] leading-relaxed text-[#78716C] mt-3">A symbolic reading of the current D1 sky, not an answer to an unknown question or a statistical probability.</p>
        </section>

      </div>
    </div>
  </div>
  );
};