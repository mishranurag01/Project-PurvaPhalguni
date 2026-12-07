/**
 * Cashfree adapter: authentication, order creation, independent payment
 * verification and webhook signature handling. The HTTP layer is stubbed at
 * the fetch boundary so every request Cashfree receives is asserted exactly.
 */
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import {
  CASHFREE_API_VERSION,
  CashfreeAdapter,
  paiseToRupees,
  rupeesToPaise,
} from "../../deploy/payments/provider/cashfree";
import { PaymentGatewayError } from "../../deploy/payments/errors";

const NOW = Date.parse("2026-01-01T00:06:00.000Z");
const SECRET = "cf_test_secret_key";
const PEM = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ format: "pem", type: "pkcs8" })
  .toString();

interface Call {
  url: string;
  init: RequestInit;
}

function adapter(options: {
  responses: Array<() => Response | Promise<Response>>;
  mode?: "sandbox" | "production";
  now?: number;
}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    const next = options.responses.shift();
    if (!next) throw new Error("unexpected extra provider call");
    return next();
  }) as typeof fetch;
  const instance = new CashfreeAdapter({
    mode: options.mode ?? "sandbox",
    apiOrigin: "https://sandbox.cashfree.com",
    checkoutOrigin: "https://payments.test",
    clientId: "cf_test_client",
    clientSecret: SECRET,
    webhookSecret: "endpoint_specific_test_secret",
    webhookSecrets: [SECRET],
    fetch: fetchImpl,
    now: () => options.now ?? NOW,
  });
  return { instance, calls };
}

const input = {
  orderId: "pg_0123456789abcdef0123456789abcdef",
  bookingId: "booking-1",
  amountPaise: 49900,
  currency: "INR" as const,
  expiresAt: "2026-01-01T00:30:00.000Z",
  returnUrl: "https://app.example.test/bookings?payment=return",
  customer: {
    id: "client-1",
    name: "Asha Rao",
    email: "asha@example.test",
    phone: "+91 98765 43210",
  },
};

function webhook(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    data: {
      order: {
        order_id: input.orderId,
        order_amount: 499,
        order_currency: "INR",
      },
      payment: {
        cf_payment_id: "cf_pay_9",
        payment_status: "SUCCESS",
        payment_amount: 499,
        payment_currency: "INR",
        payment_time: "2026-01-01T00:05:00.000Z",
        ...(overrides.payment as object),
      },
      ...(overrides.data as object),
    },
    event_time: "2026-01-01T00:05:01.000Z",
    type: overrides.type ?? "PAYMENT_SUCCESS_WEBHOOK",
  });
}

function signature(raw: string, timestamp: number, secret = SECRET) {
  return createHmac("sha256", secret)
    .update(`${timestamp}${raw}`)
    .digest("base64");
}

function headers(raw: string, timestamp = Math.floor(NOW / 1000), secret = SECRET) {
  return new Headers({
    "x-webhook-timestamp": String(timestamp),
    "x-webhook-signature": signature(raw, timestamp, secret),
  });
}

test("rupee and paise conversions are exact and reject unusable inputs", () => {
  assert.equal(rupeesToPaise(499), 49900);
  assert.equal(rupeesToPaise("1.15"), 115);
  assert.equal(rupeesToPaise(0.01), 1);
  assert.equal(rupeesToPaise(1.005), null);
  assert.equal(rupeesToPaise(-1), null);
  assert.equal(rupeesToPaise("abc"), null);
  assert.equal(paiseToRupees(49900), 499);
});

