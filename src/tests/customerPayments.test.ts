import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { createApp } from "../server/app";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";
import { importBankStatement } from "../server/bankStatementImport";
import { EXISTING_UPI_QR, verifiedPaymentReceiptAvailable } from "../shared/bookingPayment";
import { evidenceId, manualPaymentAction } from "../server/manualReconciliation";
import { FirestoreGatewayWebhookStore } from "../server/payments/gateway/firestoreWebhookStore";
let server: Server,
  base: string,
  clientToken: string,
  foreignToken: string,
  adminToken: string;
const tag = randomUUID().slice(0, 8),
  uid = "payment-client-" + tag,
  admin = "payment-admin-" + tag;
const bookingId = "payment-booking-" + tag,
  otherId = "payment-other-" + tag,
  ref = "UTR-" + tag.toUpperCase();
const bankDate = new Date().toISOString().slice(0, 10);
const IdentityAccessServices = () => getFirebaseAdminServices();
before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  process.env.STUDIO_BACKEND_ENABLED = "true";
  process.env.BOOKING_UPI_ID = EXISTING_UPI_QR.upiId;
  process.env.BOOKING_UPI_MERCHANT_NAME = EXISTING_UPI_QR.name;
  process.env.STUDIO_UPI_ACCOUNT_IDS = "payment-qa-account";
  process.env.RECEIPT_BUSINESS_NAME = "FICTIONAL QA";
  process.env.RECEIPT_BUSINESS_ADDRESS = "QA address";
  process.env.RECEIPT_TAX_DETAILS = "QA only - not valid for tax";
  const { auth, db } = IdentityAccessServices();
  async function token(id: string) {
    await auth.createUser({
      uid: id,
      email: id + "@example.test",
      emailVerified: true,
    });
    const custom = await auth.createCustomToken(id);
    const result = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: custom, returnSecureToken: true }),
      },
    );
    return (await result.json()).idToken;
  }
  clientToken = await token(uid);
  foreignToken = await token("foreign-" + tag);
  adminToken = await token(admin);
  await db.doc("users/" + uid).set({
    id: uid,
    role: "client",
    activeStatus: "active",
    consentGiven: true,
  });
  await db
    .doc("users/foreign-" + tag)
    .set({ id: "foreign-" + tag, role: "client", consentGiven: true });
  await db.doc("admins/" + admin).set({ enabled: true });
  const booking = {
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
    date: "2099-01-01",
    timeSlot: "14:00",
    appointmentTimezone: "Asia/Kolkata",
    createdAt: new Date().toISOString(),
    requestDigest: "server-digest",
    pricingSnapshot: {
      source: "publicCatalog/vision",
      amount: 9,
      currency: "INR",
    },
  };
  await db.doc("bookings/" + bookingId).set(booking);
  await db.doc("bookings/" + otherId).set({
    ...booking,
    amount: 499,
    pricingSnapshot: {
      source: "publicCatalog/vision",
      amount: 499,
      currency: "INR",
    },
  });
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
});
after(async () => {
  if (server)
    await new Promise<void>((resolve) => server.close(() => resolve()));
});
async function request(
  path: string,
  token: string | undefined = clientToken,
  body?: unknown,
) {
  return fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
test("payment endpoints require Firebase owner identity and reject all client payable/status overrides", async () => {
  assert.equal(
    (await request("/bookings/" + bookingId + "/payment", "")).status,
    401,
  );
  assert.equal(
    (await request("/bookings/" + bookingId + "/payment", foreignToken)).status,
    404,
  );
  assert.equal(
    (
      await request(
        "/bookings/" + bookingId + "/payment/initiate",
        clientToken,
        { amount: 1 },
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/bookings/" + bookingId + "/payment/claim", clientToken, {
        paid: true,
      })
    ).status,
    400,
  );
  const response = await request("/bookings/payment-requests");
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.some((b: any) => b.id === bookingId));
  assert.ok(data.every((b: any) => !("clientEmail" in b) && !("claim" in b)));
});
test("manual initialization is durable and idempotent; only exact nine-rupee booking receives static QR", async () => {
  const path = "/bookings/" + bookingId + "/payment/initiate";
  const a = await (await request(path, clientToken, {})).json();
  const b = await (await request(path, clientToken, {})).json();
  const alias = "request-alias-" + tag;
  await IdentityAccessServices()
    .db.doc("bookingRequestKeys/" + alias)
    .set({ bookingId });
  const recovered = await (
    await request("/bookings/" + alias + "/payment")
  ).json();
  assert.equal(recovered.bookingId, bookingId);
  assert.equal(
    (await request("/bookings/" + alias + "/payment", foreignToken)).status,
    404,
  );
  assert.equal(a.amountPaise, 900);
  assert.match(a.paymentReference, /^PP[A-F0-9]{32}$/);
  assert.ok(new URL(a.upiUri).searchParams.get("tn")!.length <= 50);
  assert.equal(a.status, "ready");
  assert.equal(a.attemptId, b.attemptId);
  assert.equal(a.qrAsset, EXISTING_UPI_QR.asset);
  assert.equal(new URL(a.upiUri).searchParams.get("tr"), a.paymentReference);
  const other = await (
    await request("/bookings/" + otherId + "/payment/initiate", clientToken, {})
  ).json();
  assert.equal(other.amountPaise, 49900);
  assert.equal(other.qrAsset, null);
  const persisted = await IdentityAccessServices()
    .db.doc("bookingPaymentAttempts/" + bookingId)
    .get();
  assert.equal(persisted.get("ownerUid"), uid);
  assert.equal(persisted.get("amountPaise"), 900);
  const refreshed = await (
    await request("/bookings/" + bookingId + "/payment")
  ).json();
  assert.equal(refreshed.attemptId, bookingId);
  assert.equal(refreshed.status, "ready");
});
test("customer claims stay pending; retries do not duplicate events; forged evidence, amount, reference reuse and unauthorized approval fail", async () => {
  const path = "/bookings/" + bookingId + "/payment/claim";
  const claim = {
    reference: ref,
    paymentDate: bankDate,
    version: 1,
    operationId: randomUUID(),
  };
  assert.equal(
    (await request(path, clientToken, { ...claim, amount: "9.00" })).status,
    400,
  );
  assert.equal(
    (await request(path, clientToken, { ...claim, reference: "not valid!" }))
      .status,
    400,
  );
  const first = await request(path, clientToken, claim);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).status, "pending");
  const pendingView = await (await request("/bookings/" + bookingId + "/payment")).json();
  assert.equal(pendingView.receiptReady, false);
  assert.equal(verifiedPaymentReceiptAvailable(pendingView), false);
  assert.equal((await request(path, clientToken, claim)).status, 200);
  assert.equal(
    (await request(path, clientToken, { ...claim, reference: "DIFFERENT-UTR" }))
      .status,
    409,
  );
  const otherClaim = { ...claim, version: 1, operationId: randomUUID() };
  assert.equal(
    (
      await request(
        "/bookings/" + otherId + "/payment/claim",
        clientToken,
        otherClaim,
      )
    ).status,
    409,
  );
  const stored = await IdentityAccessServices()
    .db.doc("manualPaymentClaims/" + bookingId)
    .get();
  assert.equal(stored.get("amountPaise"), 900);
  assert.equal(stored.get("source"), "customer");
  assert.equal(stored.get("status"), "pending");
  assert.equal(
    (await request("/bookings/" + bookingId + "/payment-receipt?format=pdf"))
      .status,
    409,
  );
  assert.equal(
    (
      await request(
        "/studio/bookings/" + bookingId + "/manual-upi",
        clientToken,
        {
          action: "reconcile",
          version: 2,
          operationId: randomUUID(),
          notes: "Forbidden customer verification",
        },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        "/studio/bookings/" + bookingId + "/manual-upi",
        adminToken,
        {
          action: "reconcile",
          version: 2,
          operationId: randomUUID(),
          notes: "No bank evidence exists",
        },
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await IdentityAccessServices()
        .db.doc("bookings/" + bookingId)
        .get()
    ).get("paymentStatus"),
    "pending",
  );
});
test("independent matching bank evidence unlocks one stable owner receipt, never appointment confirmation", async () => {
  const { db } = IdentityAccessServices();
  await importBankStatement(db, admin, "payment-qa-account", "a".repeat(64), [
    {
      reference: ref,
      amount: "9.00",
      paymentDate: bankDate,
      sourceRecordId: "payment-row-" + tag,
      direction: "credit",
      status: "settled",
    },
  ]);
  const action = {
    action: "reconcile",
    version: 2,
    operationId: randomUUID(),
    notes: "Matched independently imported fictional QA bank evidence",
  };
  const result = await request(
    "/studio/bookings/" + bookingId + "/manual-upi",
    adminToken,
    action,
  );
  assert.equal(result.status, 200);
  assert.equal(
    (
      await request(
        "/studio/bookings/" + bookingId + "/manual-upi",
        adminToken,
        action,
      )
    ).status,
    200,
  );
  const view = await (
    await request("/bookings/" + bookingId + "/payment")
  ).json();
  assert.equal(view.status, "verified");
  assert.equal(view.receiptReady, true);
  assert.equal(verifiedPaymentReceiptAvailable(view), true);
  assert.equal(view.appointmentStatus, "pending_verification");
  for (const format of ["pdf", "html"]) {
    const response = await request(
      "/bookings/" + bookingId + "/payment-receipt?format=" + format,
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-Purva-Receipt"), "verified-v1");
    if (format === "pdf")
      assert.ok((await response.arrayBuffer()).byteLength > 100);
    else assert.match(await response.text(), /Appointment confirmation/);
  }
  assert.equal(
    (
      await request(
        "/bookings/" + bookingId + "/payment-receipt?format=pdf",
        foreignToken,
      )
    ).status,
    404,
  );
  const receipts = await db
    .collection("paymentReceipts")
    .where("bookingReference", "==", bookingId)
    .get();
  assert.equal(receipts.size, 1);
  // A later bank reversal must re-lock receipt access and never encourage repaying automatically.
  await db
    .doc("bankTransactions/" + evidenceId(ref))
    .update({ status: "reversed" });
  const reversedView = await (await request("/bookings/" + bookingId + "/payment")).json();
  assert.equal(reversedView.status, "review_required");
  assert.equal(verifiedPaymentReceiptAvailable(reversedView), false);
  assert.equal(
    (await request("/bookings/" + bookingId + "/payment-receipt?format=pdf"))
      .status,
    409,
  );
});
test("free, expired, rejected and missing merchant states remain recoverable without fabricated success", async () => {
  const { db } = IdentityAccessServices();
  const original = (await db.doc("bookings/" + otherId).get()).data()!;
  delete original.publicReference; // Each independently seeded booking needs its own reference.
  for (const [suffix, changes, expected] of [
    [
      "free",
      {
        amount: 0,
        pricingSnapshot: {
          source: "publicCatalog/vision",
          amount: 0,
          currency: "INR",
        },
      },
      "not_required",
    ],
    ["expired", { createdAt: "2020-01-01T00:00:00.000Z" }, "expired"],
    ["cancelled", { status: "cancelled" }, "cancelled"],
  ] as const) {
    const id = otherId + "-" + suffix;
    await db.doc("bookings/" + id).set({ ...original, ...changes });
    const view = await (
      await request("/bookings/" + id + "/payment/initiate", clientToken, {})
    ).json();
    assert.equal(view.status, expected);
    assert.equal(view.upiUri, null);
    assert.equal(view.receiptReady, false);
  }
  delete process.env.BOOKING_UPI_ID;
  assert.equal(
    (await (await request("/bookings/" + otherId + "/payment")).json()).status,
    "unconfigured",
  );
  process.env.BOOKING_UPI_ID = EXISTING_UPI_QR.upiId;
  const claim = {
    reference: "REJECTED-" + tag,
    paymentDate: bankDate,
    version: 1,
    operationId: randomUUID(),
  };
  assert.equal(
    (
      await request(
        "/bookings/" + otherId + "/payment/claim",
        clientToken,
        claim,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/studio/bookings/" + otherId + "/manual-upi", adminToken, {
        action: "reject",
        version: 2,
        operationId: randomUUID(),
        notes: "Reference not present in independently checked bank statement",
      })
    ).status,
    200,
  );
  assert.equal(
    (await (await request("/bookings/" + otherId + "/payment")).json()).status,
    "rejected",
  );
  assert.equal(
    (
      await request("/bookings/" + otherId + "/payment/claim", clientToken, {
        ...claim,
        reference: "CORRECTED-" + tag,
        version: 3,
        operationId: randomUUID(),
      })
    ).status,
    200,
  );
});
test("disabled gateway persistence foundation atomically deduplicates verified events and rejects conflicting replays and attempt rebinding", async () => {
  const { db } = IdentityAccessServices();
  const id = "gateway-" + tag,
    store = new FirestoreGatewayWebhookStore(db);
  const identity = {
    bookingId: id,
    attemptId: "attempt-" + tag,
    ownerUid: uid,
    amountPaise: 900,
    currency: "INR",
    idempotencyKey: "gateway-key-" + tag,
  } as const;
  const reference = {
    provider: "test-only",
    sessionId: "session-" + tag,
    paymentId: "payment-" + tag,
  };
  await db.doc("bookingPaymentAttempts/" + id).set({
    method: "gateway",
    ...identity,
    ...reference,
    gatewayStatus: "pending",
  });
  const event = {
    eventId: "event-" + tag,
    reference,
    status: "captured",
    rawBodySha256: createHash("sha256").update("fixture").digest("hex"),
  } as const;
  const payment = {
    identity,
    reference,
    status: "captured",
    verifiedAt: new Date().toISOString(),
    evidenceId: "test-only-evidence",
  } as const;
  assert.equal(await store.processOnce(event, payment), "applied");
  assert.equal(await store.processOnce(event, payment), "replayed");
  await assert.rejects(
    () =>
      store.processOnce({ ...event, rawBodySha256: "b".repeat(64) }, payment),
    /replay conflict/,
  );
  assert.equal((await db.doc("bookings/" + id).get()).exists, false);
  await assert.rejects(
    () =>
      store.processOnce(
        { ...event, eventId: "other-" + tag },
        { ...payment, identity: { ...identity, bookingId: otherId } },
      ),
    /binding|transition/,
  );
});


