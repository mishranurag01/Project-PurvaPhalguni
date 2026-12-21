/**
 * Payment gateway Worker: authentication, ownership, amount binding, replay,
 * ordering, limits and route hardening. Runs the real Worker handler, real
 * Firebase token verification (RS256) and the real provider adapter against a
 * fake provider API and fake JWK endpoint.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createHmac,
  generateKeyPairSync,
  sign as nodeSign,
  type KeyObject,
} from "node:crypto";
import { paymentGatewayConfig } from "../../deploy/payments/config";
import { createPaymentWorker } from "../../deploy/payments/worker";
import { MemoryPaymentStore } from "../../deploy/payments/store/memoryStore";

const PROJECT = "test-project";
const PROVIDER_ORIGIN = "https://sandbox.cashfree.com";
const GATEWAY_ORIGIN = "https://payments.test";
const WEBHOOK_SECRET = "whsec_test_value";
const CLIENT = "client-1";
const OTHER_CLIENT = "client-2";
const SERVICE_ID = "service-a";
const AMOUNT_RUPEES = 499;
const AMOUNT_PAISE = AMOUNT_RUPEES * 100;

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicJwk = publicKey.export({ format: "jwk" }) as JsonWebKey;
const jwk = { ...publicJwk, kid: "test-key", alg: "RS256", use: "sig" };

const service = {
  id: SERVICE_ID,
  code: "A",
  name: "Astrology",
  currency: "INR",
  isActive: true,
  price: AMOUNT_RUPEES,
  visionPricing: {
    original: 799,
    discounted: AMOUNT_RUPEES,
    festive: 9,
  },
};

function booking(hash: string) {
  return {
    id: "booking-1",
    clientId: CLIENT,
    clientName: "Asha Rao",
    clientEmail: "asha@example.test",
    clientPhone: "9876543210",
    serviceId: SERVICE_ID,
    amount: AMOUNT_RUPEES,
    currency: "INR",
    status: "pending_verification",
    paymentStatus: "pending",
    pricingSnapshot: {
      source: "publicCatalog/vision",
      amount: AMOUNT_RUPEES,
      currency: "INR",
    },
    requestDigest: hash,
    createdAt: "2026-01-01T00:00:00.000Z",
    version: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeToken(
  uid: string,
  options: {
    expiresIn?: number;
    issuer?: string;
    audience?: string;
    key?: KeyObject;
    kid?: string;
  } = {},
): string {
  const now = Math.floor(Date.UTC(2026, 0, 1, 0, 5) / 1000);
  const header = {
    alg: "RS256",
    typ: "JWT",
    kid: options.kid ?? "test-key",
  };
  const payload = {
    iss: options.issuer ?? `https://securetoken.google.com/${PROJECT}`,
    aud: options.audience ?? PROJECT,
    sub: uid,
    user_id: uid,
    iat: now - 60,
    auth_time: now - 600,
    exp: now + (options.expiresIn ?? 3600),
  };
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode(header)}.${encode(payload)}`;
  const signature = nodeSign(
    "RSA-SHA256",
    Buffer.from(unsigned),
    options.key ?? privateKey,
  ).toString("base64url");
  return `${unsigned}.${signature}`;
}

interface FakeProvider {
  orders: Map<
    string,
    {
      status: "ACTIVE" | "PAID" | "TERMINATED" | "EXPIRED";
      amount: number;
      currency: string;
      paymentId: string | null;
    }
  >;
  createCalls: number;
  fetchCalls: number;
  authHeaders: string[];
  apiVersions: string[];
  returnUrls: string[];
  markPaid: (reference: string) => string;
  markCancelled: (reference: string) => void;
  markExpired: (reference: string) => void;
}

function createProvider(): FakeProvider {
  const orders = new Map<string, any>();
  let counter = 0;
  const provider: FakeProvider = {
    orders,
    createCalls: 0,
    fetchCalls: 0,
    authHeaders: [],
    apiVersions: [],
    returnUrls: [],
    markPaid(reference) {
      const order = orders.get(reference)!;
      order.status = "PAID";
      order.paymentId = `cf_pay_${++counter}`;
      return order.paymentId;
    },
    markCancelled(reference) {
      orders.get(reference)!.status = "TERMINATED";
    },
    markExpired(reference) {
      orders.get(reference)!.status = "EXPIRED";
    },
  };
  return provider;
}

function environment(provider: FakeProvider, overrides: Record<string, string> = {}) {
  const calls = { jwk: 0, provider: 0 };
  const fetchImpl = (async (
    input: RequestInfo | URL,
    init: RequestInit = {},
  ) => {
    const url = new URL(String(input));
    if (url.hostname === "www.googleapis.com") {
      calls.jwk += 1;
      return new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=300",
        },
      });
    }
    if (url.origin !== PROVIDER_ORIGIN)
      throw new Error(`Unexpected fetch: ${url.origin}${url.pathname}`);
    calls.provider += 1;
    const headers = (init.headers ?? {}) as Record<string, string>;
    provider.authHeaders.push(String(headers["x-client-id"] ?? ""));
    provider.apiVersions.push(String(headers["x-api-version"] ?? ""));
    if (url.pathname === "/pg/orders" && init.method === "POST") {
      provider.createCalls += 1;
      const body = JSON.parse(String(init.body)) as Record<string, any>;
      provider.returnUrls.push(String(body.order_meta?.return_url ?? ""));
      const id = String(body.order_id);
      provider.orders.set(id, {
        status: "ACTIVE",
        amount: body.order_amount,
        currency: body.order_currency,
        paymentId: null,
      });
      return Response.json({
        cf_order_id: `cf_order_${provider.createCalls}`,
        order_id: id,
        order_amount: body.order_amount,
        order_currency: body.order_currency,
        order_status: "ACTIVE",
        payment_session_id: `session_${id}`,
        order_expiry_time: body.order_expiry_time,
      });
    }
    const orderMatch = /^\/pg\/orders\/([^/]+)$/.exec(url.pathname);
    if (orderMatch && init.method === "GET") {
      provider.fetchCalls += 1;
      const id = decodeURIComponent(orderMatch[1]);
      const order = provider.orders.get(id);
      if (!order) return new Response("{}", { status: 404 });
      return Response.json({
        cf_order_id: `cf_order_${id}`,
        order_id: id,
        order_amount: order.amount,
        order_currency: order.currency,
        order_status: order.status,
      });
    }
    const paymentsMatch = /^\/pg\/orders\/([^/]+)\/payments$/.exec(
      url.pathname,
    );
    if (paymentsMatch && init.method === "GET") {
      const id = decodeURIComponent(paymentsMatch[1]);
      const order = provider.orders.get(id);
      return Response.json(
        order?.status === "PAID" && order.paymentId
          ? [
              {
                cf_payment_id: order.paymentId,
                order_id: id,
                payment_status: "SUCCESS",
                payment_amount: order.amount,
                payment_currency: order.currency,
                is_captured: true,
              },
            ]
          : [],
      );
    }
    throw new Error(`Unhandled provider route: ${url.pathname}`);
  }) as typeof fetch;

  const config = paymentGatewayConfig({
    PAYMENT_GATEWAY_MODE: "sandbox",
    PAYMENT_GATEWAY_API_ORIGIN: PROVIDER_ORIGIN,
    PAYMENT_GATEWAY_KEY_ID: "cf_sandbox_test_key",
    PAYMENT_GATEWAY_KEY_SECRET: "cf_sandbox_test_secret",
    PAYMENT_GATEWAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    PAYMENT_GATEWAY_PUBLIC_ORIGIN: GATEWAY_ORIGIN,
    PAYMENT_GATEWAY_RETURN_URL: "https://app.example.test/bookings?payment=return",
    PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://app.example.test",
    PAYMENT_GATEWAY_USER_DAILY_LIMIT: "5",
    PAYMENT_GATEWAY_IP_DAILY_LIMIT: "20",
    PAYMENT_GATEWAY_COOLDOWN_SECONDS: "15",
    PAYMENT_GATEWAY_ORDER_TTL_MINUTES: "30",
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_CLIENT_EMAIL: `service@${PROJECT}.iam.gserviceaccount.com`,
    FIREBASE_PRIVATE_KEY: privateKey
      .export({ format: "pem", type: "pkcs8" })
      .toString(),
    ...overrides,
  });
  assert.ok(config, "test configuration must be complete");
  return { config, fetchImpl, calls };
}

let clockMs = Date.UTC(2026, 0, 1, 0, 5);
const clock = () => new Date(clockMs);

function harness(options: { limits?: Record<string, string>; bookingState?: Record<string, unknown> } = {}) {
  const provider = createProvider();
  const { config, fetchImpl, calls } = environment(provider, options.limits);
  const store = new MemoryPaymentStore(
    {
      bookings: {
        "booking-1": { ...booking("digest-1"), ...options.bookingState },
        "booking-2": {
          ...booking("digest-2"),
          id: "booking-2",
          clientId: OTHER_CLIENT,
        },
      },
      profiles: {
        [CLIENT]: { id: CLIENT, role: "client", activeStatus: "active" },
        [OTHER_CLIENT]: { id: OTHER_CLIENT, role: "client", activeStatus: "active" },
      },
      catalogServices: [service],
    },
    () => new Date(clockMs).toISOString(),
  );
  const worker = createPaymentWorker({
    config,
    store,
    fetchImpl,
    clock,
  });
  const request = (
    method: string,
    path: string,
    options: {
      token?: string | null;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ) => {
    const headers = new Headers({
      origin: "https://app.example.test",
      ...(options.headers ?? {}),
    });
    const token = options.token === undefined ? makeToken(CLIENT) : options.token;
    if (token) headers.set("authorization", `Bearer ${token}`);
    if (options.body !== undefined)
      headers.set("content-type", "application/json");
    return worker(
      new Request(`https://payments.test${path}`, {
        method,
        headers,
        body:
          options.body === undefined
            ? undefined
            : typeof options.body === "string"
              ? options.body
              : JSON.stringify(options.body),
      }),
    );
  };
  const initiate = (
    idempotencyKey = "idem-key-0000000001",
    token: string | null = makeToken(CLIENT),
  ) =>
    request("POST", "/v1/payment-sessions", {
      token,
      body: { bookingId: "booking-1" },
      headers: { "idempotency-key": idempotencyKey },
    });
  return { provider, store, worker, request, initiate, calls, config, fetchImpl };
}


test("binds injected fetch to globalThis for native Worker fetch compatibility", async () => {
  const h = harness();
  const projectId = "fetch-binding-regression-project";
  const config = {
    ...h.config,
    firebase: { ...h.config.firebase, projectId },
  };
  const boundReceiverFetch = function (
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ) {
    assert.equal(this, globalThis);
    return h.fetchImpl(input, init);
  };
  const worker = createPaymentWorker({
    config,
    store: h.store,
    provider: undefined,
    fetchImpl: boundReceiverFetch as typeof fetch,
    clock,
  });
  const response = await worker(new Request("https://payments.test/v1/payment-sessions", {
    method: "POST",
    headers: {
      origin: "https://app.example.test",
      authorization: `Bearer ${makeToken(CLIENT, {
        audience: projectId,
        issuer: `https://securetoken.google.com/${projectId}`,
      })}`,
      "content-type": "application/json",
      "idempotency-key": "fetch-binding-test-key-0001",
    },
    body: JSON.stringify({ bookingId: "booking-1" }),
  }));
  assert.equal(response.status, 201);
});

function webhookBody(
  event: string,
  orderId: string,
  amountPaise: number,
  paymentId = "cf_pay_forged",
) {
  const rupees = Number((amountPaise / 100).toFixed(2));
  const failed = event === "payment.failed";
  return JSON.stringify({
    data: {
      order: {
        order_id: orderId,
        order_amount: rupees,
        order_currency: "INR",
      },
      payment: {
        cf_payment_id: paymentId,
        payment_status: failed ? "FAILED" : "SUCCESS",
        payment_amount: rupees,
        payment_currency: "INR",
        payment_time: "2026-01-01T00:06:00.000Z",
      },
    },
    event_time: "2026-01-01T00:06:00.000Z",
    type: failed ? "PAYMENT_FAILED_WEBHOOK" : "PAYMENT_SUCCESS_WEBHOOK",
  });
}

function signed(
  raw: string,
  secret = WEBHOOK_SECRET,
  timestamp = String(Math.floor(clockMs / 1000)),
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}${raw}`)
    .digest("base64");
}

function postWebhook(
  h: ReturnType<typeof harness>,
  raw: string,
  options: { signature?: string; eventId?: string; origin?: string } = {},
) {
  const timestamp = String(Math.floor(clockMs / 1000));
  const headers = new Headers({
    "content-type": "application/json",
    "x-webhook-timestamp": timestamp,
    "x-webhook-signature":
      options.signature ?? signed(raw, WEBHOOK_SECRET, timestamp),
    ...(options.origin ? { origin: options.origin } : {}),
  });
  return h.worker(
    new Request(`${GATEWAY_ORIGIN}/v1/payment-webhooks`, {
      method: "POST",
      headers,
      body: raw,
    }),
  );
}

test("unauthenticated, foreign and tampered requests are refused", async () => {
  const h = harness();
  const anonymous = await h.initiate("idem-key-0000000001", null);
  assert.equal(anonymous.status, 401);

  const foreign = await h.initiate("idem-key-0000000002", makeToken(OTHER_CLIENT));
  assert.equal(foreign.status, 404);

  const tampered = await h.request("POST", "/v1/payment-sessions", {
    body: { bookingId: "booking-1", amountPaise: 1, status: "paid" },
    headers: { "idempotency-key": "idem-key-0000000003" },
  });
  assert.equal(tampered.status, 400);
  assert.equal(h.provider.createCalls, 0);

  const forgedToken = await h.request("POST", "/v1/payment-sessions", {
    token: makeToken(CLIENT, { audience: "another-project" }),
    body: { bookingId: "booking-1" },
    headers: { "idempotency-key": "idem-key-0000000004" },
  });
  assert.equal(forgedToken.status, 401);

  const expiredToken = await h.request("POST", "/v1/payment-sessions", {
    token: makeToken(CLIENT, { expiresIn: -120 }),
    body: { bookingId: "booking-1" },
    headers: { "idempotency-key": "idem-key-0000000005" },
  });
  assert.equal(expiredToken.status, 401);

  const badOrigin = await h.request("POST", "/v1/payment-sessions", {
    body: { bookingId: "booking-1" },
    headers: {
      "idempotency-key": "idem-key-0000000006",
      origin: "https://evil.example.test",
    },
  });
  assert.equal(badOrigin.status, 403);
});

test("initiation charges the catalog amount and duplicate requests reuse one checkout", async () => {
  const h = harness();
  const first = await h.initiate();
  assert.equal(first.status, 201);
  const firstBody = (await first.json()) as Record<string, any>;
  assert.equal(firstBody.amountPaise, AMOUNT_PAISE);
  assert.equal(firstBody.status, "pending");
  const returnedTo = new URL(h.provider.returnUrls[0]);
  assert.equal(returnedTo.origin, "https://app.example.test");
  assert.equal(returnedTo.searchParams.get("payment"), "return");
  assert.equal(returnedTo.searchParams.get("booking"), "booking-1");
  assert.equal(returnedTo.searchParams.get("paymentOrder"), firstBody.orderId);
  assert.match(
    firstBody.checkoutUrl,
    /^https:\/\/payments\.test\/v1\/checkout\/pg_[A-Za-z0-9_-]+#session=/,
  );
  assert.equal(h.provider.createCalls, 1);

  const replay = await h.initiate();
  assert.equal(replay.status, 201);
  const replayBody = (await replay.json()) as Record<string, any>;
  assert.equal(replayBody.orderId, firstBody.orderId);
  assert.equal(h.provider.createCalls, 1);
  assert.equal(h.store.orders.size, 1);

  const order = h.store.orders.get(firstBody.orderId)!;
  assert.equal(order.amountPaise, AMOUNT_PAISE);
  assert.equal(order.environment, "sandbox");

  const bookingAfter = h.store.bookings.get("booking-1")!.fields;
  assert.equal(bookingAfter.paymentStatus, "pending", "redirect never confirms payment");
});

test("concurrent duplicate initiations produce a single order and single provider checkout", async () => {
  const h = harness();
  const responses = await Promise.all([h.initiate(), h.initiate(), h.initiate()]);
  const payloads = await Promise.all(
    responses.map(
      async (response) =>
        ({
          status: response.status,
          body: (await response.json()) as Record<string, any>,
        }) as const,
    ),
  );
  const created = payloads.filter((entry) => entry.status === 201);
  const initializing = payloads.filter((entry) => entry.status === 409);
  assert.equal(created.length + initializing.length, 3);
  for (const entry of initializing)
    assert.equal(entry.body.error.code, "initializing");
  assert.ok(created.length >= 1);
  assert.equal(
    new Set(created.map((entry) => entry.body.orderId)).size,
    1,
    "every replay resolves to the same payment attempt",
  );
  assert.equal(h.provider.createCalls, 1);
  assert.equal(h.store.orders.size, 1);
  assert.equal(created[0].body.amountPaise, AMOUNT_PAISE);
});

test("payment is confirmed only from independent provider verification", async () => {
  const h = harness();
  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;

  const pending = await h.request(
    "POST",
    `/v1/payment-sessions/${created.orderId}/verify`,
    { body: {} },
  );
  assert.equal(pending.status, 200);
  assert.equal(((await pending.json()) as any).status, "pending");
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "pending");

  h.provider.markPaid(order.providerReference!);
  const verified = await h.request(
    "POST",
    `/v1/payment-sessions/${created.orderId}/verify`,
    { body: {} },
  );
  assert.equal(verified.status, 200);
  const view = (await verified.json()) as Record<string, any>;
  assert.equal(view.status, "paid");
  assert.ok(view.verifiedAt);

  const stored = h.store.orders.get(created.orderId)!;
  assert.equal(stored.status, "paid");
  assert.equal(stored.verificationSource, "verify");
  assert.equal(stored.paymentReference, h.provider.orders.get(order.providerReference!)!.paymentId);

  const bookingAfter = h.store.bookings.get("booking-1")!.fields;
  assert.equal(bookingAfter.paymentStatus, "paid");
  assert.equal((bookingAfter.paymentVerification as any).method, "payment_gateway_verified");
  assert.equal((bookingAfter.paymentVerification as any).amountPaise, AMOUNT_PAISE);
  assert.equal(bookingAfter.status, "pending_verification", "appointment status is untouched");
  assert.equal(bookingAfter.version, 2);

  const again = await h.request(
    "POST",
    `/v1/payment-sessions/${created.orderId}/verify`,
    { body: {} },
  );
  assert.equal(((await again.json()) as any).status, "paid");
  assert.equal(h.store.bookings.get("booking-1")!.fields.version, 2);
});

test("forged or unsigned webhooks change nothing", async () => {
  const h = harness();
  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;
  h.provider.markPaid(order.providerReference!);
  const raw = webhookBody("payment_link.paid", order.providerReference!, AMOUNT_PAISE);

  const unsigned = await postWebhook(h, raw, { signature: "" });
  assert.equal(unsigned.status, 401);
  const wrongSecret = await postWebhook(h, raw, { signature: signed(raw, "wrong") });
  assert.equal(wrongSecret.status, 401);
  const tampered = await postWebhook(
    h,
    raw.replace('"payment_amount":499', '"payment_amount":100'),
    { signature: signed(raw, WEBHOOK_SECRET) },
  );
  assert.equal(tampered.status, 401);
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "pending");
  assert.equal(h.store.orders.get(created.orderId)!.status, "pending");
});

test("duplicate and out-of-order webhooks leave exactly one confirmation", async () => {
  const h = harness();
  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;
  h.provider.markPaid(order.providerReference!);
  const raw = webhookBody("payment.captured", order.providerReference!, AMOUNT_PAISE);

  const first = await postWebhook(h, raw, { eventId: "evt_same" });
  assert.equal(first.status, 200);
  const bookingAfter = { ...h.store.bookings.get("booking-1")!.fields };
  assert.equal(bookingAfter.paymentStatus, "paid");

  const duplicate = await postWebhook(h, raw, { eventId: "evt_same" });
  assert.equal(duplicate.status, 200);
  const afterDuplicate = h.store.bookings.get("booking-1")!.fields;
  assert.equal(afterDuplicate.version, bookingAfter.version);
  assert.deepEqual(afterDuplicate.paymentVerification, bookingAfter.paymentVerification);
  assert.equal(h.store.events.size, 1);

  const lateFailure = await postWebhook(
    h,
    webhookBody("payment.failed", order.providerReference!, AMOUNT_PAISE),
    { eventId: "evt_late" },
  );
  assert.equal(lateFailure.status, 200);
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "paid");
  assert.equal(h.store.orders.get(created.orderId)!.status, "paid");
});

test("webhook amounts are taken from provider verification, not the payload", async () => {
  const h = harness();
  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;
  h.provider.markPaid(order.providerReference!);
  const raw = webhookBody("payment.captured", order.providerReference!, 1);

  const response = await postWebhook(h, raw, { eventId: "evt_amount" });
  assert.equal(response.status, 200);
  const verification = h.store.bookings.get("booking-1")!.fields
    .paymentVerification as Record<string, unknown>;
  assert.equal(verification.amountPaise, AMOUNT_PAISE);
});

test("payments are refused when the booking is already paid or not payable", async () => {
  const paid = harness({ bookingState: { paymentStatus: "paid" } });
  const paidResponse = await paid.initiate();
  assert.equal(paidResponse.status, 409);
  assert.equal(paid.provider.createCalls, 0);

  const wrongAmount = harness({
    bookingState: {
      pricingSnapshot: { source: "publicCatalog/vision", amount: 1, currency: "INR" },
    },
  });
  assert.equal((await wrongAmount.initiate()).status, 404);

  const inactive = harness({
    bookingState: { serviceId: "service-unknown" },
  });
  assert.equal((await inactive.initiate()).status, 404);
});

test("late webhook cannot overwrite a manually reconciled payment", async () => {
  const h = harness();
  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;
  h.provider.markPaid(order.providerReference!);
  const fields = h.store.bookings.get("booking-1")!.fields;
  fields.paymentStatus = "paid";
  fields.paymentVerification = {
    method: "manual_upi_reconciled",
    amountPaise: AMOUNT_PAISE,
  };
  const raw = webhookBody("payment.captured", order.providerReference!, AMOUNT_PAISE);
  const response = await postWebhook(h, raw, { eventId: "evt_manual" });
  assert.equal(response.status, 400);
  assert.equal(
    (h.store.bookings.get("booking-1")!.fields.paymentVerification as any).method,
    "manual_upi_reconciled",
  );
  assert.equal(h.store.orders.get(created.orderId)!.status, "pending");
});

test("per-user quota, cooldown and per-IP quota are enforced atomically", async () => {
  const cooldown = harness();
  await cooldown.initiate("idem-key-0000000010");
  const tooSoon = await cooldown.initiate("idem-key-0000000011");
  assert.equal(tooSoon.status, 429);
  assert.equal((await tooSoon.json() as any).error.code, "cooldown");
  assert.equal(cooldown.provider.createCalls, 1);

  clockMs += 20_000;
  const daily = harness({ limits: { PAYMENT_GATEWAY_USER_DAILY_LIMIT: "1" } });
  assert.equal((await daily.initiate("idem-key-0000000020")).status, 201);
  clockMs += 20_000;
  const exhausted = await daily.initiate("idem-key-0000000021");
  assert.equal(exhausted.status, 429);
  assert.equal(((await exhausted.json()) as any).error.code, "user_quota");

  clockMs += 20_000;
  const ip = harness({ limits: { PAYMENT_GATEWAY_IP_DAILY_LIMIT: "1" } });
  assert.equal((await ip.initiate("idem-key-0000000030")).status, 201);
  clockMs += 20_000;
  const otherUser = await ip.request("POST", "/v1/payment-sessions", {
    token: makeToken(OTHER_CLIENT),
    body: { bookingId: "booking-2" },
    headers: { "idempotency-key": "idem-key-0000000031" },
  });
  assert.equal(otherUser.status, 429);
  assert.equal(((await otherUser.json()) as any).error.code, "ip_quota");
});

test("routes, methods, headers and origin policies are hardened", async () => {
  const h = harness();
  const preflight = await h.request("OPTIONS", "/v1/payment-sessions");
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    "https://app.example.test",
  );

  const health = await h.request("GET", "/healthz", { token: null });
  assert.equal(health.status, 200);
  const healthBody = (await health.json()) as any;
  assert.equal(healthBody.environment, "sandbox");
  assert.equal(healthBody.protocol, "cashfree-orders-2025-01-01");
  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.equal(health.headers.get("x-frame-options"), "DENY");

  const webhookProbe = await h.request("GET", "/v1/payment-webhooks", { token: null });
  assert.equal(webhookProbe.status, 200);
  assert.deepEqual(await webhookProbe.json(), { ok: true, endpoint: "payment-webhooks" });
  const webhookHead = await h.request("HEAD", "/v1/payment-webhooks", { token: null });
  assert.equal(webhookHead.status, 200);

  const unknown = await h.request("GET", "/v1/unknown");
  assert.equal(unknown.status, 404);

  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const getVerify = await h.request(
    "GET",
    `/v1/payment-sessions/${created.orderId}/verify`,
  );
  assert.equal(getVerify.status, 405);

  const injected = await h.request(
    "POST",
    `/v1/payment-sessions/${created.orderId}/verify`,
    { body: { paymentReference: "pay_attacker" } },
  );
  assert.equal(injected.status, 400);
  assert.equal(h.store.orders.get(created.orderId)!.paymentReference, null);

  const webhookOrigin = await postWebhook(
    h,
    webhookBody("payment_link.paid", "pg_unknown0000000000", 1),
    { origin: "https://app.example.test" },
  );
  assert.equal(webhookOrigin.status, 403);

  const otherStatus = await h.request(
    "GET",
    `/v1/payment-sessions/${created.orderId}`,
    { token: makeToken(OTHER_CLIENT) },
  );
  assert.equal(otherStatus.status, 404);
});

test("provider cancellation is reported without confirming the booking", async () => {
  const h = harness();
  const created = (await (await h.initiate()).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;
  h.provider.markCancelled(order.providerReference!);
  const verified = await h.request(
    "POST",
    `/v1/payment-sessions/${created.orderId}/verify`,
    { body: {} },
  );
  assert.equal(verified.status, 200);
  assert.equal(((await verified.json()) as any).status, "cancelled");
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "pending");
});

test("a second idempotency key recovers the booking's active order instead of creating another", async () => {
  const h = harness();
  const first = (await (await h.initiate("idem-key-act-00000001")).json()) as Record<string, any>;
  // A reload or retry that lost the browser key still cannot mint a second order.
  clockMs += 20_000; // past the per-user cooldown; quota still allows attempts
  const secondResponse = await h.initiate("idem-key-act-00000002");
  assert.equal(secondResponse.status, 201);
  const second = (await secondResponse.json()) as Record<string, any>;
  assert.equal(second.orderId, first.orderId, "active order is recovered");
  assert.equal(h.provider.createCalls, 1, "no second provider checkout");
  assert.equal(second.checkoutUrl, first.checkoutUrl);

  // A different user's booking is unaffected and creates its own order.
  const otherUser = await h.request("POST", "/v1/payment-sessions", {
    token: makeToken(OTHER_CLIENT),
    body: { bookingId: "booking-2" },
    headers: { "idempotency-key": "idem-key-act-00000003" },
  });
  assert.equal(otherUser.status, 201);
  assert.notEqual(((await otherUser.json()) as any).orderId, first.orderId);
  assert.equal(h.provider.createCalls, 2);

  // Once the order is terminal the booking can start a fresh payment.
  h.provider.markPaid(h.store.orders.get(first.orderId)!.providerReference!);
  const raw = webhookBody("payment_link.paid", h.store.orders.get(first.orderId)!.providerReference!, AMOUNT_PAISE);
  const settle = await postWebhook(h, raw, { eventId: "evt_active_terminal" });
  assert.equal(settle.status, 200);
  const booking = h.store.bookings.get("booking-1")!;
  booking.fields = { ...booking.fields, paymentStatus: "pending", paymentVerification: null, version: Number(booking.fields.version) + 1 };
  clockMs += 20_000; // leave the per-user cooldown before the fresh attempt
  const fresh = await h.request("POST", "/v1/payment-sessions", {
    body: { bookingId: "booking-1" },
    headers: { "idempotency-key": "idem-key-act-00000004" },
  });
  assert.equal(fresh.status, 201);
  assert.notEqual(((await fresh.json()) as any).orderId, first.orderId);
});

test("settlement refuses a booking whose serviceId, version or status changed after checkout", async () => {
  const h = harness();
  const created = (await (await h.initiate("idem-key-stale-000001")).json()) as Record<string, any>;
  const order = h.store.orders.get(created.orderId)!;
  h.provider.markPaid(order.providerReference!);
  const raw = () => webhookBody("payment_link.paid", order.providerReference!, AMOUNT_PAISE);

  // Service changed under the order.
  const booking = h.store.bookings.get("booking-1")!;
  booking.fields = { ...booking.fields, serviceId: "service-changed" };
  let response = await postWebhook(h, raw(), { eventId: "evt_stale_service" });
  assert.equal(response.status, 400);
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "pending", "service change refuses settlement");
  booking.fields = { ...booking.fields, serviceId: SERVICE_ID };

  // Booking materially changed (version bumped, e.g. rescheduled) after checkout.
  booking.fields = { ...booking.fields, version: 99 };
  response = await postWebhook(h, raw(), { eventId: "evt_stale_version" });
  assert.equal(response.status, 400);
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "pending", "version change refuses settlement");
  booking.fields = { ...booking.fields, version: 1 };

  // Cancelled booking.
  booking.fields = { ...booking.fields, status: "cancelled" };
  response = await postWebhook(h, raw(), { eventId: "evt_stale_cancelled" });
  assert.equal(response.status, 400);
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "pending", "cancelled booking refuses settlement");
  booking.fields = { ...booking.fields, status: "pending_verification" };

  // Unchanged booking still settles.
  response = await postWebhook(h, raw(), { eventId: "evt_stale_valid" });
  assert.equal(response.status, 200);
  assert.equal(h.store.bookings.get("booking-1")!.fields.paymentStatus, "paid", "valid unchanged booking settles");
  assert.equal(h.store.orders.get(created.orderId)!.status, "paid");
});
