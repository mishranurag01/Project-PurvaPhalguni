import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { FieldValue } from "firebase-admin/firestore";
import { createApp } from "../server/app";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";
import {
  cancellationBand,
  canTransition,
  policyRefundPaise,
  refundablePaise,
  type RefundStatus,
} from "../shared/refunds";

let server: Server;
let base: string;
let clientToken: string;
let foreignToken: string;
let adminToken: string;
const tag = randomUUID().slice(0, 8);
const uid = "refund-client-" + tag;
const foreign = "refund-foreign-" + tag;
const admin = "refund-admin-" + tag;
const ids = {
  paid: "refund-paid-" + tag,
  late: "refund-late-" + tag,
  unpaid: "refund-unpaid-" + tag,
  withdraw: "refund-withdraw-" + tag,
  flow: "refund-flow-" + tag,
  full: "refund-full-" + tag,
  intake: "refund-intake-" + tag,
  undated: "refund-undated-" + tag,
};
const operation = (suffix: string) => ("op-" + tag + "-" + suffix).padEnd(20, "0").slice(0, 40);

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  process.env.STUDIO_BACKEND_ENABLED = "true";
  const { auth, db } = getFirebaseAdminServices();
  async function token(id: string) {
    await auth.createUser({ uid: id, email: id + "@example.test", emailVerified: true });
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
  foreignToken = await token(foreign);
  adminToken = await token(admin);
  await db.doc("admins/" + admin).set({});
  await db.doc("users/" + uid).set({ id: uid, role: "client", activeStatus: "active", consentGiven: true });
  await db.doc("users/" + foreign).set({ id: foreign, role: "client", activeStatus: "active", consentGiven: true });

  const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();
  const baseBooking = {
    clientId: uid,
    clientName: "Refund Client",
    clientEmail: uid + "@example.test",
    serviceName: "Astrology",
    serviceDescription: "QA consultation",
    serviceId: "service-a",
    amount: 9,
    currency: "INR",
    version: 1,
    status: "confirmed",
    paymentStatus: "paid",
    paymentChannel: "gateway",
    date: "2099-01-01",
    timeSlot: "14:00",
    appointmentTimezone: "Asia/Kolkata",
    createdAt: new Date().toISOString(),
    requestDigest: "server-digest",
    pricingSnapshot: { source: "publicCatalog/vision", amount: 9, currency: "INR" },
    paymentVerification: {
      method: "payment_gateway_verified",
      gatewayOrderId: "pg_order_refund_" + tag,
      paymentReference: "cf_payment_refund_" + tag,
      amountPaise: 900,
      currency: "INR",
      source: "webhook",
      verifiedAt: new Date().toISOString(),
    },
  };
  const write = (id: string, extra: Record<string, unknown>) =>
    db.doc("bookings/" + id).set({ ...baseBooking, ...extra });
  await write(ids.paid, { appointmentStartAt: hoursFromNow(72) });
  await write(ids.late, { appointmentStartAt: hoursFromNow(5) });
  await write(ids.withdraw, { appointmentStartAt: hoursFromNow(72) });
  await write(ids.flow, { appointmentStartAt: hoursFromNow(72) });
  await write(ids.full, { appointmentStartAt: hoursFromNow(72) });
  await write(ids.unpaid, { paymentStatus: "pending" });
  await db.doc("bookings/" + ids.unpaid).update({ paymentVerification: FieldValue.delete() });
  await write(ids.intake, { requestedStartAt: hoursFromNow(72) });
  await write(ids.undated, {});


  await new Promise<void>((resolve) => {
    server = createApp().listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function call(path: string, token: string, method = "GET", body?: unknown, retry = false) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.ok) return response;
    const text = await response.text();
    if (!retry || response.status !== 503 || attempt >= 2)
      return new Response(text, { status: response.status, headers: response.headers });
    await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
  }
}

const json = async (response: Response) => ({ status: response.status, body: await response.json() });

