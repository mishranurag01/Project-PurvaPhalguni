import type { GatewayAdapter } from "./contracts";
const unavailable = async (): Promise<never> => {
  throw new Error("Payment gateway is not configured or enabled.");
};
export const disabledGateway: GatewayAdapter = {
  configured: false,
  createCheckoutSession: unavailable,
  initiatePayment: unavailable,
  lookupStatus: async () => "unconfigured",
  verifyPayment: unavailable,
  verifyWebhookSignature: async () => false,
  parseVerifiedWebhook: unavailable,
  requestRefund: unavailable,
  lookupRefund: unavailable,
  handleFailure: unavailable,
  cancelPayment: unavailable,
};
/** An environment flag alone cannot activate an unreviewed gateway implementation. */
export function configuredGateway(): GatewayAdapter {
  return disabledGateway;
}