test("checkout creation sends Cashfree order, customer and auth fields", async () => {
  const { instance, calls } = adapter({
    responses: [
      () =>
        Response.json({
          cf_order_id: "cf_order_1",
          order_id: input.orderId,
          order_amount: 499,
          order_currency: "INR",
          order_status: "ACTIVE",
          payment_session_id: "session_abc",
        }),
    ],
  });
  const checkout = await instance.createCheckout(input);
  assert.equal(checkout.providerReference, input.orderId);
  assert.equal(checkout.status, "pending");
  assert.equal(checkout.amountPaise, 49900);
  assert.equal(
    checkout.checkoutUrl,
    "https://payments.test/v1/checkout/pg_0123456789abcdef0123456789abcdef#session=session_abc",
  );

  const call = calls[0];
  assert.equal(call.url, "https://sandbox.cashfree.com/pg/orders");
  assert.equal(call.init.method, "POST");
  const sentHeaders = call.init.headers as Record<string, string>;
  assert.equal(sentHeaders["x-client-id"], "cf_test_client");
  assert.equal(sentHeaders["x-client-secret"], SECRET);
  assert.equal(sentHeaders["x-api-version"], CASHFREE_API_VERSION);
  assert.equal(sentHeaders.authorization, undefined);
  const body = JSON.parse(String(call.init.body));
  assert.equal(body.order_id, input.orderId);
  assert.equal(body.order_amount, 499);
  assert.equal(body.order_currency, "INR");
  assert.equal(body.customer_details.customer_id, "client-1");
  assert.equal(body.customer_details.customer_phone, "9876543210");
  assert.equal(body.customer_details.customer_email, "asha@example.test");
  assert.equal(body.order_meta.return_url, input.returnUrl);
  assert.equal(body.order_expiry_time, "2026-01-01T00:30:00.000Z");
});

test("checkout creation refuses bookings without a usable contact number", async () => {
  const { instance, calls } = adapter({ responses: [] });
  await assert.rejects(
    () =>
      instance.createCheckout({
        ...input,
        customer: { ...input.customer, phone: "12" },
      }),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "booking_contact_missing" &&
      error.status === 409,
  );
  assert.equal(calls.length, 0);
});

test("checkout creation rejects a mismatched provider response", async () => {
  for (const response of [
    { order_id: "pg_other", order_amount: 499, order_currency: "INR", payment_session_id: "s" },
    { order_id: input.orderId, order_amount: 1, order_currency: "INR", payment_session_id: "s" },
    { order_id: input.orderId, order_amount: 499, order_currency: "USD", payment_session_id: "s" },
    { order_id: input.orderId, order_amount: 499, order_currency: "INR" },
  ]) {
    const { instance } = adapter({ responses: [() => Response.json(response)] });
    await assert.rejects(
      () => instance.createCheckout(input),
      (error: unknown) =>
        error instanceof PaymentGatewayError && error.code === "provider_error",
    );
  }
});

test("provider failures and timeouts surface as gateway errors", async () => {
  const outage = adapter({
    responses: [() => new Response("{}", { status: 500 })],
  });
  await assert.rejects(
    () => outage.instance.createCheckout(input),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.status === 503 &&
      error.code === "provider_error",
  );

  const refused = adapter({
    responses: [() => new Response("{}", { status: 400 })],
  });
  await assert.rejects(
    () => refused.instance.createCheckout(input),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.status === 502 &&
      error.code === "provider_error",
  );

  const slow = new CashfreeAdapter({
    mode: "sandbox",
    apiOrigin: "https://sandbox.cashfree.com",
    checkoutOrigin: "https://payments.test",
    clientId: "cf_test_client",
    clientSecret: SECRET,
    webhookSecret: SECRET,
    timeoutMs: 10,
    fetch: ((_: RequestInfo | URL, init: RequestInit = {}) =>
      new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
        );
      })) as typeof fetch,
  });
  await assert.rejects(
    () => slow.createCheckout(input),
    (error: unknown) =>
      error instanceof PaymentGatewayError && error.code === "provider_timeout",
  );
});

test("payment verification maps every Cashfree order state", async () => {
  const cases: Array<[string, string]> = [
    ["ACTIVE", "pending"],
    ["EXPIRED", "expired"],
    ["TERMINATED", "cancelled"],
  ];
  for (const [status, expected] of cases) {
    const { instance } = adapter({
      responses: [
        () =>
          Response.json({
            order_id: input.orderId,
            order_amount: 499,
            order_currency: "INR",
            order_status: status,
          }),
      ],
    });
    const checkout = await instance.fetchCheckout(input.orderId);
    assert.equal(checkout.status, expected);
    assert.equal(checkout.paymentReference, null);
  }
});