async function seedManualQaBooking(id: string, amount = 9) {
  const { db } = IdentityAccessServices();
  await db.doc("bookings/" + id).set({
    clientId: uid, clientName: "QA Client", clientEmail: uid + "@example.test",
    serviceName: "Astrology", serviceDescription: "QA consultation", serviceId: "service-a",
    amount, currency: "INR", version: 1, status: "pending_verification", paymentStatus: "pending",
    date: "2099-01-01", timeSlot: "14:00", appointmentTimezone: "Asia/Kolkata",
    createdAt: new Date().toISOString(), requestDigest: "server-digest",
    pricingSnapshot: { source: "publicCatalog/vision", amount, currency: "INR" },
  });
  return db;
}

test("admin record stores a pending claim only; validates fields, booking version, authorization and operation replay", async () => {
  const id = "manual-record-" + tag;
  const db = await seedManualQaBooking(id);
  const operationId = randomUUID();
  const body = {
    action: "record", version: 1, operationId, reference: "RECORD-" + tag.toUpperCase(),
    amount: "9.00", paymentDate: bankDate, notes: "Customer supplied details; awaiting bank match",
  };
  await assert.rejects(() => manualPaymentAction(db, uid, id, body), /admin|permission|authorized/i);
  await assert.rejects(() => manualPaymentAction(db, admin, id, { ...body, amount: "0" }), /amount|INR/i);
  await assert.rejects(() => manualPaymentAction(db, admin, id, { ...body, amount: "9.001" }), /amount|INR/i);
  await assert.rejects(() => manualPaymentAction(db, admin, id, { ...body, reference: "bad!" }), /reference/i);
  await assert.rejects(() => manualPaymentAction(db, admin, id, { ...body, paymentDate: "2026-02-30" }), /date/i);
  await assert.rejects(() => manualPaymentAction(db, admin, id, { ...body, version: 2 }), /changed|version/i);
  const first = await manualPaymentAction(db, admin, id, body);
  assert.deepEqual(first, { success: true, version: 2 });
  const replay = await manualPaymentAction(db, admin, id, body);
  assert.deepEqual(replay, first);
  await assert.rejects(
    () => manualPaymentAction(db, admin, id, { ...body, notes: "Different payload with same operation ID" }),
    /Operation ID already used/i,
  );
  const booking = await db.doc("bookings/" + id).get();
  const claim = await db.doc("manualPaymentClaims/" + id).get();
  assert.equal(booking.get("paymentStatus"), "pending");
  assert.equal(booking.get("version"), 2);
  assert.equal(booking.get("paymentReconciliationStatus"), "pending");
  assert.equal(claim.get("status"), "pending");
  assert.equal(claim.get("amountPaise"), 900);
  assert.equal(claim.get("reference"), body.reference);
});

