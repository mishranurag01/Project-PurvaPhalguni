/** Persistence contract for the payment gateway Worker. */
export type OrderStatus =
  | "creating"
  | "pending"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired";

export interface BookingContext {
  bookingId: string;
  uid: string;
  version: number;
  bookingStatus: string;
  paymentStatus: string;
  amountPaise: number;
  currency: "INR";
  serviceId: string;
  createdAt: string;
  /** Checkout contact details, resolved from the booking then the profile. */
  customer: {
    id: string;
    name: string;
    email: string | null;
    phone: string;
  };
}

export interface PaymentOrder {
  id: string;
  bookingId: string;
  uid: string;
  serviceId: string;
  providerReference: string | null;
  checkoutUrl: string | null;
  amountPaise: number;
  currency: "INR";
  status: OrderStatus;
  environment: "sandbox" | "production";
  idempotencyKey: string;
  bookingVersion: number;
  attempts: number;
  failureReason: string | null;
  paymentReference: string | null;
  verifiedAt: string | null;
  verificationSource: "webhook" | "verify" | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface ReserveOrderInput {
  orderId: string;
  booking: BookingContext;
  idempotencyKey: string;
  environment: "sandbox" | "production";
  amountPaise: number;
  currency: "INR";
  createdAt: string;
  expiresAt: string;
  quotas: {
    cooldownSeconds: number;
    perUserDaily: number;
    perIpDaily: number;
  };
  quotaDate: string;
  clientKey: string;
}

export interface Reservation {
  order: PaymentOrder;
  replay: boolean;
}

export interface SettleInput {
  orderId: string;
  providerReference: string;
  paymentReference: string;
  amountPaise: number;
  currency: string;
  source: "webhook" | "verify";
  eventId: string;
  eventDigest: string;
  occurredAt: string;
  verifiedAt: string;
}

export type SettleOutcome =
  | { outcome: "settled"; order: PaymentOrder }
  | { outcome: "already_settled"; order: PaymentOrder }
  | { outcome: "rejected"; reason: string };

export interface PaymentStore {
  loadBookingContext(
    uid: string,
    bookingId: string,
  ): Promise<BookingContext | null>;
  loadOrder(orderId: string): Promise<PaymentOrder | null>;
  loadOrderByProviderReference(
    providerReference: string,
  ): Promise<PaymentOrder | null>;
  reserveOrder(input: ReserveOrderInput): Promise<Reservation>;
  attachCheckout(
    orderId: string,
    providerReference: string,
    checkoutUrl: string,
    now: string,
  ): Promise<PaymentOrder>;
  failOrder(orderId: string, reason: string, now: string): Promise<void>;
  settlePayment(input: SettleInput): Promise<SettleOutcome>;
}

export class StoreConflict extends Error {
  constructor(
    readonly code: "cooldown" | "user_quota" | "ip_quota" | "expired" | "unavailable",
    readonly retryAfter: number,
    message: string,
  ) {
    super(message);
    this.name = "StoreConflict";
  }
}