// ---------- Pure policy rules ----------

test("cancellation bands match the published refund policy", () => {
  assert.equal(cancellationBand(72 * 3600_000).band, "more_than_48_hours");
  assert.equal(cancellationBand(72 * 3600_000).refundBps, 9000);
  assert.equal(cancellationBand(48 * 3600_000).refundBps, 8000);
  assert.equal(cancellationBand(24 * 3600_000).refundBps, 8000);
  assert.equal(cancellationBand(23 * 3600_000).refundBps, 7000);
  assert.equal(cancellationBand(-1000).band, "missed");
  assert.equal(policyRefundPaise(900, 72 * 3600_000), 810);
  assert.equal(policyRefundPaise(900, 30 * 3600_000), 720);
  assert.equal(policyRefundPaise(900, 3600_000), 630);
  assert.equal(policyRefundPaise(900, -1), 0);
});

test("refundable balance never counts released requests twice", () => {
  assert.equal(refundablePaise(900, [{ amountPaise: 300, status: "completed" }]), 600);
  assert.equal(refundablePaise(900, [{ amountPaise: 300, status: "requested" }]), 600);
  assert.equal(refundablePaise(900, [{ amountPaise: 300, status: "rejected" }]), 900);
  assert.equal(refundablePaise(900, [{ amountPaise: 300, status: "cancelled" }]), 900);
  assert.equal(refundablePaise(900, [{ amountPaise: 5000, status: "completed" }]), 0);
  assert.equal(refundablePaise(900, [{ amountPaise: -50, status: "completed" }]), 900);
});

test("terminal refund states cannot be reopened", () => {
  for (const terminal of ["completed", "rejected", "failed", "cancelled"] as RefundStatus[])
    for (const next of ["requested", "approved", "processing", "completed"] as RefundStatus[])
      assert.equal(canTransition(terminal, next), false, terminal + " -> " + next);
  assert.equal(canTransition("requested", "approved"), true);
  assert.equal(canTransition("approved", "completed"), true);
  assert.equal(canTransition("requested", "completed"), false);
});

// ---------- HTTP lifecycle ----------

test("client sees the policy ceiling for their own paid booking", async () => {
  const { status, body } = await json(await call(`/bookings/${ids.paid}/refund`, clientToken));
  assert.equal(status, 200);
  assert.equal(body.eligibility.canRequest, true);
  assert.equal(body.eligibility.refundablePaise, 900);
  assert.equal(body.eligibility.policyRefundPaise, 810);
  assert.equal(body.eligibility.policyBand, "more_than_48_hours");
  assert.deepEqual(body.refunds, []);
});

test("a later appointment inside 24 hours only allows the 70% band", async () => {
  const { body } = await json(await call(`/bookings/${ids.late}/refund`, clientToken));
  assert.equal(body.eligibility.policyRefundPaise, 630);
  assert.equal(body.eligibility.policyBand, "under_24_hours");
});

test("a paid booking still awaiting confirmation uses its intake time for the band", async () => {
  const { status, body } = await json(await call(`/bookings/${ids.intake}/refund`, clientToken));
  assert.equal(status, 200);
  assert.equal(body.eligibility.policyBand, "more_than_48_hours");
  assert.equal(body.eligibility.policyRefundPaise, 810);
  assert.equal(body.eligibility.canRequest, true);
});

test("a booking with no readable appointment exposes no self-service refund", async () => {
  const { body } = await json(await call(`/bookings/${ids.undated}/refund`, clientToken));
  assert.equal(body.eligibility.policyBand, null);
  assert.equal(body.eligibility.policyRefundPaise, 0);
  assert.equal(body.eligibility.canRequest, false);
  const request = await call(`/bookings/${ids.undated}/refunds`, clientToken, "POST", {
    amountPaise: 100,
    reason: "No appointment is recorded for this booking",
    operationId: operation("undated"),
  });
  assert.equal(request.status, 409);
});

