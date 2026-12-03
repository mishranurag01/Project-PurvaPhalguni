import { assertBankEvidence } from "../server/manualReconciliation";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import {
  bookingReferenceQuery,
  EXISTING_UPI_QR,
  qrMatches,
  upiPaymentUri,
} from "../shared/bookingPayment";
import {
  existingQrFor,
  merchantConfiguration,
} from "../server/payments/manual/merchant";
import {
  disabledGateway,
  configuredGateway,
} from "../server/payments/gateway/disabled";
import {
  processGatewayWebhook,
  assertPaymentBinding,
} from "../server/payments/gateway/webhooks";
const merchant = { upiId: EXISTING_UPI_QR.upiId, name: EXISTING_UPI_QR.name };

test("Cashfree checkout is available alongside the normal saved-booking payment view", () => {
  const component = readFileSync(
    new URL("../components/public/payments/BookingPaymentFlow.tsx", import.meta.url),
    "utf8",
  );
  const normalView = component.indexOf("{view && (");
  const onlineCheckout = component.indexOf("Pay securely online", normalView);
  assert.ok(normalView >= 0, "the saved-booking payment view must exist");
  assert.ok(onlineCheckout > normalView, "online checkout must be offered after the booking payment view loads");
  const checkoutBlock = component.slice(normalView, onlineCheckout);
  assert.match(checkoutBlock, /paymentGatewayConfigured\(\)/);
  assert.match(checkoutBlock, /view\.amountPaise > 0/);
  assert.match(checkoutBlock, /!view\.claim/);
  assert.match(checkoutBlock, /!paymentVerified/);
});

