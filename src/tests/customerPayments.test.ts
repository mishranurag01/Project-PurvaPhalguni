import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";
import { evidenceId } from "../server/manualReconciliation";
import {
  customerPayment,
  gatewayOrderSummary,
  listCustomerPaymentBookings,
} from "../server/payments/customerPayments";
let server: Server,
  base: string,
  clientToken: string,
  foreignToken: string;
const tag = randomUUID().slice(0, 8),
  uid = "payment-client-" + tag;
const ids = {
  pending: "payment-pending-" + tag,
  gatewayPending: "payment-gateway-pending-" + tag,
  gatewayFailed: "payment-gateway-failed-" + tag,
  gatewaySettling: "payment-gateway-settling-" + tag,
  gatewayPaid: "payment-gateway-paid-" + tag,
  unverifiedPaid: "payment-unverified-paid-" + tag,
  legacy: "payment-legacy-" + tag,
  rejected: "payment-rejected-" + tag,
};
const legacyClaim = {
  reference: "LEGACY-" + tag.toUpperCase(),
  amountPaise: 900,
  paymentDate: new Date().toISOString().slice(0, 10),
  notes: "Historical UPI transfer recorded before the retired workflow closed.",
  status: "reconciled",
  recordedBy: "retired-workflow",
  recordedAt: "2026-01-01T00:00:00.000Z",
  reconciledBy: "retired-workflow",
  reconciledAt: "2026-01-01T00:00:00.000Z",
  verificationNotes: "Matched an imported bank credit.",
};
const IdentityAccessServices = () => getFirebaseAdminServices();
before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  process.env.STUDIO_BACKEND_ENABLED = "true";
  process.env.STUDIO_UPI_ACCOUNT_IDS = "payment-qa-account";
  process.env.RECEIPT_BUSINESS_NAME = "FICTIONAL QA";
  process.env.RECEIPT_BUSINESS_ADDRESS = "QA address";
  process.env.RECEIPT_TAX_DETAILS = "QA only - not valid for tax";
  const { auth, db } = IdentityAccessServices();
  async function token(id: string) {
    await auth.createUser({ uid: id, email: id + "@example.test", emailVerified: true });
    const custom = await auth.createCustomToken(id);
    const result = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }) },
    );
    return (await result.json()).idToken;
  }
  clientToken = await token(uid);
  foreignToken = await token("foreign-" + tag);
  await db.doc("users/" + uid).set({ id: uid, role: "client", activeStatus: "active", consentGiven: true });
  await db.doc("users/foreign-" + tag).set({ id: "foreign-" + tag, role: "client", activeStatus: "active", consentGiven: true });
  const baseBooking = {
    clientId: uid,
    clientName: "QA Client",
    clientEmail: uid + "@example.test",
    serviceName: "Astrology",
    serviceDescription: "QA consultation",
    serviceId: "service-a",
    amount: 9,
    currency: "INR",
    version: 1,
    status: "pending_verification",
    paymentStatus: "pending",
    paymentChannel: "gateway",
    date: "2099-01-01",
    timeSlot: "14:00",
    appointmentTimezone: "Asia/Kolkata",
    createdAt: new Date().toISOString(),
    requestDigest: "server-digest",
    pricingSnapshot: { source: "publicCatalog/vision", amount: 9, currency: "INR" },
  };
  const write = (id: string, extra: Record<string, unknown>) =>
    db.doc("bookings/" + id).set({ ...baseBooking, ...extra });
  await write(ids.pending, {});
  await write(ids.gatewayPending, {});
  await write(ids.gatewayFailed, {});
  await write(ids.gatewaySettling, {});
  await write(ids.gatewayPaid, {
    paymentStatus: "paid",
    paymentVerification: {
      method: "payment_gateway_verified",
      gatewayOrderId: "pg_order_paid_" + tag,
      paymentReference: "cf_payment_" + tag,
      amountPaise: 900,
      currency: "INR",
      source: "webhook",
      verifiedAt: new Date().toISOString(),
    },
  });
  await write(ids.unverifiedPaid, { paymentStatus: "paid" });
  const bankReference = legacyClaim.reference;
  const bankId = evidenceId(bankReference);
  await write(ids.legacy, {
    paymentStatus: "paid",
    paymentVerification: {
      method: "manual_upi_reconciled",
      bankTransactionId: bankId,
      amountPaise: 900,
      currency: "INR",
      verifiedAt: "2026-01-01T00:00:00.000Z",
    },
  });
  await db.doc("manualPaymentClaims/" + ids.legacy).set({ ...legacyClaim, bankTransactionId: bankId });
  await db.doc("bankTransactions/" + bankId).set({
    reference: bankReference,
    amountPaise: 900,
    paymentDate: legacyClaim.paymentDate,
    source: "bank_statement_import",
    beneficiaryAccountId: "payment-qa-account",
    direction: "credit",
    status: "settled",
    currency: "INR",
    statementSha256: "a".repeat(64),
    sourceRecordId: "row-" + tag,
    matchedBookingId: ids.legacy,
  });
  await write(ids.rejected, {});
  await db.doc("manualPaymentClaims/" + ids.rejected).set({
    ...legacyClaim,
    reference: "REJECTED-" + tag.toUpperCase(),
    status: "rejected",
  });
  const orders: Record<string, { status: string; id: string; bookingId: string; amountPaise: number; currency: string; paymentReference?: string; providerReference?: string; verifiedAt?: string; updatedAt: string }> = {
    pending: { id: "pg_order_pending_" + tag, bookingId: ids.gatewayPending, status: "pending", amountPaise: 900, currency: "INR", updatedAt: new Date().toISOString() },
    failed: { id: "pg_order_failed_" + tag, bookingId: ids.gatewayFailed, status: "failed", amountPaise: 900, currency: "INR", updatedAt: new Date().toISOString() },
    settling: { id: "pg_order_settling_" + tag, bookingId: ids.gatewaySettling, status: "paid", amountPaise: 900, currency: "INR", paymentReference: "cf_late_" + tag, updatedAt: new Date().toISOString() },
    paid: { id: "pg_order_paid_" + tag, bookingId: ids.gatewayPaid, status: "paid", amountPaise: 900, currency: "INR", providerReference: "pg_order_paid_" + tag, paymentReference: "cf_payment_" + tag, verifiedAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  };
  for (const [name, order] of Object.entries(orders)) {
    await db.doc("paymentGatewayOrders/" + order.id).set(order);
    const bookingId = name === "pending" ? ids.gatewayPending : name === "failed" ? ids.gatewayFailed : name === "settling" ? ids.gatewaySettling : ids.gatewayPaid;
    await db.doc("paymentGatewayBookingReservations/" + bookingId).set({ orderId: order.id, bookingId, createdAt: new Date().toISOString() });
  }
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
});
after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});
const request = (path: string, token: string | undefined = clientToken, method = "GET", body?: unknown) =>
  fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

