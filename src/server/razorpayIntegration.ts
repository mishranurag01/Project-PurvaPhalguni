/** Future Razorpay adapter boundary. No checkout or network requests are enabled. */
import { createHmac, timingSafeEqual } from 'node:crypto';

export type RazorpayCheckoutProof = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

function matchingHexDigest(expected: string, actual: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(actual)) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
}

/** Signature validation does not prove that a payment was captured. */
export function verifyCheckoutSignature(proof: RazorpayCheckoutProof, expectedOrderId: string, secret: string): boolean {
  if (!secret || !expectedOrderId || !proof || proof.razorpay_order_id !== expectedOrderId ||
      !proof.razorpay_payment_id || !proof.razorpay_signature) return false;
  const expected = createHmac('sha256', secret).update(expectedOrderId + '|' + proof.razorpay_payment_id).digest('hex');
  return matchingHexDigest(expected, proof.razorpay_signature);
}

/** Verify the original raw webhook body before parsing it. */
export function verifyWebhookSignature(rawBody: Buffer | string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  return matchingHexDigest(expected, signature);
}

/** Razorpay remains disabled until server order creation, payment capture checks and persistence are wired. */
export const RAZORPAY_CHECKOUT_ENABLED = false;