test("existing Google Pay asset actually decodes to the audited fixed nine-rupee merchant URI", () => {
  const svg = readFileSync(
    new URL("../../public/" + EXISTING_UPI_QR.asset, import.meta.url),
    "utf8",
  );
  assert.equal(
    createHash("sha256").update(svg).digest("hex"),
    EXISTING_UPI_QR.sha256,
  );
  const bytes = Buffer.from(svg.match(/base64,([^" ]+)/)![1], "base64");
  const image = PNG.sync.read(bytes);
  const decoded = jsQR(
    new Uint8ClampedArray(image.data),
    image.width,
    image.height,
  )!;
  const uri = new URL(decoded.data);
  assert.equal(uri.protocol, "upi:");
  assert.equal(uri.hostname, "pay");
  assert.equal(uri.searchParams.get("pa"), merchant.upiId);
  assert.equal(uri.searchParams.get("pn"), merchant.name);
  assert.equal(uri.searchParams.get("am"), "9.00");
  assert.equal(uri.searchParams.get("cu"), "INR");
  assert.equal(existingQrFor(900, merchant), EXISTING_UPI_QR.asset);
});
test("QR is never offered for zero, 499, other prices, names or destinations", () => {
  for (const amount of [0, 49900, 79900, 9000, 99900])
    assert.equal(qrMatches(amount, merchant), false);
  assert.equal(qrMatches(900, { ...merchant, upiId: "other@example" }), false);
  assert.equal(qrMatches(900, { ...merchant, name: "Other merchant" }), false);
  assert.equal(existingQrFor(49900, merchant), null);
});
test("UPI links encode merchant, INR amount and booking reference without query injection", () => {
  const uri = new URL(
    upiPaymentUri(
      { upiId: "merchant@example", name: "Name & Co + 1" },
      49900,
      "PPABC123",
    ),
  );
  assert.equal(uri.searchParams.get("pn"), "Name & Co + 1");
  assert.equal(uri.searchParams.get("am"), "499.00");
  assert.equal(uri.searchParams.get("tr"), "PPABC123");
  assert.equal(uri.searchParams.get("cu"), "INR");
  assert.equal(uri.searchParams.size, 6);
  for (const amount of [-1, 0, NaN, 1.5, Number.MAX_SAFE_INTEGER])
    assert.throws(() => upiPaymentUri(merchant, amount, "PPABC123"));
  assert.throws(() =>
    upiPaymentUri({ upiId: "x@y&pa=evil", name: "Name" }, 900, "request"),
  );
  assert.throws(() => upiPaymentUri(merchant, 900, "request&x"));
});
test("merchant configuration fails closed; gateway cannot be enabled by configuration alone", async () => {
  const oldId = process.env.BOOKING_UPI_ID,
    oldName = process.env.BOOKING_UPI_MERCHANT_NAME;
  try {
    delete process.env.BOOKING_UPI_ID;
    delete process.env.BOOKING_UPI_MERCHANT_NAME;
    assert.equal(merchantConfiguration(), null);
    process.env.BOOKING_UPI_ID = "bad";
    process.env.BOOKING_UPI_MERCHANT_NAME = "Name";
    assert.equal(merchantConfiguration(), null);
  } finally {
    if (oldId === undefined) delete process.env.BOOKING_UPI_ID;
    else process.env.BOOKING_UPI_ID = oldId;
    if (oldName === undefined) delete process.env.BOOKING_UPI_MERCHANT_NAME;
    else process.env.BOOKING_UPI_MERCHANT_NAME = oldName;
  }
  assert.equal(configuredGateway().configured, false);
  assert.equal(
    await disabledGateway.lookupStatus({ provider: "none", sessionId: "none" }),
    "unconfigured",
  );
  assert.equal(
    await disabledGateway.verifyWebhookSignature(new Uint8Array(), {}),
    false,
  );
  await assert.rejects(() => disabledGateway.createCheckoutSession({} as any));
  await assert.rejects(() =>
    disabledGateway.verifyPayment({} as any, {} as any),
  );
  await assert.rejects(() => disabledGateway.requestRefund({} as any));
  await assert.rejects(() =>
    processGatewayWebhook(disabledGateway, {} as any, new Uint8Array(), {}),
  );
});
test("gateway evidence must preserve every server-created payment binding", () => {
  const identity = {
    bookingId: "booking-a",
    attemptId: "attempt-a",
    ownerUid: "client",
    amountPaise: 900,
    currency: "INR",
    idempotencyKey: "same-key",
  } as const;
  const payment = {
    identity,
    reference: { provider: "test", sessionId: "session", paymentId: "payment" },
    status: "captured",
    verifiedAt: new Date().toISOString(),
    evidenceId: "evidence",
  } as const;
  assert.doesNotThrow(() => assertPaymentBinding(identity, payment));
  for (const key of [
    "bookingId",
    "attemptId",
    "ownerUid",
    "currency",
    "idempotencyKey",
    "amountPaise",
  ])
    assert.throws(() =>
      assertPaymentBinding(identity, {
        ...payment,
        identity: { ...identity, [key]: "changed" },
      } as any),
    );
});

test("bank evidence rejects an incorrect amount, currency, reference or receiving account", () => {
  const previous = process.env.STUDIO_UPI_ACCOUNT_IDS;
  process.env.STUDIO_UPI_ACCOUNT_IDS = "test-account";
  const claim = {
    reference: "TEST-REFERENCE",
    amountPaise: 900,
    paymentDate: "2026-01-01",
  };
  const credit = {
    ...claim,
    source: "bank_statement_import",
    beneficiaryAccountId: "test-account",
    direction: "credit",
    status: "settled",
    currency: "INR",
    statementSha256: "a".repeat(64),
    sourceRecordId: "row-1",
  };
  try {
    assert.doesNotThrow(() => assertBankEvidence(credit, claim, "booking"));
    for (const change of [
      { amountPaise: 1000 },
      { currency: "USD" },
      { reference: "OTHER-REFERENCE" },
      { beneficiaryAccountId: "other-account" },
      { matchedBookingId: "another-booking" },
    ])
      assert.throws(() =>
        assertBankEvidence({ ...credit, ...change }, claim, "booking"),
      );
  } finally {
    if (previous === undefined) delete process.env.STUDIO_UPI_ACCOUNT_IDS;
    else process.env.STUDIO_UPI_ACCOUNT_IDS = previous;
  }
});

test("recovery query accepts only opaque bounded local booking identifiers", () => {
  assert.equal(
    bookingReferenceQuery("?booking=request-abc_123"),
    "request-abc_123",
  );
  for (const search of [
    "",
    "?booking=https://evil.test",
    "?booking=%2Fprivate",
    "?booking=" + "a".repeat(129),
  ])
    assert.equal(bookingReferenceQuery(search), "");
});
