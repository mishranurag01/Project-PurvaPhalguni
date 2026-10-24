/** VISION pricing rules. All amounts are INR, in whole rupees. */
export type PriceTier = 'original' | 'discounted' | 'festive';
export interface VisionPriceConfig {
  activeTier?: PriceTier;
  original: number;
  discounted: number;
  festive: number;
  showOriginal: boolean;
  showDiscounted: boolean;
  serviceEnabled: boolean;
  buttonLabel: string;
}

export const VISION_INITIAL_PRICES: Record<'C' | 'A' | 'M' | 'MA' | 'MCa' | 'MAC', VisionPriceConfig> = {
  C: { original: 499, discounted: 399, festive: 0, showOriginal: true, showDiscounted: true, serviceEnabled: true, buttonLabel: 'Claim offer' },
  A: { original: 799, discounted: 499, festive: 9, showOriginal: true, showDiscounted: true, serviceEnabled: true, buttonLabel: 'Purchase service' },
  M: { original: 999, discounted: 799, festive: 799, showOriginal: true, showDiscounted: true, serviceEnabled: false, buttonLabel: 'Coming soon' },
  MA: { original: 4999, discounted: 1199, festive: 1199, showOriginal: true, showDiscounted: true, serviceEnabled: false, buttonLabel: 'Coming soon' },
  MCa: { original: 3999, discounted: 999, festive: 999, showOriginal: true, showDiscounted: true, serviceEnabled: false, buttonLabel: 'Coming soon' },
  MAC: { original: 7999, discounted: 1499, festive: 1499, showOriginal: true, showDiscounted: true, serviceEnabled: false, buttonLabel: 'Coming soon' }
};

/** User-defined rounding: fractional .8+ rounds up; .7 or less rounds down.
 * For values between .7 and .8, use nearest tenth before applying this rule.
 */
export function visionRoundPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const whole = Math.floor(value);
  const tenth = Math.round((value - whole) * 10);
  return whole + (tenth >= 8 ? 1 : 0);
}

export function visionDiscountPercent(reference: number, sale: number): number | null {
  if (!Number.isFinite(reference) || !Number.isFinite(sale) || reference <= 0 || sale < 0 || sale >= reference) return null;
  return visionRoundPercent(((reference - sale) / reference) * 100);
}

/** A toggle ON marks that tier as a crossed-out reference, not the checkout price.
 * The final active tier is festive; otherwise discounted; otherwise original.
 */
export function visionPriceDisplay(config: VisionPriceConfig) {
  const current: PriceTier = config.activeTier ?? 'discounted';
  const sellingPrice = config[current];
  const reference: PriceTier | null = config.showDiscounted && config.discounted > sellingPrice && current !== 'discounted'
    ? 'discounted'
    : config.showOriginal && config.original > sellingPrice && current !== 'original' ? 'original' : null;
  const referencePrice = reference ? config[reference] : null;
  return { current, amount: sellingPrice, reference, referencePrice,
    percentOff: referencePrice === null ? null : visionDiscountPercent(referencePrice, sellingPrice) };
}

export function formatVisionINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
}
