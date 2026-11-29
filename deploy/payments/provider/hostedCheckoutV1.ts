/**
 * Hosted-checkout protocol adapter (payment-link plus signed webhook).
 * Provider-specific names, header spellings and payload shapes are confined
 * to this file; everything above it speaks the generic contract.
 */
import { PaymentGatewayError } from "../errors";
import {
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualHex,
  toBase64,
  utf8,
} from "../crypto";
import type {
  CreateCheckoutInput,
  PaymentProviderAdapter,
  ProviderCheckout,
  ProviderCheckoutStatus,
  ProviderEvent,
} from "./types";

const PROTOCOL = "hosted-checkout-v1";
const SIGNATURE_HEADER = "x-razorpay-signature";
const EVENT_ID_HEADER = "x-razorpay-event-id";

interface AdapterOptions {
  apiOrigin: string;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  fetch: typeof fetch;
  timeoutMs?: number;
}

type Json = Record<string, any>;

function statusOf(raw: unknown): ProviderCheckoutStatus {
  switch (raw) {
    case "paid":
      return "paid";
    case "cancelled":
      return "cancelled";
    case "expired":
      return "expired";
    case "failed":
      return "failed";
    default:
      return "pending";
  }
}

export class HostedCheckoutAdapter implements PaymentProviderAdapter {
  readonly protocol = PROTOCOL;

  constructor(private readonly options: AdapterOptions) {}

  private async call(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<Json> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      this.options.timeoutMs ?? 8000,
    );
    try {
      const response = await this.options.fetch(
        new URL(path, this.options.apiOrigin).toString(),
        {
          method,
          signal: controller.signal,
          headers: {
            authorization: `Basic ${toBase64(
              utf8(`${this.options.keyId}:${this.options.keySecret}`),
            )}`,
            accept: "application/json",
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        },
      );
      if (!response.ok) {
        throw new PaymentGatewayError(
          response.status === 429 ? 503 : 502,
          "provider_error",
          "The payment provider rejected the request.",
          response.status === 429 ? 10 : undefined,
        );
      }
      return (await response.json()) as Json;
    } catch (error) {
      if (error instanceof PaymentGatewayError) throw error;
      throw new PaymentGatewayError(
        504,
        "provider_timeout",
        "The payment provider did not respond in time.",
        5,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async createCheckout(input: CreateCheckoutInput): Promise<ProviderCheckout> {
    const payload = await this.call("POST", "/v1/payment_links", {
      amount: input.amountPaise,
      currency: input.currency,
      description: `Booking ${input.bookingId}`,
      reference_id: input.orderId,
      notes: { orderId: input.orderId, bookingId: input.bookingId },
      callback_url: input.returnUrl,
      callback_method: "get",
      expire_by: Math.floor(Date.parse(input.expiresAt) / 1000),
    });
    const providerReference = typeof payload.id === "string" ? payload.id : "";
    const checkoutUrl = typeof payload.short_url === "string" ? payload.short_url : "";
    if (!providerReference || !checkoutUrl)
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned an unusable checkout.",
      );
    if (
      payload.amount !== input.amountPaise ||
      payload.currency !== input.currency
    )
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned a mismatched amount.",
      );
    return {
      providerReference,
      checkoutUrl,
      amountPaise: input.amountPaise,
      currency: input.currency,
      status: statusOf(payload.status),
      paymentReference: null,
    };
  }

  async fetchCheckout(providerReference: string): Promise<ProviderCheckout> {
    const link = await this.call(
      "GET",
      `/v1/payment_links/${encodeURIComponent(providerReference)}`,
    );
    if (link.id !== providerReference)
      throw new PaymentGatewayError(
        502,
        "provider_error",
        "The payment provider returned a mismatched checkout.",
      );
    const amountPaise =
      typeof link.amount === "number" ? link.amount : Number.NaN;
    const currency = typeof link.currency === "string" ? link.currency : "";
    let paymentReference: string | null = null;
    const status = statusOf(link.status);
    if (status === "paid") {
      const payments = await this.call(
        "GET",
        `/v1/payments?payment_link_id=${encodeURIComponent(providerReference)}`,
      );
      const items: Json[] = Array.isArray(payments.items) ? payments.items : [];
      const settled = items.find(
        (entry) =>
          entry &&
          (entry.status === "captured" || entry.captured === true) &&
          entry.payment_link_id === providerReference &&
          entry.amount === amountPaise &&
          entry.currency === currency,
      );
      if (!settled)
        throw new PaymentGatewayError(
          409,
          "payment_evidence_missing",
          "Payment is not yet confirmed by the provider.",
          5,
        );
      paymentReference = typeof settled.id === "string" ? settled.id : null;
      if (!paymentReference)
        throw new PaymentGatewayError(
          502,
          "provider_error",
          "The payment provider returned an unusable payment.",
        );
    }
    return {
      providerReference,
      checkoutUrl: typeof link.short_url === "string" ? link.short_url : "",
      amountPaise,
      currency,
      status,
      paymentReference,
    };
  }

  async readWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent> {
    const signature = headers.get(SIGNATURE_HEADER);
    if (!signature)
      throw new PaymentGatewayError(
        401,
        "invalid_signature",
        "Webhook signature is missing.",
      );
    const expected = await hmacSha256Hex(this.options.webhookSecret, rawBody);
    if (!timingSafeEqualHex(expected, signature))
      throw new PaymentGatewayError(
        401,
        "invalid_signature",
        "Webhook signature is invalid.",
      );

    let body: Json;
    try {
      body = JSON.parse(rawBody) as Json;
    } catch {
      throw new PaymentGatewayError(
        400,
        "invalid_request",
        "Malformed webhook body.",
      );
    }

    const eventDigest = await sha256Hex(rawBody);
    const eventId =
      headers.get(EVENT_ID_HEADER)?.slice(0, 200) || `digest_${eventDigest}`;
    const payment = body.payload?.payment?.entity as Json | undefined;
    const link = body.payload?.payment_link?.entity as Json | undefined;
    const entity = link ?? payment;
    const providerReference =
      (typeof entity?.id === "string" && link ? entity.id : null) ??
      (typeof entity?.payment_link_id === "string"
        ? entity.payment_link_id
        : null) ??
      (typeof body.payload?.order?.entity?.id === "string"
        ? body.payload.order.entity.id
        : null);

    const kind: ProviderEvent["kind"] =
      body.event === "payment_link.paid" || body.event === "payment.captured"
        ? "paid"
        : body.event === "payment.failed" || body.event === "payment_link.expired"
          ? "failed"
          : "other";

    const createdAt =
      typeof body.created_at === "number"
        ? new Date(body.created_at * 1000).toISOString()
        : new Date().toISOString();

    return {
      eventId: String(eventId),
      eventDigest,
      kind,
      providerReference,
      paymentReference:
        typeof payment?.id === "string" ? payment.id : null,
      amountPaise:
        typeof entity?.amount === "number" ? entity.amount : null,
      currency: typeof entity?.currency === "string" ? entity.currency : null,
      occurredAt: createdAt,
    };
  }
}
