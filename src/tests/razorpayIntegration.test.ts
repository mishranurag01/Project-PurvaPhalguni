import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { RAZORPAY_CHECKOUT_ENABLED, verifyCheckoutSignature, verifyWebhookSignature } from '../server/razorpayIntegration';

describe('Razorpay disabled integration boundary', () => {
  it('remains disabled by default', () => assert.equal(RAZORPAY_CHECKOUT_ENABLED, false));
  it('accepts a valid checkout signature without claiming capture', () => {
    const secret = 'test-only-secret';
    const signature = createHmac('sha256', secret).update('order_123|pay_123').digest('hex');
    assert.equal(verifyCheckoutSignature({ razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_123', razorpay_signature: signature }, 'order_123', secret), true);
    assert.equal(verifyCheckoutSignature({ razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_123', razorpay_signature: signature }, 'order_other', secret), false);
    assert.equal(verifyCheckoutSignature({ razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_123', razorpay_signature: 'invalid' }, 'order_123', secret), false);
  });
  it('verifies only an authentic webhook raw-body signature', () => {
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    const secret = 'test-only-webhook-secret';
    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');
    assert.equal(verifyWebhookSignature(rawBody, signature, secret), true);
    assert.equal(verifyWebhookSignature(Buffer.from('{}'), signature, secret), false);
    assert.equal(verifyWebhookSignature(rawBody, 'invalid', secret), false);
  });
});
