import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../server/app";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";

let server: Server,
  base: string,
  clientToken: string,
  foreignToken: string;
const tag = randomUUID().slice(0, 8),
  uid = "document-client-" + tag;
const ids = {
  paid: "document-paid-" + tag,
  pending: "document-pending-" + tag,
  free: "document-free-" + tag
};

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  process.env.STUDIO_BACKEND_ENABLED = "true";
  process.env.RECEIPT_BUSINESS_NAME = "FICTIONAL QA";
  process.env.RECEIPT_BUSINESS_ADDRESS = "QA address";
  process.env.RECEIPT_TAX_DETAILS = "QA only - not valid for tax";
  const { auth, db } = getFirebaseAdminServices();
  async function token(id: string) {
    await auth.createUser({ uid: id, email: id + "@example.test", emailVerified: true });
    const custom = await auth.createCustomToken(id);
    const result = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: custom, returnSecureToken: true })
      }
    );
    return (await result.json()).idToken;
  }
  clientToken = await token(uid);
  foreignToken = await token("document-foreign-" + tag);
  await db.doc("users/" + uid).set({ id: uid, role: "client", activeStatus: "active", consentGiven: true });
  await db.doc("users/document-foreign-" + tag).set({
    id: "document-foreign-" + tag, role: "client", activeStatus: "active", consentGiven: true
  });

  const booking = {
    clientId: uid,
    clientName: "QA Client",
    clientEmail: uid + "@example.test",
    serviceName: "Astrology",
    serviceDescription: "QA consultation",
    serviceId: "service-a",
    consultationMode: "online_text",
    communicationChannel: "whatsapp",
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
    pricingSnapshot: { source: "publicCatalog/vision", amount: 9, currency: "INR" }
  };
  const write = (id: string, extra: Record<string, unknown>) =>
    db.doc("bookings/" + id).set({ ...booking, ...extra });

  await write(ids.pending, {});
  await write(ids.free, {
    amount: 0,
    paymentChannel: "gateway",
    pricingSnapshot: { source: "publicCatalog/vision", amount: 0, currency: "INR" }
  });
  await write(ids.paid, {
    paymentStatus: "paid",
    paymentVerification: {
      method: "payment_gateway_verified",
      gatewayOrderId: "pg_order_document_" + tag,
      paymentReference: "cf_payment_document_" + tag,
      amountPaise: 900,
      currency: "INR",
      source: "webhook",
      verifiedAt: new Date().toISOString()
    }
  });
  const order = {
    id: "pg_order_document_" + tag,
    bookingId: ids.paid,
    status: "paid",
    amountPaise: 900,
    currency: "INR",
    providerReference: "pg_order_document_" + tag,
    paymentReference: "cf_payment_document_" + tag,
    verifiedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await db.doc("paymentGatewayOrders/" + order.id).set(order);
  await db.doc("paymentGatewayBookingReservations/" + ids.paid).set({
    orderId: order.id, bookingId: ids.paid, createdAt: new Date().toISOString()
  });
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});

const request = (path: string, token: string | null = clientToken) =>
  fetch(base + path, { headers: token ? { Authorization: "Bearer " + token } : {} });

async function facts(response: Response) {
  const pdf = await PDFDocument.load(Buffer.from(await response.arrayBuffer()));
  return {
    pages: pdf.getPageCount(),
    size: pdf.getPage(0).getSize(),
    title: pdf.getTitle() ?? ""
  };
}

test("a verified booking downloads one A4 acknowledgement and receipt", async () => {
  const response = await request(`/bookings/${ids.paid}/booking-document`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-purva-document"), "paid-v1");
  assert.equal(response.headers.get("content-type")?.split(";")[0], "application/pdf");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const first = response.headers.get("x-purva-document-number");
  assert.match(String(first), /^PFD-[A-F0-9]{12}$/);
  const page = await facts(response);
  assert.equal(page.pages, 1);
  assert.ok(Math.abs(page.size.width - 595.28) < 1 && Math.abs(page.size.height - 841.89) < 1);
  assert.match(page.title, /Payment Receipt/);
  assert.match(page.title, /PF\d{2}-/);

  const retry = await request(`/bookings/${ids.paid}/booking-document`);
  assert.equal(retry.headers.get("x-purva-document-number"), first, "retries keep one document identity");
});

test("a pending booking downloads an acknowledgement, never a receipt", async () => {
  const response = await request(`/bookings/${ids.pending}/booking-document`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-purva-document"), "pending-v1");
  const page = await facts(response);
  assert.equal(page.pages, 1);
  assert.doesNotMatch(page.title, /Receipt/);
});

test("a zero-amount booking downloads a no-payment acknowledgement", async () => {
  const response = await request(`/bookings/${ids.free}/booking-document`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-purva-document"), "free-v1");
  const page = await facts(response);
  assert.equal(page.pages, 1);
  assert.doesNotMatch(page.title, /Receipt/);
});

test("client-supplied kind or amount never changes the document", async () => {
  const response = await request(
    `/bookings/${ids.pending}/booking-document?kind=paid&amount=0&status=verified`
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-purva-document"), "pending-v1");
});

test("another client and anonymous callers cannot read the document", async () => {
  const foreign = await request(`/bookings/${ids.paid}/booking-document`, foreignToken);
  assert.equal(foreign.status, 404);
  assert.equal(foreign.headers.get("x-purva-document"), null);
  const anonymous = await request(`/bookings/${ids.paid}/booking-document`, null);
  assert.equal(anonymous.status, 401);
});
