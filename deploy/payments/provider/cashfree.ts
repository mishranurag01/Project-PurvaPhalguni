/**
 * Cashfree Payments adapter (Orders API, hosted checkout). Every Cashfree
 * header, endpoint, amount unit and payload field lives in this file; the
 * Worker, service and store speak only the generic provider contract.
 *
 * API reference: https://www.cashfree.com/docs/api-reference/payments/latest/overview
 * - Orders:   POST /orders, GET /orders/{order_id}
 * - Payments: GET  /orders/{order_id}/payments
 * - Webhooks: base64(HMAC-SHA256(timestamp + raw_body, secret)) in
 *   `x-webhook-signature` with `x-webhook-timestamp`; the secret is the
 *   merchant secret key (the same value as `x-client-secret`).
 */
import {
  fromBase64,
  hmacSha256Base64,
  sha256Hex,
  timingSafeEqualBase64,
} from "../crypto";
import { PaymentGatewayError } from "../errors";
import type {
  CreateCheckoutInput,
  PaymentProviderAdapter,
  ProviderCheckout,
  ProviderCheckoutStatus,
  ProviderEvent,
} from "./types";

/** Current Cashfree Payments API version documented by Cashfree. */
export const CASHFREE_API_VERSION = "2025-01-01";

const ORDER_STATUS: Record<string, ProviderCheckoutStatus> = {
  ACTIVE: "pending",
  PAID: "paid",
  EXPIRED: "expired",
  TERMINATED: "cancelled",
};

const PAYMENT_FAILURE_STATUSES = new Set([
  "FAILED",
  "USER_DROPPED",
  "VOID",
  "CANCELLED",
]);

const WEBHOOK_EVENTS: Record<string, ProviderEvent["kind"]> = {
  PAYMENT_SUCCESS_WEBHOOK: "paid",
  PAYMENT_FAILED_WEBHOOK: "failed",
  PAYMENT_USER_DROPPED_WEBHOOK: "failed",
};

export interface CashfreeAdapterOptions {
  mode: "sandbox" | "production";
  /** https://sandbox.cashfree.com/pg or https://api.cashfree.com/pg */
  apiOrigin: string;
  /** Public origin of this Worker, used to build the checkout hand-off URL. */
  checkoutOrigin: string;
  clientId: string;
  clientSecret: string;
  /**
   * Cashfree webhook signing keys. The Payments API signs with the App Secret;
   * newer dashboard endpoint configurations may also use an endpoint secret.
   * Accept either configured key, but never accept an unsigned delivery.
   */
  webhookSecret: string;
  webhookSecrets?: string[];
  apiVersion?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Reject signatures whose timestamp is further than this from now. */
  maxWebhookSkewSeconds?: number;
  now?: () => number;
}

/** Cashfree quotes amounts in rupees; the gateway works in paise. */
export function rupeesToPaise(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const rupees = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(rupees) || rupees <= 0) return null;
  const paise = Math.round(rupees * 100);
  if (!Number.isSafeInteger(paise) || Math.abs(rupees * 100 - paise) > 1e-6)
    return null;
  return paise;
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

function paymentPhone(raw: string): string | null {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits.length === 10 ? digits : null;
}

function paymentEmail(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 120
    ? value
    : null;
}

export class CashfreeAdapter implements PaymentProviderAdapter {
  readonly protocol: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxSkewMs: number;
  private readonly now: () => number;

  constructor(private readonly options: CashfreeAdapterOptions) {
    this.protocol = `cashfree-orders-${options.apiVersion ?? CASHFREE_API_VERSION}`;
    this.fetchImpl = options.fetch ?? ((...args) => fetch(...args));
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.maxSkewMs = (options.maxWebhookSkewSeconds ?? 600) * 1000;
    this.now = options.now ?? (() => Date.now());
  }

