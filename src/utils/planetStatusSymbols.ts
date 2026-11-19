import type { PlanetPosition } from '../types/astrology';

export type SymbolizedBody = Pick<PlanetPosition, 'name' | 'shortCode' | 'isRetrograde' | 'dignity'> & {
  isCombust?: boolean;
  combust?: boolean;
  isVargottam?: boolean;
  isVargottama?: boolean;
  vargottama?: boolean;
};

export const ASTRO_SYMBOL_LEGEND = [
  { symbol: '*', meaning: 'Retrograde' },
  { symbol: '↓', meaning: 'Debilitated' },
  { symbol: '↑', meaning: 'Exalted' },
  { symbol: '^', meaning: 'Combust' },
  { symbol: '□', meaning: 'Vargottam' },
] as const;

/** Only use confirmed states. Nodes are always symbolized retrograde by convention. */
export function getPlanetStatusSymbols(body: SymbolizedBody, vargottam = false): string {
  if (body.name === 'Ascendant') return '';
  const result: string[] = [];
  if (body.isRetrograde || body.name === 'Rahu' || body.name === 'Ketu') result.push('*');
  if (body.dignity === 'Debilitated') result.push('↓');
  if (body.dignity === 'Exalted') result.push('↑');
  if (body.isCombust === true || body.combust === true) result.push('^');
  if (vargottam || body.isVargottam === true || body.isVargottama === true || body.vargottama === true) result.push('□');
  return result.join('');
}

export function isVargottamFromCharts(body: SymbolizedBody, d1: PlanetPosition[], d9: PlanetPosition[]): boolean {
  const rasi = d1.find(p => p.name === body.name);
  const navamsa = d9.find(p => p.name === body.name);
  return Boolean(rasi && navamsa && rasi.signNumber >= 1 && rasi.signNumber <= 12 && rasi.signNumber === navamsa.signNumber);
}
