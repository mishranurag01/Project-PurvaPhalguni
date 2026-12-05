import { assertBankEvidence } from "../server/manualReconciliation";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bookingReferenceQuery } from "../shared/bookingPayment";
import {
  disabledGateway,
  configuredGateway,
} from "../server/payments/gateway/disabled";
import {
  processGatewayWebhook,
  assertPaymentBinding,
} from "../server/payments/gateway/webhooks";

test("customer payment screen offers provider checkout only and no UTR entry", () => {
  const component = readFileSync(
    new URL("../components/public/payments/BookingPaymentFlow.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(component, /initiateCustomerPayment|submitCustomerPaymentClaim/);
  assert.doesNotMatch(component, /placeholder=.*(?:UTR|reference)/i);
  assert.match(component, /paymentGatewayConfigured\(\)/);
  assert.match(component, /Pay securely online/);
  assert.match(component, /Online checkout is not switched on in this environment yet/);
  // Returning from checkout is never treated as proof of payment.
  assert.match(component, /verifyGatewaySession\(orderId\)/);
});

test("no active route accepts a customer-supplied payment reference", () => {
  const routes = readFileSync(
    new URL("../server/payments/routes.ts", import.meta.url),
    "utf8",
  );
  assert.match(routes, /status\(410\)/);
  assert.doesNotMatch(routes, /submitCustomerClaim|claimBookingPayment/);
  assert.match(routes, /customerPayment/);
});

test("gateway cannot be enabled by configuration alone", async () => {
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