test("the published refund policy percentages match the implemented bands", () => {
  const policy = readFileSync("src/content/legal/refund-policy.md", "utf8");
  const stated = (label: RegExp) => {
    const match = policy.match(label);
    assert.ok(match, "policy must state: " + label.source);
    return Number(match[1]);
  };
  const documented: Record<string, number> = {
    more_than_48_hours: stated(
      /More than 48 hours remaining: \d+% cancellation charge; (\d+)% refund/,
    ),
    "24_to_48_hours": stated(
      /Between 24 and 48 hours remaining, inclusive: \d+% cancellation charge; (\d+)% refund/,
    ),
    under_24_hours: stated(
      /Less than 24 hours remaining: \d+% cancellation charge; (\d+)% refund/,
    ),
  };
  const hour = 3600_000;
  const boundaries: [string, number][] = [
    ["more_than_48_hours", 49 * hour],
    ["more_than_48_hours", 72 * hour],
    ["24_to_48_hours", 48 * hour],
    ["24_to_48_hours", 24 * hour],
    ["under_24_hours", 23 * hour],
    ["under_24_hours", hour],
  ];
  for (const [band, ms] of boundaries) {
    const applied = cancellationBand(ms);
    assert.equal(applied.band, band, `${ms / hour}h must fall in ${band}`);
    assert.equal(applied.refundBps, documented[band] * 100, `policy and code agree at ${ms / hour}h`);
    assert.equal(policyRefundPaise(900, ms), (900 * documented[band]) / 100);
  }
  assert.equal(cancellationBand(0).band, "missed");
  assert.equal(cancellationBand(-hour).band, "missed");
  assert.equal(policyRefundPaise(900, 0), 0);
});

test("another client cannot read or write someone else's refunds", async () => {
  assert.equal((await call(`/bookings/${ids.paid}/refund`, foreignToken)).status, 404);
  const write = await call(`/bookings/${ids.paid}/refunds`, foreignToken, "POST", {
    amountPaise: 100,
    reason: "Attempting a cross-client refund",
    operationId: operation("foreign"),
  });
  assert.equal(write.status, 404);
  assert.equal((await call(`/bookings/${ids.paid}/refund`, clientToken)).status, 200);
});

test("an unpaid booking cannot be refunded and requests require a real reason", async () => {
  const view = await json(await call(`/bookings/${ids.unpaid}/refund`, clientToken));
  assert.equal(view.body.eligibility.canRequest, false);
  const missingReason = await call(`/bookings/${ids.unpaid}/refunds`, clientToken, "POST", {
    amountPaise: 100,
    reason: "",
    operationId: operation("noreason"),
  });
  assert.equal(missingReason.status, 400);
  const unpaid = await call(`/bookings/${ids.unpaid}/refunds`, clientToken, "POST", {
    amountPaise: 100,
    reason: "No verified payment exists here",
    operationId: operation("unpaid"),
  });
  assert.equal(unpaid.status, 409);
});

test("a request above the policy band is refused, and a duplicate submission is replayed once", async () => {
  const tooMuch = await call(`/bookings/${ids.paid}/refunds`, clientToken, "POST", {
    amountPaise: 900,
    reason: "Refund the full captured amount",
    operationId: operation("toomuch"),
  });
  assert.equal(tooMuch.status, 409);

  const body = {
    amountPaise: 810,
    reason: "Plans changed and the appointment is days away",
    operationId: operation("first"),
  };
  const first = await json(await call(`/bookings/${ids.paid}/refunds`, clientToken, "POST", body, true));
  assert.equal(first.status, 201);
  assert.equal(first.body.status, "requested");

  const replay = await json(await call(`/bookings/${ids.paid}/refunds`, clientToken, "POST", body, true));
  assert.equal(replay.status, 200);
  assert.equal(replay.body.refundId, first.body.refundId);
  assert.equal(replay.body.replay, true);

  const reused = await call(`/bookings/${ids.paid}/refunds`, clientToken, "POST", {
    ...body,
    amountPaise: 100,
  });
  assert.equal(reused.status, 409, "same operation ID with a different payload must not create a second refund");

  const booking = await getFirebaseAdminServices().db.doc("bookings/" + ids.paid).get();
  assert.equal(booking.get("refundReservedPaise"), 810);
});

