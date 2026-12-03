import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receiptEnvironmentValue, receiptSigningEnabled } from '../server/receiptEnvironment';
import { LEGACY_RECEIPT_ENVIRONMENT } from '../../packages/receipts/receipt-legacy-compatibility.mjs';

const legacy = LEGACY_RECEIPT_ENVIRONMENT as unknown as Record<string, string>;

test('receipt issuance stays disabled without an explicit enabled value', () => {
  assert.equal(receiptSigningEnabled({}), false);
  assert.equal(receiptSigningEnabled({ RECEIPT_SIGNING_ENABLED: 'false' }), false);
});

test('receipt configuration accepts both migration names when they agree', () => {
  assert.equal(receiptSigningEnabled({ [legacy.RECEIPT_SIGNING_ENABLED]: 'true' }), true);
  assert.equal(receiptSigningEnabled({ RECEIPT_SIGNING_ENABLED: 'true' }), true);
  assert.equal(receiptEnvironmentValue({ RECEIPT_TOKEN_KEY_ACTIVE: 'v1', [legacy.RECEIPT_TOKEN_KEY_ACTIVE]: 'v1' }, 'RECEIPT_TOKEN_KEY_ACTIVE'), 'v1');
});

test('conflicting old and new receipt values fail closed', () => {
  assert.throws(() => receiptSigningEnabled({ RECEIPT_SIGNING_ENABLED: 'false', [legacy.RECEIPT_SIGNING_ENABLED]: 'true' }), /Conflicting receipt configuration/);
  assert.throws(() => receiptEnvironmentValue({ RECEIPT_TOKEN_KEY_ACTIVE: 'v2', [legacy.RECEIPT_TOKEN_KEY_ACTIVE]: 'v1' }, 'RECEIPT_TOKEN_KEY_ACTIVE'), /Conflicting receipt configuration/);
});
