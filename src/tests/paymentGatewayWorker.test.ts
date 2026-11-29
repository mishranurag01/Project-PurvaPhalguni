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
const PROVIDER_ORIGIN = "https://payments-sandbox.example.test";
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
  durationMinutes: 40,
  price: AMOUNT_RUPEES,
  visionPricing: {
    original: 799,
    discounted: AMOUNT_RUPEES,
    festive: 9,
    serviceEnabled: true,
  },
};

function booking(hash: string) {
  return {
    id: "booking-1",
    clientId: CLIENT,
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
  links: Map<
    string,
    {
      status: "created" | "paid" | "cancelled" | "expired" | "failed";
      amount: number;
      currency: string;
      checkoutUrl: string;
      paymentId: string | null;
    }
  >;
  createCalls: number;
  fetchCalls: number;
  authHeaders: string[];
  markPaid: (reference: string) => string;
  markCancelled: (reference: string) => void;
}

function createProvider(): FakeProvider {
  const links = new Map<string, any>();
  let counter = 0;
  const provider: FakeProvider = {
    links,
    createCalls: 0,
    fetchCalls: 0,
    authHeaders: [],
    markPaid(reference) {
      const link = links.get(reference)!;
      link.status = "paid";
      link.paymentId = `pay_test_${++counter}`;
      return link.paymentId;
    },
    markCancelled(reference) {
      links.get(reference)!.status = "cancelled";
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
    provider.authHeaders.push(
      String((init.headers as Record<string, string>)?.authorization ?? ""),
    );
    if (url.pathname === "/v1/payment_links" && init.method === "POST") {
      provider.createCalls += 1;
      const body = JSON.parse(String(init.body)) as Record<string, any>;
      const id = `plink_test_${provider.createCalls}`;
      provider.links.set(id, {
        status: "created",
        amount: body.amount,
        currency: body.currency,
        checkoutUrl: `https://checkout.example.test/${id}`,
        paymentId: null,
      });
      return Response.json({
        id,
        amount: body.amount,
        currency: body.currency,
        status: "created",
        short_url: `https://checkout.example.test/${id}`,
      });
    }
    const linkMatch = /^\/v1\/payment_links\/([^/]+)$/.exec(url.pathname);
    if (linkMatch) {
      provider.fetchCalls += 1;
      const link = provider.links.get(decodeURIComponent(linkMatch[1]));
      if (!link) return new Response("{}", { status: 404 });
      return Response.json({
        id: decodeURIComponent(linkMatch[1]),
        amount: link.amount,
        currency: link.currency,
        status: link.status,
        short_url: link.checkoutUrl,
      });
    }
    if (url.pathname === "/v1/payments") {
      const reference = url.searchParams.get("payment_link_id") ?? "";
      const link = provider.links.get(reference);
      return Response.json({
        items:
          link?.status === "paid" && link.paymentId
            ? [
                {
                  id: link.paymentId,
                  status: "captured",
                  captured: true,
                  amount: link.amount,
                  currency: link.currency,
                  payment_link_id: reference,
                },
              ]
            : [],
      });
    }
    throw new Error(`Unhandled provider route: ${url.pathname}`);
  }) as typeof fetch;

  const config = paymentGatewayConfig({
    PAYMENT_GATEWAY_MODE: "sandbox",
    PAYMENT_GATEWAY_API_ORIGIN: PROVIDER_ORIGIN,
    PAYMENT_GATEWAY_KEY_ID: "rzp_test_key",
    PAYMENT_GATEWAY_KEY_SECRET: "test_secret",
    PAYMENT_GATEWAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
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
  return { provider, store, worker, request, initiate, calls, config };
}

function webhookBody(
  event: string,
  linkId: string,
  amount: number,
  paymentId = "pay_forged",
) {
  return JSON.stringify({
    event,
    created_at: Math.floor(Date.UTC(2026, 0, 1, 0, 6) / 1000),
    payload:
      event === "payment_link.paid"
        ? {
            payment_link: {
              entity: {
                id: linkId,
                amount,
                currency: "INR",
                status: "paid",
              },
            },
          }
        : {
            payment: {
              entity: {
                id: paymentId,
                payment_link_id: linkId,
                amount,
                currency: "INR",
                status: event === "payment.failed" ? "failed" : "captured",
                captured: event !== "payment.failed",
              },
            },
          },
  });
}

function signed(raw: string, secret = WEBHOOK_SECRET): string {
  return createHmac("sha256", secret).update(raw).digest("hex");
}

function postWebhook(
  h: ReturnType<typeof harness>,
  raw: string,
  options: { signature?: string; eventId?: string; origin?: string } = {},
) {
  const headers = new Headers({
    "content-type": "application/json",
    "x-razorpay-signature": options.signature ?? signed(raw),
    "x-razorpay-event-id": options.eventId ?? "evt_test_1",
    ...(options.origin ? { origin: options.origin } : {}),
  });
  return h.worker(
    new Request("https://payments.test/v1/payment-webhooks", {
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
  assert.match(firstBody.checkoutUrl, /^https:\/\/checkout\.example\.test\//);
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
  assert.equal(stored.paymentReference, h.provider.links.get(order.providerReference!)!.paymentId);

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
    raw.replace(String(AMOUNT_PAISE), "100"),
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
  assert.equal(healthBody.protocol, "hosted-checkout-v1");
  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.equal(health.headers.get("x-frame-options"), "DENY");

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
    webhookBody("payment_link.paid", "plink_x", 1),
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
