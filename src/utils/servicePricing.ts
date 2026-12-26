/** Pricing rules for the public service catalog. All amounts are INR, in whole rupees. */
export type BasePriceTier = 'original' | 'discounted' | 'festive';
export type PriceTier = BasePriceTier | `custom:${string}`;
export interface CustomPriceOffer { id: string; name: string; price: number; }
export interface ServicePriceConfig {
  activeTier?: PriceTier;
  customOffers?: CustomPriceOffer[];
  original: number;
  discounted: number;
  festive: number;
  showOriginal: boolean;
  showDiscounted: boolean;
  buttonLabel: string;
}

export const INITIAL_SERVICE_AVAILABILITY: Record<'C' | 'A' | 'M' | 'MA' | 'MCa' | 'MAC', boolean> = { C: true, A: true, M: false, MA: false, MCa: false, MAC: false };

export const INITIAL_SERVICE_PRICES: Record<'C' | 'A' | 'M' | 'MA' | 'MCa' | 'MAC', ServicePriceConfig> = {
  C: { original: 499, discounted: 399, festive: 0, showOriginal: true, showDiscounted: true, buttonLabel: 'Claim offer' },
  A: { original: 799, discounted: 499, festive: 9, showOriginal: true, showDiscounted: true, buttonLabel: 'Purchase service' },
  M: { original: 999, discounted: 799, festive: 799, showOriginal: true, showDiscounted: true, buttonLabel: 'Coming soon' },
  MA: { original: 4999, discounted: 1199, festive: 1199, showOriginal: true, showDiscounted: true, buttonLabel: 'Coming soon' },
  MCa: { original: 3999, discounted: 999, festive: 999, showOriginal: true, showDiscounted: true, buttonLabel: 'Coming soon' },
  MAC: { original: 7999, discounted: 1499, festive: 1499, showOriginal: true, showDiscounted: true, buttonLabel: 'Coming soon' }
};

/** User-defined rounding: fractional .8+ rounds up; .7 or less rounds down.
 * For values between .7 and .8, use nearest tenth before applying this rule.
 */
export function serviceRoundPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const whole = Math.floor(value);
  const tenth = Math.round((value - whole) * 10);
  return whole + (tenth >= 8 ? 1 : 0);
}

export function serviceDiscountPercent(reference: number, sale: number): number | null {
  if (!Number.isFinite(reference) || !Number.isFinite(sale) || reference <= 0 || sale < 0 || sale >= reference) return null;
  return serviceRoundPercent(((reference - sale) / reference) * 100);
}

/** Headline reference price for a service card.
 *
 * The payable amount is the active tier (`discounted` unless configured
 * otherwise). A tier can be a reference only when it is higher than the
 * payable amount and its Studio display flag is on: `original` for the
 * discounted and festive tiers, and `discounted` as well when the festive
 * tier is active. All qualifying tiers are returned in `references`, highest
 * first; `reference`, `referencePrice` and `percentOff` describe the highest
 * one, and are null when nothing qualifies. Config values, flags and stored
 * prices are never rewritten. Legacy consumers can keep reading
 * reference/referencePrice for that highest tier.
 */
export function servicePriceDisplay(config: ServicePriceConfig) {
  const current: PriceTier = config.activeTier ?? 'discounted';
  const custom = current.startsWith('custom:')
    ? (config.customOffers ?? []).find(offer => offer.id === current.slice(7))
    : undefined;
  const amount = current.startsWith('custom:') ? (custom?.price ?? Number.NaN) : config[current as BasePriceTier];
  const valid = (value: number) => Number.isSafeInteger(value) && value >= 0;
  const references: { tier: 'original' | 'discounted'; amount: number }[] = [];
  const issues: string[] = [];
  const offers = config.customOffers ?? [];
  const offerIds = offers.map(offer => offer?.id);
  if (offers.length > 20 || new Set(offerIds).size !== offers.length ||
      offers.some(offer => !offer || !/^[a-zA-Z0-9_-]{1,80}$/.test(offer.id) ||
        typeof offer.name !== 'string' || !offer.name.trim() || offer.name.length > 40 ||
        !valid(offer.price) || offer.price > 10000000))
    issues.push('Invalid custom offer configuration.');
  if (current.startsWith('custom:') && !custom) issues.push('The selected custom offer is missing.');
  if (!valid(amount)) issues.push('Invalid active price.');
  if (![config.original, config.discounted, config.festive].every(valid)) issues.push('Invalid configured price.');
  if (config.original < config.discounted || config.discounted < config.festive) issues.push('Configured tiers are not descending.');
  if (valid(amount) && current !== 'original') {
    if (config.showOriginal && valid(config.original) && config.original > amount)
      references.push({ tier: 'original', amount: config.original });
    if ((current === 'festive' || current.startsWith('custom:')) && config.showDiscounted &&
        valid(config.discounted) && config.discounted > amount &&
        !references.some(reference => reference.amount === config.discounted))
      references.push({ tier: 'discounted', amount: config.discounted });
  }
  references.sort((a, b) => b.amount - a.amount);
  const highest = references[0];
  return { current, amount, references, issues, reference: highest?.tier ?? null,
    referencePrice: highest?.amount ?? null,
    percentOff: highest ? serviceDiscountPercent(highest.amount, amount) : null };
}
export function formatServiceINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
}