test("a paid order is only accepted with captured matching payment evidence", async () => {
  const order = {
    order_id: input.orderId,
    order_amount: 499,
    order_currency: "INR",
    order_status: "PAID",
  };
  const paid = adapter({
    responses: [
      () => Response.json(order),
      () =>
        Response.json([
          {
            cf_payment_id: "cf_pay_9",
            payment_status: "SUCCESS",
            payment_amount: 499,
            payment_currency: "INR",
          },
        ]),
    ],
  });
  const checkout = await paid.instance.fetchCheckout(input.orderId);
  assert.equal(checkout.status, "paid");
  assert.equal(checkout.paymentReference, "cf_pay_9");
  assert.equal(
    paid.calls[1].url,
    `https://sandbox.cashfree.com/pg/orders/${input.orderId}/payments`,
  );

  const unverified = adapter({
    responses: [() => Response.json(order), () => Response.json([])],
  });
  await assert.rejects(
    () => unverified.instance.fetchCheckout(input.orderId),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "payment_evidence_missing",
  );

  const wrongAmount = adapter({
    responses: [
      () => Response.json(order),
      () =>
        Response.json([
          {
            cf_payment_id: "cf_pay_9",
            payment_status: "SUCCESS",
            payment_amount: 1,
            payment_currency: "INR",
          },
        ]),
    ],
  });
  await assert.rejects(
    () => wrongAmount.instance.fetchCheckout(input.orderId),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "payment_evidence_missing",
  );
});

test("verification rejects a mismatched order id or amount", async () => {
  const wrongId = adapter({
    responses: [
      () =>
        Response.json({
          order_id: "pg_someone_elses_order",
          order_amount: 499,
          order_currency: "INR",
          order_status: "ACTIVE",
        }),
    ],
  });
  await assert.rejects(
    () => wrongId.instance.fetchCheckout(input.orderId),
    (error: unknown) =>
      error instanceof PaymentGatewayError && error.code === "provider_error",
  );

  const wrongAmount = adapter({
    responses: [
      () =>
        Response.json({
          order_id: input.orderId,
          order_amount: 1,
          order_currency: "INR",
          order_status: "ACTIVE",
        }),
    ],
  });
  const checkout = await wrongAmount.instance.fetchCheckout(input.orderId);
  assert.equal(checkout.amountPaise, 100, "the gateway binds the provider amount at settlement");
});

test("valid webhooks are accepted and mapped to gateway events", async () => {
  const { instance } = adapter({ responses: [] });
  const raw = webhook();
  const event = await instance.readWebhook(raw, headers(raw));
  assert.equal(event.kind, "paid");
  assert.equal(event.providerReference, input.orderId);
  assert.equal(event.paymentReference, "cf_pay_9");
  assert.equal(event.amountPaise, 49900);
  assert.equal(event.currency, "INR");
  assert.equal(event.occurredAt, "2026-01-01T00:05:00.000Z");
  assert.equal(event.eventDigest.length, 64);
  assert.match(event.eventId, /^cf_[0-9a-f]{60}$/);
});

test("Cashfree App Secret remains accepted when an endpoint-specific secret is configured", async () => {
  const { instance } = adapter({ responses: [] });
  const raw = webhook();
  const event = await instance.readWebhook(raw, headers(raw, Math.floor(NOW / 1000), SECRET));
  assert.equal(event.kind, "paid");
});

test("signed non-payment events without order/payment data are safely acknowledged", async () => {
  const { instance } = adapter({ responses: [] });
  const raw = JSON.stringify({
    type: "CHECKOUT_ABANDONED",
    event_time: "2026-01-01T00:05:00.000Z",
    data: { checkout: { checkout_id: "checkout_1" } },
  });
  const event = await instance.readWebhook(raw, headers(raw));
  assert.equal(event.kind, "other");
  assert.equal(event.providerReference, null);
  assert.equal(event.paymentReference, null);
});

test("failed payment webhooks never report success", async () => {
  const { instance } = adapter({ responses: [] });
  const raw = webhook({
    type: "PAYMENT_FAILED_WEBHOOK",
    payment: { payment_status: "FAILED" },
  });
  const event = await instance.readWebhook(raw, headers(raw));
  assert.equal(event.kind, "failed");

  const dropped = webhook({
    type: "PAYMENT_USER_DROPPED_WEBHOOK",
    payment: { payment_status: "USER_DROPPED" },
  });
  assert.equal(
    (await instance.readWebhook(dropped, headers(dropped))).kind,
    "failed",
  );
});