test("bank statement replay is idempotent and conflicting evidence or reused row IDs are rejected", async () => {
  const { db } = IdentityAccessServices();
  const reference = "IMPORT-" + tag.toUpperCase();
  const statementHash = "c".repeat(64);
  const rowId = "statement-row-" + tag;
  const row = {
    reference, amount: "9.00", paymentDate: bankDate, sourceRecordId: rowId,
    direction: "credit", status: "settled",
  };
  const first = await importBankStatement(db, admin, "payment-qa-account", statementHash, [row]);
  assert.deepEqual(first, { imported: 1, replayed: 0 });
  const replay = await importBankStatement(db, admin, "payment-qa-account", statementHash, [row]);
  assert.deepEqual(replay, { imported: 0, replayed: 1 });
  await assert.rejects(
    () => importBankStatement(db, admin, "payment-qa-account", statementHash, [{ ...row, amount: "10.00" }]),
    /conflict|multiple bank transactions/i,
  );
  await assert.rejects(
    () => importBankStatement(db, admin, "payment-qa-account", "d".repeat(64), [{
      ...row, reference: "OTHER-" + tag.toUpperCase(),
    }]),
    /statement row cannot create multiple/i,
  );
  const stored = await db.doc("bankTransactions/" + evidenceId(reference)).get();
  assert.equal(stored.get("amountPaise"), 900);
  assert.equal(stored.get("sourceRecordId"), rowId);
});

