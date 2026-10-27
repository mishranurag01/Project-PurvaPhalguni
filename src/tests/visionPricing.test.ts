import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VISION_INITIAL_PRICES, visionDiscountPercent, visionPriceDisplay, visionRoundPercent } from '../utils/visionPricing';

test('VISION has all six services and keeps medical-inclusive services unavailable', () => {
  assert.deepEqual(Object.keys(VISION_INITIAL_PRICES), ['C','A','M','MA','MCa','MAC']);
  for (const code of ['M','MA','MCa','MAC'] as const) assert.equal(VISION_INITIAL_PRICES[code].serviceEnabled, false);
});

test('Astrology standard discount is ₹499, not ₹9 festive', () => {
  const result = visionPriceDisplay(VISION_INITIAL_PRICES.A);
  assert.equal(result.amount, 499);
  assert.equal(visionPriceDisplay({ ...VISION_INITIAL_PRICES.A, activeTier: 'festive' }).amount, 9);
});

test('custom rounding follows .8 up and .7 down', () => {
  assert.equal(visionRoundPercent(22.8), 23);
  assert.equal(visionRoundPercent(22.7), 22);
  assert.equal(visionDiscountPercent(799, 499), 37);
  assert.equal(visionDiscountPercent(799, 9), 99);
  assert.equal(visionDiscountPercent(0, 9), null);
});
