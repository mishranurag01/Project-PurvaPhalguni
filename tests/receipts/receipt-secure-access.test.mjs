import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  receiptFindVerification,
  receiptIssueAuthoritative
} from '../../packages/receipts/receipt-authoritative-adapter.mjs';
import { createReceiptDevelopmentAdapter } from '../../packages/receipts/receipt-development-adapter.mjs';
import {
  ReceiptAccessDeniedError,
  ReceiptAuthenticationRequiredError,
  receiptChangeAuthorizedStatus,
  receiptLoadAuthorizedReceipt
} from '../../packages/receipts/receipt-access.mjs';
import { createReceiptRateLimiter } from '../../packages/receipts/receipt-rate-limit.mjs';

const fixture = () => ({
  reference: 'PP-SECURE-1', customer: { fullName: 'Private Customer', email: 'private@example.invalid' },
  service: { status: 'ACCEPTED', name: 'Private Service', deliveryMode: 'Online' },
  payment: { status: 'VERIFIED', amountMinor: 25000, subtotalMinor: 25000, discountMinor: 0, taxMinor: 0, currency: 'INR', transactionReference: 'GATEWAY-SECRET', paymentDate: '2026-11-18T00:00:00+05:30', confirmationDate: '2026-11-18T00:01:00+05:30', ledgerDate: '2026-11-18T00:02:00+05:30' }
});
const allowOwner = { principal: { subject: 'customer-1' }, authorize: async ({ reference, principal, action }) => reference === 'PP-SECURE-1' && principal.subject === 'customer-1' && action === 'receipt:read' };
const allowAdmin = { principal: { subject: 'administrator-1' }, authorize: async ({ reference, principal, action }) => reference === 'PP-SECURE-1' && principal.subject === 'administrator-1' && action === 'receipt:change-status' };

test('receipt access requires authentication and ownership authorization', async () => {
  const adapter = createReceiptDevelopmentAdapter({ bookings: [fixture()] });
  await receiptIssueAuthoritative(adapter, 'PP-SECURE-1');
  await assert.rejects(receiptLoadAuthorizedReceipt(adapter, 'PP-SECURE-1'), ReceiptAuthenticationRequiredError);
  await assert.rejects(receiptLoadAuthorizedReceipt(adapter, 'PP-SECURE-1', { principal: { subject: 'other' }, authorize: async () => false }), ReceiptAccessDeniedError);
  await assert.rejects(receiptLoadAuthorizedReceipt(adapter, '../enumerate', allowOwner), ReceiptAccessDeniedError);
  const receipt = await receiptLoadAuthorizedReceipt(adapter, 'PP-SECURE-1', allowOwner);
  assert.equal(receipt.record.reference, 'PP-SECURE-1');
});

test('verification rejects missing, invalid, and tampered tokens without leaking secrets', async () => {
  const adapter = createReceiptDevelopmentAdapter({ bookings: [fixture()] });
  await receiptIssueAuthoritative(adapter, 'PP-SECURE-1');
  const receipt = await receiptLoadAuthorizedReceipt(adapter, 'PP-SECURE-1', allowOwner);
  assert.equal(await receiptFindVerification(adapter, ''), null);
  assert.equal(await receiptFindVerification(adapter, 'not-a-token'), null);
  const tampered = receipt.verificationToken.slice(0, -1) + (receipt.verificationToken.endsWith('0') ? '1' : '0');
  assert.equal(await receiptFindVerification(adapter, tampered), null);
  const publicRecord = await receiptFindVerification(adapter, receipt.verificationToken);
  assert.deepEqual(Object.keys(publicRecord).sort(), ['amount', 'currency', 'issuedAt', 'reference', 'service', 'status']);
  const serialized = JSON.stringify(publicRecord);
  assert.doesNotMatch(serialized, /private@example|Private Customer|GATEWAY-SECRET/);
});

test('refund and revocation require authorization and append audit events', async () => {
  const adapter = createReceiptDevelopmentAdapter({ bookings: [fixture()] });
  await receiptIssueAuthoritative(adapter, 'PP-SECURE-1');
  await assert.rejects(receiptChangeAuthorizedStatus(adapter, 'PP-SECURE-1', 'REFUNDED', allowOwner), ReceiptAccessDeniedError);
  assert.equal((await receiptChangeAuthorizedStatus(adapter, 'PP-SECURE-1', 'REFUNDED', allowAdmin)).status, 'REFUNDED');
  assert.equal((await receiptChangeAuthorizedStatus(adapter, 'PP-SECURE-1', 'REVOKED', allowAdmin)).status, 'REVOKED');
  const receipt = await receiptLoadAuthorizedReceipt(adapter, 'PP-SECURE-1', allowOwner);
  assert.equal((await receiptFindVerification(adapter, receipt.verificationToken)).status, 'REVOKED');
  const audit = await adapter.getDevelopmentAuditEvents('PP-SECURE-1');
  assert.deepEqual(audit.map(event => event.type), ['ISSUED', 'STATUS_CHANGED', 'STATUS_CHANGED']);
});

test('file-backed adapter survives restart and serializes concurrent issuance', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'receipt-adapter-'));
  try {
    const indexFile = path.join(directory, 'index.json');
    const first = createReceiptDevelopmentAdapter({ bookings: [fixture()], indexFile });
    const second = createReceiptDevelopmentAdapter({ bookings: [fixture()], indexFile });
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => receiptIssueAuthoritative(first, 'PP-SECURE-1')),
      ...Array.from({ length: 5 }, () => receiptIssueAuthoritative(second, 'PP-SECURE-1'))
    ]);
    assert.deepEqual(new Set(results.map(result => result.receiptIdentity)), new Set(['PP-SECURE-1']));
    const restarted = createReceiptDevelopmentAdapter({ bookings: [fixture()], indexFile });
    const receipt = await receiptLoadAuthorizedReceipt(restarted, 'PP-SECURE-1', allowOwner);
    assert.equal(receipt.record.reference, 'PP-SECURE-1');
    assert.equal(Object.keys(JSON.parse(await fs.readFile(indexFile, 'utf8'))).length, 1);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('verification rate limiter resets and rejects excess attempts', () => {
  let now = 1000;
  const limiter = createReceiptRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
  assert.equal(limiter.consume('client').allowed, true);
  assert.equal(limiter.consume('client').allowed, true);
  assert.equal(limiter.consume('client').allowed, false);
  now = 2000;
  assert.equal(limiter.consume('client').allowed, true);
});