test("concurrent reconciliation cannot allocate one bank credit to two bookings", async () => {
  const { db } = IdentityAccessServices();
  const ids = ["race-a-" + tag, "race-b-" + tag];
  const reference = "RACE-" + tag.toUpperCase();
  for (const id of ids) {
    await seedManualQaBooking(id);
    await manualPaymentAction(db, admin, id, {
      action: "record", version: 1, operationId: randomUUID(), reference,
      amount: "9.00", paymentDate: bankDate, notes: "Concurrent allocation QA",
    });
  }
  await importBankStatement(db, admin, "payment-qa-account", "e".repeat(64), [{
    reference, amount: "9.00", paymentDate: bankDate, sourceRecordId: "race-row-" + tag,
    direction: "credit", status: "settled",
  }]);
  const outcomes = await Promise.allSettled(ids.map(id => manualPaymentAction(db, admin, id, {
    action: "reconcile", version: 2, operationId: randomUUID(), notes: "Race allocation test",
  })));
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter(result => result.status === "rejected").length, 1);
  const statuses = await Promise.all(ids.map(async id => (await db.doc("bookings/" + id).get()).get("paymentStatus")));
  assert.equal(statuses.filter(status => status === "paid").length, 1);
  assert.equal(statuses.filter(status => status === "pending").length, 1);
  assert.equal((await db.doc("bankTransactions/" + evidenceId(reference)).get()).get("matchedBookingId")?.startsWith("race-"), true);
});
