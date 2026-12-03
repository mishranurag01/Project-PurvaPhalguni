/**
 * Provider-independent gateway contract. The Worker, routes and store depend
 * only on these shapes; any provider protocol lives behind this interface.
 */
export type ProviderCheckoutStatus =
  | "pending"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired";

export interface ProviderCheckout {
  providerReference: string;
  checkoutUrl: string;
  amountPaise: number;
  currency: string;
  status: ProviderCheckoutStatus;
  paymentReference: string | null;
}

export interface ProviderEvent {
  eventId: string;
  eventDigest: string;
  kind: "paid" | "failed" | "other";
  providerReference: string | null;
  paymentReference: string | null;
  amountPaise: number | null;
  currency: string | null;
  occurredAt: string;
}

/** Contact details a provider needs to render its hosted checkout. */
export interface ProviderCustomer {
  id: string;
  name: string;
  email: string | null;
  phone: string;
}

export interface CreateCheckoutInput {
  orderId: string;
  bookingId: string;
  amountPaise: number;
  currency: "INR";
  expiresAt: string;
  returnUrl: string;
  customer: ProviderCustomer;
}

export interface PaymentProviderAdapter {
  readonly protocol: string;
  createCheckout(input: CreateCheckoutInput): Promise<ProviderCheckout>;
  fetchCheckout(providerReference: string): Promise<ProviderCheckout>;
  /** Verifies the raw-body signature before parsing anything. */
  readWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent>;
}