test("concurrent requests cannot reserve more than the captured amount", async () => {
  const responses = await Promise.all(
    ["concurrent-a", "concurrent-b", "concurrent-c"].map((suffix) =>
      call(`/bookings/${ids.paid}/refunds`, clientToken, "POST", {
        amountPaise: 90,
        reason: "Concurrent duplicate request " + suffix,
        operationId: operation(suffix),
      }, true),
    ),
  );
  const accepted = responses.filter((response) => response.status === 201).length;
  assert.equal(accepted, 1, "exactly one of the competing requests may be accepted");
  for (const response of responses)
    assert.ok([201, 409].includes(response.status), "unexpected status " + response.status);
  const booking = await getFirebaseAdminServices().db.doc("bookings/" + ids.paid).get();
  assert.equal(booking.get("refundReservedPaise"), 900);
  assert.ok(booking.get("refundReservedPaise") <= 900);
});

test("a client can withdraw an unreviewed request and the reservation is released", async () => {
  const created = await json(await call(`/bookings/${ids.withdraw}/refunds`, clientToken, "POST", {
    amountPaise: 810,
    reason: "Requested before confirming dates",
    operationId: operation("withdraw"),
  }, true));
  assert.equal(created.status, 201);
  const withdrawn = await json(
    await call(`/bookings/${ids.withdraw}/refunds/${created.body.refundId}/cancel`, clientToken, "POST", {}, true),
  );
  assert.equal(withdrawn.status, 200);
  assert.equal(withdrawn.body.status, "cancelled");
  const booking = await getFirebaseAdminServices().db.doc("bookings/" + ids.withdraw).get();
  assert.equal(booking.get("refundReservedPaise"), 0);
  const again = await json(await call(`/bookings/${ids.withdraw}/refund`, clientToken));
  assert.equal(again.body.eligibility.canRequest, true);
});

test("a non-administrator cannot decide a refund", async () => {
  const queue = await json(await call(`/studio/refunds?status=requested`, adminToken));
  assert.equal(queue.status, 200);
  const pending = queue.body.refunds.find((refund: any) => refund.bookingId === ids.paid);
  assert.ok(pending, "the accepted request must appear in the administrator queue");
  for (const token of [clientToken, foreignToken]) {
    const denied = await call(`/studio/refunds/${pending.id}/decision`, token, "POST", {
      action: "approve",
      version: pending.version,
      reason: "Forged approval from a client account",
      operationId: operation("forged"),
    });
    assert.equal(denied.status, 403);
  }
  const stillRequested = await getFirebaseAdminServices().db.doc("refundRequests/" + pending.id).get();
  assert.equal(stillRequested.get("status"), "requested");
});

