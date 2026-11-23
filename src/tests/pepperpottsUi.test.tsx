import assert from 'node:assert/strict';
import test from 'node:test';
import { receiptPdfEligible } from '../components/public/ReceiptAcknowledgementActions';

test('PDF controls require server-enabled ELIGIBLE status and never trust booking claims', () => {
  assert.equal(receiptPdfEligible({ enabled: true, status: 'eligible', eligibility: 'ELIGIBLE' }), true);
  assert.equal(receiptPdfEligible({ enabled: false, status: 'disabled', eligibility: 'ELIGIBLE' }), false);
  assert.equal(receiptPdfEligible({ enabled: true, status: 'disabled', eligibility: 'PAYMENT_UNDER_REVIEW' }), false);
  assert.equal(receiptPdfEligible(null), false);
  assert.equal(receiptPdfEligible({ enabled: true, status: 'eligible', eligibility: 'ELIGIBLE', paid: true } as never), true,
    'eligibility is based on the server status fields; unrecognized customer fields do not affect the result');
});
