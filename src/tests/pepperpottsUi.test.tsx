import assert from 'node:assert/strict';
import test from 'node:test';
import { pepperpottsPdfEligible } from '../components/public/PepperpottsAcknowledgementActions';

test('PDF controls require server-enabled ELIGIBLE status and never trust booking claims', () => {
  assert.equal(pepperpottsPdfEligible({ enabled: true, status: 'eligible', eligibility: 'ELIGIBLE' }), true);
  assert.equal(pepperpottsPdfEligible({ enabled: false, status: 'disabled', eligibility: 'ELIGIBLE' }), false);
  assert.equal(pepperpottsPdfEligible({ enabled: true, status: 'disabled', eligibility: 'PAYMENT_UNDER_REVIEW' }), false);
  assert.equal(pepperpottsPdfEligible(null), false);
  assert.equal(pepperpottsPdfEligible({ enabled: true, status: 'eligible', eligibility: 'ELIGIBLE', paid: true } as never), true,
    'eligibility is based on the server status fields; unrecognized customer fields do not affect the result');
});
