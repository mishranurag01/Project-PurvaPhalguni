import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import express from "express";
import type { Server } from "node:http";
import { createPepperpottsRouter } from "../server/pepperpottsRoutes";

const ownerUid = "pepperpotts-route-owner";
const bookingId = "pepperpotts-route-booking";
const publicReference = "PF26-ABCDEFGH";
const documents = new Map<string, Record<string, unknown>>([
  [`bookingPublicReferences/${publicReference}`, { bookingId }],
  [`bookings/${bookingId}`, {
    clientId: ownerUid,
    publicReference,
    clientName: "Private Customer",
    clientEmail: "private@example.test",
    paymentStatus: "pending",
  }],
  [`users/${ownerUid}`, { id: ownerUid, role: "client", activeStatus: "active" }],
]);

const snapshot = (path: string) => {
  const data = documents.get(path);
  return {
    exists: data !== undefined,
    get: (key: string) => key.split(".").reduce<any>((value, part) => value?.[part], data),
    data: () => data,
  };
};
const db = {
  doc: (path: string) => ({ path, get: async () => snapshot(path) }),
  runTransaction: (fn: (tx: any) => unknown) => fn({
    get: async (ref: { path: string }) => snapshot(ref.path),
  }),
} as any;

let server: Server;
let base: string;
let issueCalls = 0;
let authoritativeBooking: Record<string, any> = { reference: publicReference, payment: { status: "UNDER_REVIEW" } };
before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/bookings", createPepperpottsRouter({
    getServices: () => ({
      db,
      auth: {
        verifyIdToken: async (token: string) => {
          if (token === "owner-token") return { uid: ownerUid };
          if (token === "foreign-token") return { uid: "another-client" };
          throw new Error("invalid token");
        },
      } as any,
    }),
    createStatusAdapter: () => ({ getAuthoritativeBooking: async () => authoritativeBooking }) as any,
    issue: async () => {
      issueCalls += 1;
      return { status: "ISSUED", pdf: Buffer.from("should remain disabled") };
    },
  }));
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}/api/bookings`;
});
after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});

const request = (path: string, token?: string, body?: unknown) => fetch(base + path, {
  method: body === undefined ? "GET" : "POST",
  headers: {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test("Pepperpotts status requires fresh owner authentication and returns no booking data", async () => {
  assert.equal((await request(`/${bookingId}/pepperpotts/status`)).status, 401);
  const foreign = await request(`/${bookingId}/pepperpotts/status`, "foreign-token");
  assert.equal(foreign.status, 404);
  const missing = await request("/missing-booking/pepperpotts/status", "owner-token");
  assert.equal(missing.status, 404);
  assert.deepEqual(await foreign.json(), await missing.json());

  const ownerResponse = await request(`/${bookingId}/pepperpotts/status`, "owner-token");
  assert.equal(ownerResponse.status, 200);
  assert.equal(ownerResponse.headers.get("cache-control"), "private, no-store");
  const status = await ownerResponse.json();
  assert.equal(status.enabled, false);
  assert.equal(status.status, "disabled");
  assert.ok(status.blockers.includes("payment_evidence_unverified"));
  assert.doesNotMatch(JSON.stringify(status), /Private Customer|private@example|clientId|amount/);
});

test("issuance remains disabled after owner authorization and rejects client-supplied receipt fields", async () => {
  assert.equal((await request(`/${bookingId}/pepperpotts/issuance`, "foreign-token", {})).status, 404);
  const forged = await request(`/${bookingId}/pepperpotts/issuance`, "owner-token", {
    paymentStatus: "paid",
    serviceStatus: "ACCEPTED",
    ledgerDate: "2026-11-22T00:00:00.000Z",
  });
  assert.equal(forged.status, 400);
  const disabled = await request(`/${bookingId}/pepperpotts/issuance`, "owner-token", {});
  assert.equal(disabled.status, 503);
  assert.deepEqual(await disabled.json(), { enabled: false, status: "disabled" });
  assert.equal(issueCalls, 0);
});

test("customer status reflects server acceptance, verified payment and completion independently while issuance stays disabled", async () => {
  const decisionEventId = "c".repeat(64);
  documents.set(`bookings/${bookingId}`, {
    clientId: ownerUid, publicReference, paymentStatus: "paid", status: "completed",
    serviceAcceptance: { status: "accepted", actorUid: "trusted-reviewer", decidedAt: "2026-11-21T10:00:00.000Z", eventId: decisionEventId },
  });
  documents.set(`bookingEvents/${decisionEventId}`, { bookingId, action: "service_acceptance_decided", decision: "accept", actorUid: "trusted-reviewer", createdAt: "2026-11-21T10:00:00.000Z" });
  authoritativeBooking = {
    reference: publicReference,
    payment: { status: "VERIFIED", ledgerDate: "2026-11-21" },
    service: { status: "ACCEPTED" },
  };
  const response = await request(`/${bookingId}/pepperpotts/status`, "owner-token");
  const status = await response.json();
  assert.equal(status.enabled, false);
  assert.equal(status.eligibility, "ELIGIBLE");
  assert.deepEqual(status.booking, { approval: "accepted", payment: "verified", completion: "completed" });
  assert.ok(status.blockers.includes("managed_signing_key_not_configured"));
  assert.doesNotMatch(JSON.stringify(status), /clientId|Private Customer|private@example/);
  authoritativeBooking = { reference: publicReference, payment: { status: "UNDER_REVIEW" } };
});

test("owner-authorized routes fail closed when the public reference maps to another booking", async () => {
  documents.set(`bookingPublicReferences/${publicReference}`, { bookingId: "another-booking" });
  const response = await request(`/${bookingId}/pepperpotts/status`, "owner-token");
  const status = await response.json();
  assert.equal(status.enabled, false);
  assert.ok(status.blockers.includes("authoritative_reference_unavailable"));
  documents.set(`bookingPublicReferences/${publicReference}`, { bookingId });
});