test("administrator decisions follow the state machine, are versioned and replay safely", async () => {
  const { db } = getFirebaseAdminServices();
  const requested = await json(await call(`/bookings/${ids.flow}/refunds`, clientToken, "POST", {
    amountPaise: 810,
    reason: "Plans changed well before the appointment",
    operationId: operation("flow-request"),
  }, true));
  assert.equal(requested.status, 201);
  const refund = await db.doc("refundRequests/" + requested.body.refundId).get();
  const startVersion = Number(refund.get("version"));

  const skipped = await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
    action: "complete",
    version: startVersion,
    reason: "Trying to complete before approval",
    providerRefundId: "cf_rf_skip",
    operationId: operation("skip"),
  });
  assert.equal(skipped.status, 409);

  const approve = {
    action: "approve",
    version: startVersion,
    reason: "Verified against the refund policy",
    operationId: operation("approve"),
  };
  const approved = await json(await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", approve, true));
  assert.equal(approved.status, 200);
  assert.equal(approved.body.status, "approved");
  const replay = await json(await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", approve, true));
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replay, true);
  assert.equal(replay.body.replay === true && approved.body.replay === false, true);

  const stale = await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
    action: "reject",
    version: startVersion,
    reason: "Stale version rejection attempt",
    operationId: operation("stale"),
  });
  assert.equal(stale.status, 409);

  const dispatch = await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
    action: "dispatch",
    version: startVersion + 1,
    reason: "Send the approved refund to the provider",
    operationId: operation("dispatch"),
  });
  assert.equal(dispatch.status, 503, "the payment gateway is deliberately not enabled in this build");

  const missingReference = await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
    action: "complete",
    version: startVersion + 1,
    reason: "Recording a refund without provider evidence",
    operationId: operation("noref"),
  });
  assert.equal(missingReference.status, 400);

  const completed = await json(await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
    action: "complete",
    version: startVersion + 1,
    reason: "Provider confirmed refund cf_rf_" + tag,
    providerRefundId: "cf_rf_" + tag,
    operationId: operation("complete"),
  }, true));
  assert.equal(completed.status, 200);
  assert.equal(completed.body.status, "completed");

  const booking = await db.doc("bookings/" + ids.flow).get();
  assert.equal(booking.get("refundedPaise"), 810);
  assert.equal(booking.get("refundReservedPaise"), 0);

  const event = await db.collection("refundEvents").where("refundId", "==", refund.id).get();
  assert.ok(event.docs.some((doc) => doc.get("action") === "requested"));
  assert.ok(event.docs.some((doc) => doc.get("toStatus") === "completed"));

  // The rest of the captured amount stays available under the policy band.
  const remainingView = await json(await call(`/bookings/${ids.flow}/refund`, clientToken));
  assert.equal(remainingView.body.eligibility.refundablePaise, 90);
  assert.equal(remainingView.body.eligibility.policyRefundPaise, 90);
  assert.equal(remainingView.body.eligibility.canRequest, true);
});

test("a completed refund makes the booking show as refunded once fully returned", async () => {
  const { db } = getFirebaseAdminServices();
  const bookingId = ids.full;

  const complete = async (amount: number, suffix: string) => {
    const created = await json(await call(`/bookings/${bookingId}/refunds`, clientToken, "POST", {
      amountPaise: amount,
      reason: "Full refund walkthrough " + suffix,
      operationId: operation("full-" + suffix),
    }, true));
    assert.equal(created.status, 201);
    const refund = await db.doc("refundRequests/" + created.body.refundId).get();
    const approved = await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
      action: "approve",
      version: refund.get("version"),
      reason: "Approved refund " + suffix,
      operationId: operation("full-approve-" + suffix),
    }, true);
    assert.equal(approved.status, 200);
    const finished = await call(`/studio/refunds/${refund.id}/decision`, adminToken, "POST", {
      action: "complete",
      version: Number(refund.get("version")) + 1,
      reason: "Provider confirmed refund " + suffix,
      providerRefundId: "cf_rf_" + suffix + "_" + tag,
      operationId: operation("full-complete-" + suffix),
    }, true);
    assert.equal(finished.status, 200);
  };

  await complete(810, "a");
  let booking = await db.doc("bookings/" + bookingId).get();
  assert.equal(booking.get("paymentStatus"), "paid");

  await complete(90, "b");
  booking = await db.doc("bookings/" + bookingId).get();
  assert.equal(booking.get("paymentStatus"), "refunded");
  assert.equal(booking.get("refundedPaise"), 900);
  const view = await json(await call(`/bookings/${bookingId}/refund`, clientToken));
  assert.equal(view.body.eligibility.refundablePaise, 0);
  assert.equal(view.body.eligibility.canRequest, false);
});
