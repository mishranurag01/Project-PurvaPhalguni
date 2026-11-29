/**
 * Firestore integration tests for the payment gateway. These run against the
 * real Firebase Firestore emulator (not MemoryPaymentStore), so reservation,
 * quota, settlement and replay behaviour are proven by real transactions,
 * update-time preconditions and transaction retries.
 *
 * Run with:
 *   npm run test:payment-gateway:emulator
 * Without FIRESTORE_EMULATOR_HOST the suite reports every case as skipped.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { FirestoreRest } from "../../deploy/payments/firestore";
import { FirestorePaymentStore } from "../../deploy/payments/store/firestoreStore";
import { createPaymentWorker } from "../../deploy/payments/worker";
import { paymentGatewayConfig } from "../../deploy/payments/config";
import type { PaymentProviderAdapter } from "../../deploy/payments/provider/types";
import { generateKeyPairSync } from "node:crypto";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? "";
const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-purvaphalguni";
const ROOT = `http://${EMULATOR}/v1`;
const SKIP = EMULATOR
  ? false
  : "FIRESTORE_EMULATOR_HOST is not set: start the Firestore emulator with npm run test:payment-gateway:emulator";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ format: "pem", type: "pkcs8" }).toString();

const CLIENT = "client-a";
const OTHER_CLIENT = "client-b";
const SERVICE_ID = "service-a";
const AMOUNT_RUPEES = 499;
const AMOUNT_PAISE = AMOUNT_RUPEES * 100;
const CATALOG = {
  services: {
    [SERVICE_ID]: {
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
    },
  },
};

function encoded(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "number")
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (Array.isArray(value))
    return { arrayValue: { values: value.map(encoded) } };
  return {
    mapValue: {
      fields: Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([, entry]) => entry !== undefined)
          .map(([key, entry]) => [key, encoded(entry)]),
      ),
    },
  };
}

async function put(path: string, fields: Record<string, unknown>) {
  const mask = Object.keys(fields)
    .map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`)
    .join("&");
  const response = await fetch(
    `${ROOT}/projects/${PROJECT}/databases/(default)/documents/${path
      .split("/")
      .map(encodeURIComponent)
      .join("/")}?${mask}`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer owner",
      },
      body: JSON.stringify({
        fields: Object.fromEntries(
          Object.entries(fields).map(([key, value]) => [key, encoded(value)]),
        ),
      }),
    },
  );
  assert.ok(response.ok, `seed ${path} failed (${response.status})`);
}

async function read(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(
    `${ROOT}/projects/${PROJECT}/databases/(default)/documents/${path
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`,
    { headers: { authorization: "Bearer owner" } },
  );
  if (response.status === 404) return null;
  assert.ok(response.ok, `read ${path} failed (${response.status})`);
  return (await response.json()) as Record<string, unknown>;
}

function decodeFields(fields: Record<string, any>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields ?? {})) {
    if ("integerValue" in value) out[key] = Number(value.integerValue);
    else if ("doubleValue" in value) out[key] = Number(value.doubleValue);
    else if ("stringValue" in value) out[key] = value.stringValue;
    else if ("booleanValue" in value) out[key] = value.booleanValue;
    else if ("timestampValue" in value) out[key] = value.timestampValue;
    else if ("nullValue" in value) out[key] = null;
    else if ("mapValue" in value)
      out[key] = decodeFields(value.mapValue.fields ?? {});
    else if ("arrayValue" in value)
      out[key] = (value.arrayValue.values ?? []).map((entry: any) =>
        decodeFields({ entry }).entry,
      );
  }
  return out;
}

function unique(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

async function seedBooking(
  bookingId: string,
  overrides: Record<string, unknown> = {},
) {
  await put(`users/${CLIENT}`, {
    id: CLIENT,
    role: "client",
    activeStatus: "active",
    name: "Asha Rao",
    email: "asha@example.test",
    phone: "9876543210",
  });
  await put("publicCatalog/vision", CATALOG);
  await put(`bookings/${bookingId}`, {
    id: bookingId,
    clientId: CLIENT,
    clientName: "Asha Rao",
    clientEmail: "asha@example.test",
    clientPhone: "9876543210",
    serviceId: SERVICE_ID,
    amount: AMOUNT_RUPEES,
    currency: "INR",
    status: "pending_verification",
    paymentStatus: "pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    version: 1,
    ...overrides,
  });
}

function store(): FirestorePaymentStore {
  const db = new FirestoreRest({
    projectId: PROJECT,
    clientEmail: "worker@demo.iam.gserviceaccount.com",
    privateKey: PEM,
    root: ROOT,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com") || url.endsWith("/token"))
        return Response.json({ access_token: "owner", expires_in: 3600 });
      return fetch(input, init);
    }) as typeof fetch,
  });
  return new FirestorePaymentStore(db);
}

function bookingContext(bookingId: string, uid = CLIENT, version = 1) {
  return {
    bookingId,
    uid,
    version,
    bookingStatus: "pending_verification",
    paymentStatus: "pending",
    amountPaise: AMOUNT_PAISE,
    currency: "INR" as const,
    serviceId: SERVICE_ID,
    createdAt: "2026-01-01T00:00:00.000Z",
    customer: {
      id: uid,
      name: "Asha Rao",
      email: "asha@example.test",
      phone: "9876543210",
    },
  };
}

function reserveInput(
  bookingId: string,
  orderId: string,
  options: {
    idempotencyKey?: string;
    uid?: string;
    clientKey?: string;
  } = {},
) {
  return {
    orderId,
    booking: bookingContext(bookingId, options.uid ?? CLIENT),
    amountPaise: AMOUNT_PAISE,
    currency: "INR" as const,
    environment: "sandbox" as const,
    idempotencyKey: options.idempotencyKey ?? `idem-${orderId}`,
    clientKey: options.clientKey ?? "ip-hash",
    quotaDate: "2026-01-01",
    quotas: { perUserDaily: 10, perIpDaily: 50, cooldownSeconds: 0 },
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:30:00.000Z",
  };
}

function settleInput(
  orderId: string,
  providerReference: string,
  options: Record<string, unknown> = {},
) {
  return {
    orderId,
    providerReference,
    paymentReference: "cf_pay_1",
    amountPaise: AMOUNT_PAISE,
    currency: "INR" as const,
    eventId: `cf_event_${orderId}`,
    eventDigest: `digest_${orderId}`,
    source: "verify" as const,
    verifiedAt: "2026-01-01T00:05:00.000Z",
    occurredAt: "2026-01-01T00:04:00.000Z",
    ...options,
  };
}

test("concurrent reservations for one booking create exactly one order", { skip: SKIP }, async () => {
  const db = store();
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const orderIds = Array.from({ length: 5 }, () => unique("pg_order_"));

  const results = await Promise.all(
    orderIds.map((orderId, index) =>
      db
        .reserveOrder(reserveInput(bookingId, orderId, { clientKey: `ip-${index % 2}` }))
        .then((reservation) => ({ orderId, reservation }))
        .catch((error) => ({ orderId, error: String(error) })),
    ),
  );

  const created = results.filter(
    (entry) => "reservation" in entry && !entry.reservation!.replay,
  );
  assert.equal(created.length, 1, JSON.stringify(results));
  const activeIds = new Set(
    results
      .filter((entry) => "reservation" in entry)
      .map((entry) => entry.reservation!.order.id),
  );
  assert.equal(activeIds.size, 1);

  const reservation = await read(
    `paymentGatewayBookingReservations/${bookingId}`,
  );
  const reservedOrderId = (decodeFields(reservation!.fields as any) as any)
    .orderId;
  assert.equal(reservedOrderId, [...activeIds][0]);

  const quota = await read(`paymentQuota/user_${CLIENT}_2026-01-01`);
  assert.equal((decodeFields(quota!.fields as any) as any).count, 1);
});

test("an inactive reservation can be replaced by a new order", { skip: SKIP }, async () => {
  const db = store();
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const first = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_")),
  );
  await db.failOrder(first.order.id, "provider_declined", "2026-01-01T00:01:00.000Z");
  const second = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_")),
  );
  assert.equal(second.replay, false);
  assert.notEqual(second.order.id, first.order.id);
  assert.equal(second.order.status, "creating");
});

test("a reservation is never reused across users", { skip: SKIP }, async () => {
  const db = store();
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const owner = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_"), { uid: CLIENT }),
  );
  const intruder = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_"), {
      uid: OTHER_CLIENT,
      clientKey: "ip-other",
    }),
  );
  assert.equal(intruder.replay, false);
  assert.notEqual(intruder.order.id, owner.order.id);
  assert.equal(intruder.order.uid, OTHER_CLIENT);
});

test("settlement settles once under concurrent duplicate events", { skip: SKIP }, async () => {
  const db = store();
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const reservation = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_")),
  );
  const providerReference = reservation.order.id;
  await db.attachCheckout(
    reservation.order.id,
    providerReference,
    "https://payments.test/v1/checkout/x#session=y",
    "2026-01-01T00:01:00.000Z",
  );

  const outcomes = await Promise.all([
    db.settlePayment(settleInput(reservation.order.id, providerReference)),
    db.settlePayment(settleInput(reservation.order.id, providerReference)),
  ]);
  const settled = outcomes.filter(
    (outcome) => outcome.outcome === "settled" || outcome.outcome === "already_settled",
  );
  assert.equal(settled.length, 2, JSON.stringify(outcomes));
  assert.equal(
    outcomes.filter((outcome) => outcome.outcome === "settled").length,
    1,
    JSON.stringify(outcomes),
  );

  const booking = await read(`bookings/${bookingId}`);
  const fields = decodeFields(booking!.fields as any) as any;
  assert.equal(fields.paymentStatus, "paid");
  assert.equal(fields.version, 2);
  assert.equal(fields.paymentVerification.gatewayOrderId, reservation.order.id);

  const order = await db.loadOrder(reservation.order.id);
  assert.equal(order!.status, "paid");
  assert.equal(order!.verificationSource, "verify");

  const evidence = await read(`paymentGatewayPayments/${providerReference}`);
  assert.equal((decodeFields(evidence!.fields as any) as any).status, "paid");

  const replay = await db.settlePayment(
    settleInput(reservation.order.id, providerReference),
  );
  assert.equal(replay.outcome, "already_settled");
});

test("settlement rejects a changed booking version or service", { skip: SKIP }, async () => {
  const db = store();
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const reservation = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_")),
  );
  await db.attachCheckout(
    reservation.order.id,
    reservation.order.id,
    "https://payments.test/v1/checkout/x#session=y",
    "2026-01-01T00:01:00.000Z",
  );
  await put(`bookings/${bookingId}`, { version: 2 });
  const outcome = await db.settlePayment(
    settleInput(reservation.order.id, reservation.order.id),
  );
  assert.deepEqual(outcome, {
    outcome: "rejected",
    reason: "booking_version_changed",
  });

  const serviceBooking = unique("booking-");
  await seedBooking(serviceBooking);
  const second = await db.reserveOrder(
    reserveInput(serviceBooking, unique("pg_order_")),
  );
  await db.attachCheckout(
    second.order.id,
    second.order.id,
    "https://payments.test/v1/checkout/x#session=y",
    "2026-01-01T00:01:00.000Z",
  );
  await put(`bookings/${serviceBooking}`, { serviceId: "service-b" });
  const serviceOutcome = await db.settlePayment(
    settleInput(second.order.id, second.order.id),
  );
  assert.deepEqual(serviceOutcome, {
    outcome: "rejected",
    reason: "booking_service_changed",
  });
});

test("settlement rejects cancelled bookings and wrong owner or amount", { skip: SKIP }, async () => {
  const cancelled = unique("booking-");
  await seedBooking(cancelled);
  const first = await store().reserveOrder(
    reserveInput(cancelled, unique("pg_order_")),
  );
  await store().attachCheckout(
    first.order.id,
    first.order.id,
    "https://payments.test/v1/checkout/x#session=y",
    "2026-01-01T00:01:00.000Z",
  );
  await put(`bookings/${cancelled}`, { status: "cancelled" });
  assert.deepEqual(
    await store().settlePayment(settleInput(first.order.id, first.order.id)),
    { outcome: "rejected", reason: "booking_not_payable" },
  );

  const mismatched = unique("booking-");
  await seedBooking(mismatched);
  const second = await store().reserveOrder(
    reserveInput(mismatched, unique("pg_order_")),
  );
  await store().attachCheckout(
    second.order.id,
    second.order.id,
    "https://payments.test/v1/checkout/x#session=y",
    "2026-01-01T00:01:00.000Z",
  );
  assert.deepEqual(
    await store().settlePayment(
      settleInput(second.order.id, second.order.id, { paymentReference: "" }),
    ),
    { outcome: "rejected", reason: "binding_mismatch" },
  );
  assert.deepEqual(
    await store().settlePayment(
      settleInput(second.order.id, second.order.id, { amountPaise: 100 }),
    ),
    { outcome: "rejected", reason: "binding_mismatch" },
  );
  assert.deepEqual(
    await store().settlePayment(
      settleInput(second.order.id, second.order.id, { currency: "USD" }),
    ),
    { outcome: "rejected", reason: "binding_mismatch" },
  );
  assert.deepEqual(
    await store().settlePayment(
      settleInput(second.order.id, "pg_some_other_order", {}),
    ),
    { outcome: "rejected", reason: "binding_mismatch" },
  );
});

test("a conflicting duplicate event is rejected, not settled twice", { skip: SKIP }, async () => {
  const db = store();
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const reservation = await db.reserveOrder(
    reserveInput(bookingId, unique("pg_order_")),
  );
  await db.attachCheckout(
    reservation.order.id,
    reservation.order.id,
    "https://payments.test/v1/checkout/x#session=y",
    "2026-01-01T00:01:00.000Z",
  );
  const input = settleInput(reservation.order.id, reservation.order.id);
  assert.equal((await db.settlePayment(input)).outcome, "settled");
  const conflict = await db.settlePayment({
    ...input,
    eventDigest: "digest_conflict",
  });
  assert.deepEqual(conflict, {
    outcome: "rejected",
    reason: "event_replay_conflict",
  });
  const booking = await read(`bookings/${bookingId}`);
  assert.equal((decodeFields(booking!.fields as any) as any).version, 2);
});

test("the Worker refuses another user's booking against Firestore", { skip: SKIP }, async () => {
  const bookingId = unique("booking-");
  await seedBooking(bookingId);
  const config = paymentGatewayConfig({
    PAYMENT_GATEWAY_MODE: "sandbox",
    PAYMENT_GATEWAY_API_ORIGIN: "https://sandbox.cashfree.com",
    PAYMENT_GATEWAY_KEY_ID: "cf_sandbox_test_key",
    PAYMENT_GATEWAY_KEY_SECRET: "cf_sandbox_test_secret",
    PAYMENT_GATEWAY_WEBHOOK_SECRET: "whsec_test_value",
    PAYMENT_GATEWAY_PUBLIC_ORIGIN: "https://payments.test",
    PAYMENT_GATEWAY_RETURN_URL: "https://app.example.test/bookings",
    PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://app.example.test",
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_CLIENT_EMAIL: "worker@demo.iam.gserviceaccount.com",
    FIREBASE_PRIVATE_KEY: PEM,
  });
  assert.ok(config, "test configuration must be complete");
  const provider: PaymentProviderAdapter = {
    protocol: "cashfree-orders-2025-01-01",
    createCheckout: async () => {
      throw new Error("provider must not be called for a foreign booking");
    },
    fetchCheckout: async () => {
      throw new Error("provider must not be called for a foreign booking");
    },
    readWebhook: async () => {
      throw new Error("provider must not be called");
    },
  };
  const handler = createPaymentWorker({
    config: config!,
    store: store(),
    provider,
    verifyToken: async (token) => String(token),
    clock: () => new Date("2026-01-01T00:00:00.000Z"),
  });

  const initiate = (uid: string) =>
    handler(
      new Request("https://payments.test/v1/payment-sessions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${uid}-token-value-abcdefghij`,
          "content-type": "application/json",
          "idempotency-key": `foreign-${uid}-0123456789`,
          origin: "https://app.example.test",
          "cf-connecting-ip": "203.0.113.7",
        },
        body: JSON.stringify({ bookingId }),
      }),
    );
  const foreign = await initiate(OTHER_CLIENT);
  assert.equal(foreign.status, 404);
  const missing = await initiate("nobody");
  assert.equal(missing.status, 404);
});