test("client payment view is read-only: pending, no UPI instructions, no claim submission", async () => {
  const response = await request(`/bookings/${ids.pending}/payment`);
  assert.equal(response.status, 200);
  const view = await response.json();
  assert.equal(view.status, "pending");
  assert.equal(view.currency, "INR");
  assert.equal(view.amountPaise, 900);
  assert.match(String(view.publicReference), /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/);
  assert.match(view.expiresAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.doesNotMatch(JSON.stringify(view), /upiUri|qrAsset|merchant|attemptId/);
  assert.equal(view.gateway, null);
  assert.equal(view.legacyClaim, null);
  assert.match(view.message, /confirmed only after the payment provider verifies it/);
  const stored = await IdentityAccessServices().db.doc("bookings/" + ids.pending).get();
  assert.equal(stored.get("paymentStatus"), "pending");
  assert.match(String(stored.get("publicReference")), /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/);
});

test("retired claim and initiate routes reject submissions and change nothing", async () => {
  for (const path of [`/bookings/${ids.pending}/payment/claim`, `/bookings/${ids.pending}/payment/initiate`]) {
    const response = await request(path, clientToken, "POST", { reference: "UTR123456", paymentDate: "2026-01-01", version: 1, operationId: randomUUID() });
    assert.equal(response.status, 410);
    assert.match((await response.json()).error, /no longer supported/);
  }
  const db = IdentityAccessServices().db;
  assert.equal((await db.doc("manualPaymentClaims/" + ids.pending).get()).exists, false);
  assert.equal((await db.doc("bookings/" + ids.pending).get()).get("paymentStatus"), "pending");
});

test("payment view is owner-only", async () => {
  const response = await request(`/bookings/${ids.pending}/payment`, foreignToken);
  assert.equal(response.status, 404);
});

test("gateway states surface from the Worker's records without granting paid", async () => {
  const [pending, failed, settling] = await Promise.all([
    customerPayment(IdentityAccessServices().db, uid, ids.gatewayPending),
    customerPayment(IdentityAccessServices().db, uid, ids.gatewayFailed),
    customerPayment(IdentityAccessServices().db, uid, ids.gatewaySettling),
  ]);
  assert.equal(pending.status, "pending");
  assert.equal(pending.gateway?.status, "pending");
  assert.equal(failed.status, "failed");
  assert.equal(failed.gateway?.status, "failed");
  // The provider reports payment, but the booking is only paid after server verification settles it.
  assert.equal(settling.status, "pending");
  assert.equal(settling.gateway?.status, "paid");
  assert.match(settling.message, /do not pay again/);
  const stored = await IdentityAccessServices().db.doc("bookings/" + ids.gatewaySettling).get();
  assert.equal(stored.get("paymentStatus"), "pending");
});

test("only trusted server verification produces a verified, receipt-ready booking", async () => {
  const db = IdentityAccessServices().db;
  const verified = await customerPayment(db, uid, ids.gatewayPaid);
  assert.equal(verified.status, "verified");
  assert.equal(verified.verification?.method, "payment_gateway_verified");
  assert.equal(verified.receiptReady, true);
  assert.equal(verified.gateway?.status, "paid");
  const unverified = await customerPayment(db, uid, ids.unverifiedPaid);
  assert.equal(unverified.status, "review_required");
  assert.equal(unverified.receiptReady, false);
  assert.match(unverified.message, /Do not pay again/);
});

test("historical UTR records stay readable and verified but can never be resubmitted", async () => {
  const view = await customerPayment(IdentityAccessServices().db, uid, ids.legacy);
  assert.equal(view.status, "verified");
  assert.equal(view.verification?.method, "manual_upi_reconciled");
  assert.equal(view.legacyClaim?.reference, legacyClaim.reference);
  assert.equal(view.legacyClaim?.status, "reconciled");
  assert.equal(view.receiptReady, true);
  assert.match(view.message, /retired UPI workflow/);
  const rejected = await customerPayment(IdentityAccessServices().db, uid, ids.rejected);
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.legacyClaim?.status, "rejected");
  assert.match(rejected.message, /nothing was charged/i);
});

