/**
 * Worker handler cache: the cache key must represent every configuration
 * value that affects the constructed handler, including the Firebase private
 * key, without ever holding or logging raw secret material.
 */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import worker, {
  handlerCacheKey,
  handlerCacheSize,
} from "../../deploy/payments/worker";
import { paymentGatewayConfig } from "../../deploy/payments/config";

function pem(label: string): string {
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 })
    .privateKey.export({ format: "pem", type: "pkcs8" })
    .toString();
  return `${key.trimEnd()}\n${label}\n`;
}

const BASE = {
  PAYMENT_GATEWAY_MODE: "sandbox",
  PAYMENT_GATEWAY_API_ORIGIN: "https://sandbox.cashfree.com",
  PAYMENT_GATEWAY_KEY_ID: "cf_sandbox_test_key",
  PAYMENT_GATEWAY_KEY_SECRET: "cf_sandbox_test_secret",
  PAYMENT_GATEWAY_WEBHOOK_SECRET: "whsec_test_value",
  PAYMENT_GATEWAY_PUBLIC_ORIGIN: "https://payments.test",
  PAYMENT_GATEWAY_RETURN_URL: "https://app.example.test/bookings",
  PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://app.example.test",
  FIREBASE_PROJECT_ID: "demo-project",
  FIREBASE_CLIENT_EMAIL: "worker@demo.iam.gserviceaccount.com",
  FIREBASE_PRIVATE_KEY: pem("first"),
};

function config(overrides: Record<string, string> = {}) {
  const value = paymentGatewayConfig({ ...BASE, ...overrides });
  assert.ok(value, "configuration must be valid");
  return value!;
}

test("checkout return URL must use an exact allowlisted website origin", () => {
  assert.equal(
    paymentGatewayConfig({
      ...BASE,
      PAYMENT_GATEWAY_RETURN_URL: "https://unexpected.example.test/return",
    }),
    null,
  );
  assert.ok(
    paymentGatewayConfig({
      ...BASE,
      PAYMENT_GATEWAY_RETURN_URL: "https://app.example.test/return?existing=1",
    }),
  );
});

test("identical configuration yields an identical cache key", async () => {
  const first = await handlerCacheKey(config());
  const second = await handlerCacheKey(config());
  assert.equal(first, second);
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
});

test("a rotated Firebase private key is a different handler", async () => {
  const before = await handlerCacheKey(config());
  const after = await handlerCacheKey(
    config({ FIREBASE_PRIVATE_KEY: pem("second") }),
  );
  assert.notEqual(before, after);
});

test("every credential and endpoint change is isolated", async () => {
  const base = await handlerCacheKey(config());
  const variants: Array<Record<string, string>> = [
    { PAYMENT_GATEWAY_KEY_ID: "cf_other_key" },
    { PAYMENT_GATEWAY_KEY_SECRET: "cf_other_secret" },
    { PAYMENT_GATEWAY_WEBHOOK_SECRET: "whsec_other_value" },
    { PAYMENT_GATEWAY_PUBLIC_ORIGIN: "https://pay-other.test" },
    { PAYMENT_GATEWAY_RETURN_URL: "https://other.example.test/bookings" },
    { PAYMENT_GATEWAY_ALLOWED_ORIGINS: "https://other.example.test" },
    { PAYMENT_GATEWAY_API_VERSION: "2026-01-01" },
    { FIREBASE_PROJECT_ID: "other-project" },
    { FIREBASE_CLIENT_EMAIL: "other@demo.iam.gserviceaccount.com" },
  ];
  for (const variant of variants) {
    assert.notEqual(
      await handlerCacheKey(config(variant)),
      base,
      JSON.stringify(Object.keys(variant)),
    );
  }
});

test("the cache key never contains secret material", async () => {
  const value = config();
  const key = await handlerCacheKey(value);
  for (const secret of [
    value.keySecret,
    value.webhookSecret,
    "BEGIN PRIVATE KEY",
    value.firebase.privateKey.split("\n")[1],
  ]) {
    assert.equal(key.includes(secret), false);
    assert.equal(key.toLowerCase().includes("private"), false);
  }
});

test("the handler cache is bounded and serves the checkout hand-off", async () => {
  const start = handlerCacheSize();
  for (let index = 0; index < 10; index += 1) {
    const response = await worker.fetch(
      new Request("https://payments.test/healthz"),
      { ...BASE, FIREBASE_PRIVATE_KEY: pem(`variant-${index}`) },
    );
    assert.equal(response.status, 200);
  }
  assert.ok(handlerCacheSize() <= 8);
  assert.ok(handlerCacheSize() >= 1);

  const page = await worker.fetch(
    new Request(
      "https://payments.test/v1/checkout/pg_0123456789abcdef0123456789abcdef",
    ),
    BASE,
  );
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type") ?? "", /text\/html/);
  const csp = page.headers.get("content-security-policy") ?? "";
  assert.match(csp, /script-src 'nonce-[a-f0-9]+' https:\/\/sdk\.cashfree\.com/);
  assert.match(csp, /frame-ancestors 'none'/);
  const html = await page.text();
  assert.match(html, /sdk\.cashfree\.com\/js\/v3\/cashfree\.js/);
  assert.match(html, /mode: "sandbox"/);
  assert.match(html, /window\.location\.hash/);
  assert.equal(html.includes("#session="), false);

  const missing = await worker.fetch(
    new Request("https://payments.test/v1/checkout/not-an-order"),
    BASE,
  );
  assert.notEqual(missing.status, 200);
});

test("an unconfigured Worker fails closed", async () => {
  const response = await worker.fetch(
    new Request("https://payments.test/healthz"),
    { ...BASE, FIREBASE_PRIVATE_KEY: "" },
  );
  assert.equal(response.status, 503);
  const body = (await response.json()) as { error?: { code?: string } };
  assert.equal(body.error?.code, "payment_gateway_unconfigured");
});
