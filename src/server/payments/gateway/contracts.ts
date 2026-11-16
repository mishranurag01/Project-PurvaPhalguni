/** Part B: server-only provider contracts. No checkout implementation or credentials. */
export type GatewayStatus =
  | "unconfigured"
  | "created"
  | "pending"
  | "captured"
  | "failed"
  | "cancelled"
  | "expired"
  | "refunded";
export interface PaymentIdentity {
  bookingId: string;
  attemptId: string;
  ownerUid: string;
  amountPaise: number;
  currency: "INR";
  idempotencyKey: string;
}
export interface ProviderPaymentReference {
  provider: string;
  sessionId: string;
  paymentId?: string;
}
export interface CheckoutSession {
  identity: PaymentIdentity;
  reference: ProviderPaymentReference;
  expiresAt: string;
  checkoutUrl: string;
}
export interface VerifiedGatewayPayment {
  identity: PaymentIdentity;
  reference: ProviderPaymentReference;
  status: "captured";
  verifiedAt: string;
  evidenceId: string;
}
export interface GatewayEvent {
  eventId: string;
  reference: ProviderPaymentReference;
  status: GatewayStatus;
  rawBodySha256: string;
}
export interface RefundRequest {
  payment: VerifiedGatewayPayment;
  refundId: string;
  amountPaise: number;
  reason: string;
  idempotencyKey: string;
}
export interface RefundStatus {
  refundId: string;
  providerReference?: string;
  status: "pending" | "succeeded" | "failed";
}
export interface GatewayAdapter {
  readonly configured: boolean;
  createCheckoutSession(identity: PaymentIdentity): Promise<CheckoutSession>;
  initiatePayment(session: CheckoutSession): Promise<ProviderPaymentReference>;
  lookupStatus(reference: ProviderPaymentReference): Promise<GatewayStatus>;
  verifyPayment(
    identity: PaymentIdentity,
    reference: ProviderPaymentReference,
  ): Promise<VerifiedGatewayPayment>;
  verifyWebhookSignature(
    rawBody: Uint8Array,
    headers: Readonly<Record<string, string>>,
  ): Promise<boolean>;
  parseVerifiedWebhook(rawBody: Uint8Array): Promise<GatewayEvent>;
  requestRefund(request: RefundRequest): Promise<RefundStatus>;
  lookupRefund(refundId: string): Promise<RefundStatus>;
  handleFailure(
    reference: ProviderPaymentReference,
    reason: string,
  ): Promise<void>;
  cancelPayment(reference: ProviderPaymentReference): Promise<void>;
}
/** Future processors must atomically deduplicate event + payload and mutate the bound attempt.
 * The callback's transaction must verify booking/attempt/provider IDs, INR amount, capture evidence
 * and transition before committing. Unauthenticated/raw events must never reach this boundary. */
export interface GatewayWebhookStore {
  processOnce(
    event: GatewayEvent,
    payment: VerifiedGatewayPayment,
  ): Promise<"applied" | "replayed">;
}