test("admin monitoring reads the gateway order and legacy claim, and manual approval is gone", async () => {
  const db = IdentityAccessServices().db;
  const summary = await gatewayOrderSummary(db, ids.gatewayPaid);
  assert.equal(summary?.status, "paid");
  assert.equal(summary?.orderId, "pg_order_paid_" + tag);
  assert.equal(summary?.providerReference, "pg_order_paid_" + tag);
  assert.equal(summary?.paymentReference, "cf_payment_" + tag);
  const legacy = await db.doc("manualPaymentClaims/" + ids.legacy).get();
  assert.equal(legacy.get("reference"), legacyClaim.reference);
  const response = await request(`/studio/bookings/${ids.legacy}/manual-upi`, clientToken, "POST", {
    action: "record",
    reference: legacyClaim.reference,
    amount: "9.00",
    paymentDate: legacyClaim.paymentDate,
    notes: "manual",
    version: 1,
    operationId: randomUUID(),
  });
  // The studio route no longer exists; only retained ledger history is readable.
  assert.equal(response.status, 403);
});

test("client payment list exposes status and channel for dashboards", async () => {
  const list = await listCustomerPaymentBookings(IdentityAccessServices().db, uid);
  const entry = list.find((b) => b.id === ids.gatewayPaid);
  assert.ok(entry);
  assert.equal(entry?.paymentStatus, "paid");
  assert.equal(entry?.paymentChannel, "gateway");
});
