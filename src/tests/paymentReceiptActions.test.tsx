import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PaymentReceiptActions } from "../components/public/PaymentReceiptActions";
import { verifiedPaymentReceiptAvailable } from "../shared/bookingPayment";

test("receipt actions require the authoritative verified and receipt-ready payment view", () => {
  const base = { amountPaise: 49900, currency: "INR" as const };
  assert.equal(verifiedPaymentReceiptAvailable(null), false);
  assert.equal(verifiedPaymentReceiptAvailable({ ...base, status: "pending", receiptReady: false }), false);
  assert.equal(verifiedPaymentReceiptAvailable({ ...base, status: "pending", receiptReady: true }), false);
  assert.equal(verifiedPaymentReceiptAvailable({ ...base, status: "verified", receiptReady: false }), false);
  assert.equal(verifiedPaymentReceiptAvailable({ ...base, status: "review_required", receiptReady: true }), false);
  assert.equal(verifiedPaymentReceiptAvailable({ ...base, status: "verified", receiptReady: true }), true);
  assert.equal(verifiedPaymentReceiptAvailable({ ...base, amountPaise: 0, status: "verified", receiptReady: true }), false);
});

test("final-stage receipt controls are compact, accessible payment-receipt actions", () => {
  const html = renderToStaticMarkup(React.createElement(PaymentReceiptActions, { bookingId: "booking-test" }));
  assert.match(html, /aria-label="Verified payment receipt actions"/);
  assert.match(html, /Download PDF/);
  assert.match(html, /Print/);
  assert.match(html, /Download verified payment receipt PDF/);
  assert.match(html, /Print verified payment receipt/);
  assert.doesNotMatch(html, /Pepperpotts|acknowledgement issued/i);
});
