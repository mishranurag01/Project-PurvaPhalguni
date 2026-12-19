import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_SERVICE_AVAILABILITY, INITIAL_SERVICE_PRICES, serviceDiscountPercent, servicePriceDisplay, serviceRoundPercent } from '../utils/servicePricing';

test('the catalog defines all six services and keeps initial availability separate from pricing', () => {
  assert.deepEqual(Object.keys(INITIAL_SERVICE_PRICES), ['C','A','M','MA','MCa','MAC']);
  for (const code of ['M','MA','MCa','MAC'] as const) assert.equal(INITIAL_SERVICE_AVAILABILITY[code], false);
});

test('Astrology standard discount is ₹499, not ₹9 festive', () => {
  const result = servicePriceDisplay(INITIAL_SERVICE_PRICES.A);
  assert.equal(result.amount, 499);
  assert.equal(servicePriceDisplay({ ...INITIAL_SERVICE_PRICES.A, activeTier: 'festive' }).amount, 9);
});

test('custom rounding follows .8 up and .7 down', () => {
  assert.equal(serviceRoundPercent(22.8), 23);
  assert.equal(serviceRoundPercent(22.7), 22);
  assert.equal(serviceDiscountPercent(799, 499), 37);
  assert.equal(serviceDiscountPercent(799, 9), 99);
  assert.equal(serviceDiscountPercent(0, 9), null);
});