test("webhook signatures, timestamps and payloads are strictly validated", async () => {
  const { instance } = adapter({ responses: [] });
  const raw = webhook();

  await assert.rejects(
    () => instance.readWebhook(raw, new Headers()),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "invalid_signature" &&
      error.status === 401,
  );
  await assert.rejects(
    () => instance.readWebhook(raw, headers(raw, Math.floor(NOW / 1000), "wrong")),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "invalid_signature",
  );
  await assert.rejects(
    () =>
      instance.readWebhook(
        raw.replace('"payment_amount":499', '"payment_amount":100'),
        headers(raw),
      ),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "invalid_signature",
  );
  await assert.rejects(
    () => instance.readWebhook(raw, headers(raw, Math.floor(NOW / 1000) - 3600)),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "invalid_signature",
  );
  const malformed = "{not json";
  await assert.rejects(
    () => instance.readWebhook(malformed, headers(malformed)),
    (error: unknown) =>
      error instanceof PaymentGatewayError &&
      error.code === "invalid_request" &&
      error.status === 400,
  );
  const bodyless = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK" });
  await assert.rejects(
    () => instance.readWebhook(bodyless, headers(bodyless)),
    (error: unknown) =>
      error instanceof PaymentGatewayError && error.code === "invalid_request",
  );
  const partialBody = JSON.stringify({
    data: {
      order: { order_id: input.orderId },
      payment: { payment_status: "SUCCESS", payment_amount: 499 },
    },
    type: "PAYMENT_SUCCESS_WEBHOOK",
  });
  const partial = await instance.readWebhook(partialBody, headers(partialBody));
  assert.equal(partial.kind, "paid");
  assert.equal(partial.currency, null);
  assert.equal(partial.amountPaise, 49900);
});

test("duplicate webhook bodies produce one digest", async () => {
  const { instance } = adapter({ responses: [] });
  const raw = webhook();
  const first = await instance.readWebhook(raw, headers(raw));
  const again = await instance.readWebhook(
    raw,
    headers(raw, Math.floor(NOW / 1000) + 5),
  );
  assert.equal(first.eventDigest, again.eventDigest);
  assert.equal(first.eventId, again.eventId);
});

test("sandbox and production configuration never cross over", async () => {
  const { paymentGatewayConfig } = await import("../../deploy/payments/config");
  const base = {
    PAYMENT_GATEWAY_MODE: "sandbox",
    PAYMENT_GATEWAY_API_ORIGIN: "https://sandbox.cashfree.com",
    PAYMENT_GATEWAY_KEY_ID: "cf_sandbox_test_key",
    PAYMENT_GATEWAY_KEY_SECRET: SECRET,
    PAYMENT_GATEWAY_WEBHOOK_SECRET: SECRET,
    PAYMENT_GATEWAY_PUBLIC_ORIGIN: "https://payments.test",
    PAYMENT_GATEWAY_RETURN_URL: "https://app.example.test/bookings",
    PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://app.example.test",
    FIREBASE_PROJECT_ID: "demo-project",
    FIREBASE_CLIENT_EMAIL: "worker@demo.iam.gserviceaccount.com",
    FIREBASE_PRIVATE_KEY: PEM,
  };
  assert.equal(paymentGatewayConfig(base)?.environment, "sandbox");
  assert.equal(
    paymentGatewayConfig({ ...base, PAYMENT_GATEWAY_MODE: "production" }),
    null,
    "production must not use the sandbox host",
  );
  assert.equal(
    paymentGatewayConfig({
      ...base,
      PAYMENT_GATEWAY_API_ORIGIN: "https://api.cashfree.com",
    }),
    null,
    "sandbox must not use the production host",
  );
  assert.equal(
    paymentGatewayConfig({ ...base, PAYMENT_GATEWAY_KEY_SECRET: "" }),
    null,
  );
  assert.equal(
    paymentGatewayConfig({ ...base, PAYMENT_GATEWAY_WEBHOOK_SECRET: "" })
      ?.webhookSecret,
    SECRET,
    "webhooks default to the merchant secret key",
  );
  assert.equal(
    paymentGatewayConfig({ ...base, PAYMENT_GATEWAY_PUBLIC_ORIGIN: "" }),
    null,
  );
  assert.equal(
    paymentGatewayConfig({ ...base, PAYMENT_GATEWAY_API_VERSION: "latest" }),
    null,
  );
  assert.equal(
    paymentGatewayConfig({ ...base, PAYMENT_GATEWAY_API_VERSION: "2026-01-01" })
      ?.apiVersion,
    "2026-01-01",
  );
});

test("adapter protocol names the Cashfree API generation", () => {
  const { instance } = adapter({ responses: [] });
  assert.equal(instance.protocol, `cashfree-orders-${CASHFREE_API_VERSION}`);
});