  private headers(): Record<string, string> {
    return {
      "content-type": "application/json",
      accept: "application/json",
      "x-client-id": this.options.clientId,
      "x-client-secret": this.options.clientSecret,
      "x-api-version": this.options.apiVersion ?? CASHFREE_API_VERSION,
    };
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    retries = 0,
  ): Promise<unknown> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(
          `${this.options.apiOrigin}/pg${path}`,
          {
            method,
            headers: this.headers(),
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          // Provider-side failure (5xx) is a transient upstream outage;
          // anything else means the provider refused this request.
          const unavailable = response.status >= 500;
          if (unavailable && attempt < retries) {
            lastError = new Error(`Cashfree ${response.status}`);
            continue;
          }
          throw new PaymentGatewayError(
            unavailable ? 503 : 502,
            "provider_error",
            "The payment provider rejected the request.",
          );
        }
        return (await response.json()) as unknown;
      } catch (error) {
        if (error instanceof PaymentGatewayError) throw error;
        lastError = error;
        if (attempt >= retries) break;
      } finally {
        clearTimeout(timer);
      }
    }
    if (
      lastError instanceof Error &&
      (lastError.name === "AbortError" || lastError.message === "aborted")
    )
      throw new PaymentGatewayError(
        504,
        "provider_timeout",
        "The payment provider did not respond in time.",
      );
    throw new PaymentGatewayError(
      502,
      "provider_error",
      "The payment provider could not be reached.",
    );
  }

  async createCheckout(input: CreateCheckoutInput): Promise<ProviderCheckout> {
    const phone = paymentPhone(input.customer.phone ?? "");
    if (!phone)
      throw new PaymentGatewayError(
        409,
        "booking_contact_missing",
        "Add a contact number to this booking before paying online.",
      );
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)
      throw new PaymentGatewayError(
        409,
        "conflict",
        "This booking cannot be paid online.",
      );
    const expiresAt = Date.parse(input.expiresAt);
    if (!Number.isFinite(expiresAt))
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned an unusable checkout.",
      );

    const payload = {
      order_id: input.orderId,
      order_amount: paiseToRupees(input.amountPaise),
      order_currency: "INR",
      customer_details: {
        customer_id: input.customer.id,
        customer_name: input.customer.name.slice(0, 100),
        customer_email: paymentEmail(input.customer.email),
        customer_phone: phone,
      },
      order_meta: { return_url: input.returnUrl },
      order_expiry_time: new Date(expiresAt).toISOString(),
    };

    const response = (await this.request(
      "POST",
      "/orders",
      payload,
    )) as Record<string, unknown> | null;
    const sessionId =
      response && typeof response.payment_session_id === "string"
        ? response.payment_session_id
        : "";
    const echoedOrderId =
      response && typeof response.order_id === "string"
        ? response.order_id
        : "";
    const amountPaise = rupeesToPaise(response?.order_amount);
    if (
      !sessionId ||
      sessionId.length > 200 ||
      echoedOrderId !== input.orderId ||
      amountPaise !== input.amountPaise ||
      response?.order_currency !== "INR"
    )
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned an unusable checkout.",
      );

    return {
      providerReference: input.orderId,
      checkoutUrl: `${this.options.checkoutOrigin}/v1/checkout/${encodeURIComponent(
        input.orderId,
      )}#session=${encodeURIComponent(sessionId)}`,
      amountPaise,
      currency: "INR",
      status: "pending",
      paymentReference: null,
    };
  }

  async fetchCheckout(providerReference: string): Promise<ProviderCheckout> {
    const order = (await this.request(
      "GET",
      `/orders/${encodeURIComponent(providerReference)}`,
      undefined,
      2,
    )) as Record<string, unknown> | null;
    if (!order || order.order_id !== providerReference)
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned a mismatched checkout.",
      );
    const amountPaise = rupeesToPaise(order.order_amount);
    const currency = typeof order.order_currency === "string" ? order.order_currency : "";
    if (amountPaise === null || currency !== "INR")
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned a mismatched amount.",
      );
    const status = ORDER_STATUS[String(order.order_status ?? "")] ?? "pending";
    if (status !== "paid")
      return {
        providerReference,
        checkoutUrl: "",
        amountPaise,
        currency,
        status,
        paymentReference: null,
      };

    const payments = (await this.request(
      "GET",
      `/orders/${encodeURIComponent(providerReference)}/payments`,
      undefined,
      2,
    )) as unknown;
    if (!Array.isArray(payments))
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned an unusable payment.",
      );
    const captured = payments.find(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        (entry as Record<string, unknown>).payment_status === "SUCCESS" &&
        rupeesToPaise((entry as Record<string, unknown>).payment_amount) ===
          amountPaise &&
        ((entry as Record<string, unknown>).payment_currency ?? "INR") ===
          "INR",
    ) as Record<string, unknown> | undefined;
    const paymentReference =
      captured && captured.cf_payment_id !== undefined
        ? String(captured.cf_payment_id)
        : "";
    if (!paymentReference)
      throw new PaymentGatewayError(
        409,
        "payment_evidence_missing",
        "Payment is not yet confirmed by the provider.",
      );
    return {
      providerReference,
      checkoutUrl: "",
      amountPaise,
      currency,
      status: "paid",
      paymentReference,
    };
  }

  async readWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent> {
    const timestamp = headers.get("x-webhook-timestamp")?.trim() ?? "";
    const signature = headers.get("x-webhook-signature")?.trim() ?? "";
    if (!timestamp || !signature)
      throw new PaymentGatewayError(
        401,
        "invalid_signature",
        "Webhook signature is missing.",
      );
    const seconds = Number(timestamp);
    if (!/^\d{1,13}$/.test(timestamp) || !Number.isFinite(seconds))
      throw new PaymentGatewayError(
        401,
        "invalid_signature",
        "Webhook signature is invalid.",
      );
    const sentAt = seconds > 1e11 ? seconds : seconds * 1000;
    if (Math.abs(this.now() - sentAt) > this.maxSkewMs)
      throw new PaymentGatewayError(
        401,
        "invalid_signature",
        "Webhook signature is invalid.",
      );

    const signingKeys = [
      this.options.webhookSecret,
      ...(this.options.webhookSecrets ?? []),
    ].map((key) => key.trim()).filter(Boolean);
    const uniqueSigningKeys = [...new Set(signingKeys)];
    let signatureValid = false;
    for (const key of uniqueSigningKeys) {
      const expected = await hmacSha256Base64(key, `${timestamp}${rawBody}`);
      if (timingSafeEqualBase64(expected, signature)) {
        signatureValid = true;
        break;
      }
    }
    if (!signatureValid)
      throw new PaymentGatewayError(
        401,
        "invalid_signature",
        "Webhook signature is invalid.",
      );

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawBody) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("not an object");
      body = parsed as Record<string, unknown>;
    } catch {
      throw new PaymentGatewayError(
        400,
        "invalid_request",
        "Malformed webhook body.",
      );
    }

    const eventDigest = await sha256Hex(rawBody);
    const type = typeof body.type === "string" ? body.type : "";
    const data =
      body.data && typeof body.data === "object"
        ? (body.data as Record<string, unknown>)
        : null;
    const order =
      data?.order && typeof data.order === "object"
        ? (data.order as Record<string, unknown>)
        : null;
    const payment =
      data?.payment && typeof data.payment === "object"
        ? (data.payment as Record<string, unknown>)
        : null;
    if (!type)
      throw new PaymentGatewayError(
        400,
        "invalid_request",
        "Malformed webhook body.",
      );

    // Some configured Cashfree events (for example abandoned checkout) are
    // valid, signed notifications but do not carry the Payments order/payment
    // pair. Acknowledge them without attempting settlement.
    if (!order || !payment) {
      return {
        eventId: `cf_${eventDigest.slice(0, 60)}`,
        eventDigest,
        kind: "other",
        providerReference: null,
        paymentReference: null,
        amountPaise: null,
        currency: null,
        occurredAt:
          typeof body.event_time === "string" && Number.isFinite(Date.parse(body.event_time))
            ? new Date(body.event_time).toISOString()
            : new Date(this.now()).toISOString(),
      };
    }

    const providerReference =
      typeof order.order_id === "string" && order.order_id.length <= 100
        ? order.order_id
        : null;
    const paymentStatus =
      typeof payment.payment_status === "string" ? payment.payment_status : "";
    const amountPaise =
      rupeesToPaise(payment.payment_amount) ??
      rupeesToPaise(order.order_amount);
    const currency =
      (typeof order.order_currency === "string" && order.order_currency) ||
      (typeof payment.payment_currency === "string"
        ? payment.payment_currency
        : null);
    const cfPaymentId =
      payment.cf_payment_id === undefined || payment.cf_payment_id === null
        ? ""
        : String(payment.cf_payment_id);

    let kind = WEBHOOK_EVENTS[type] ?? "other";
    if (kind === "paid" && paymentStatus !== "SUCCESS") kind = "other";
    if (kind === "other" && PAYMENT_FAILURE_STATUSES.has(paymentStatus))
      kind = "failed";
    const occurredAt =
      typeof payment.payment_time === "string" &&
      Number.isFinite(Date.parse(payment.payment_time))
        ? new Date(payment.payment_time).toISOString()
        : typeof body.event_time === "string" &&
            Number.isFinite(Date.parse(body.event_time))
          ? new Date(body.event_time).toISOString()
          : new Date(this.now()).toISOString();

    return {
      eventId: `cf_${eventDigest.slice(0, 60)}`,
      eventDigest,
      kind,
      providerReference,
      paymentReference: cfPaymentId || null,
      amountPaise,
      currency,
      occurredAt,
    };
  }
}

/** Signature check helper kept for adapter tests and the benchmark. */
export async function cashfreeWebhookSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
): Promise<string> {
  return hmacSha256Base64(secret, `${timestamp}${rawBody}`);
}

export function isBase64Signature(value: string): boolean {
  try {
    return fromBase64(value.trim()).length === 32;
  } catch {
    return false;
  }
}
