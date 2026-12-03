/**
 * Firestore REST client: service-account signing, token reuse, transactional
 * reads, field-mask updates and retry on a concurrent write conflict.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateKeyPairSync,
  verify as nodeVerify,
  type KeyObject,
} from "node:crypto";
import { FirestoreRest } from "../../deploy/payments/firestore";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

interface Call {
  url: URL;
  init: RequestInit;
}

function bookingDocument() {
  return {
    name: `projects/test-project/databases/(default)/documents/bookings/booking-1`,
    updateTime: "2025-12-31T23:59:00.000000Z",
    fields: {
      amount: { integerValue: "499" },
      currency: { stringValue: "INR" },
      paymentStatus: { stringValue: "pending" },
      tags: { arrayValue: { values: [{ stringValue: "a" }] } },
      pricingSnapshot: {
        mapValue: { fields: { amount: { integerValue: "499" } } },
      },
    },
  };
}

function fakeFirestore(options: { conflictOnce?: boolean } = {}) {
  const calls: Call[] = [];
  let tokenCalls = 0;
  let commits = 0;
  let begin = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.hostname === "oauth2.googleapis.com") {
      tokenCalls += 1;
      const assertion = new URLSearchParams(String(init.body)).get("assertion")!;
      const [header, claims, signature] = assertion.split(".");
      const valid = nodeVerify(
        "RSA-SHA256",
        Buffer.from(`${header}.${claims}`),
        publicKey as KeyObject,
        Buffer.from(signature, "base64url"),
      );
      assert.equal(valid, true, "service account assertion must be signed");
      const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
      assert.equal(payload.iss, "service@test-project.iam.gserviceaccount.com");
      assert.equal(payload.aud, "https://oauth2.googleapis.com/token");
      assert.equal(payload.scope, "https://www.googleapis.com/auth/datastore");
      return Response.json({ access_token: "sa-token", expires_in: 3600 });
    }
    const path = url.pathname;
    if (path.endsWith(":beginTransaction")) {
      begin += 1;
      return Response.json({ transaction: `tx-${begin}` });
    }
    if (path.endsWith(":rollback")) return Response.json({});
    if (path.endsWith(":commit")) {
      commits += 1;
      if (options.conflictOnce && commits === 1)
        return new Response("{}", { status: 409 });
      return Response.json({ commitTime: "2026-01-01T00:00:00Z" });
    }
    if (path.endsWith(":batchGet")) {
      const body = JSON.parse(String(init.body)) as {
        documents: string[];
        transaction?: string;
      };
      assert.ok(body.transaction, "a transactional read must name its transaction");
      return Response.json(
        body.documents.map((name) =>
          name.endsWith("/documents/bookings/booking-1")
            ? { found: bookingDocument(), readTime: "2025-12-31T23:59:00.000000Z" }
            : { missing: name, readTime: "2025-12-31T23:59:00.000000Z" },
        ),
      );
    }
    if (path.endsWith("/documents/bookings/booking-1")) {
      return Response.json(bookingDocument());
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  const db = new FirestoreRest({
    projectId: "test-project",
    clientEmail: "service@test-project.iam.gserviceaccount.com",
    privateKey: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    fetch: fetchImpl,
  });
  return {
    db,
    calls,
    get tokenCalls() {
      return tokenCalls;
    },
    get commits() {
      return commits;
    },
    get begins() {
      return begin;
    },
  };
}

function commitWrites(calls: Call[]) {
  const commit = calls.find((call) => call.url.pathname.endsWith(":commit"));
  const body = JSON.parse(String(commit!.init.body)) as {
    transaction: string;
    writes: any[];
  };
  return body;
}

test("reads typed Firestore values and reuses the cached token", async () => {
  const fake = fakeFirestore();
  const first = await fake.db.get("bookings/booking-1");
  const second = await fake.db.get("bookings/booking-1");
  assert.equal(first?.fields.amount, 499);
  assert.equal(first?.fields.currency, "INR");
  assert.deepEqual(first?.fields.tags, ["a"]);
  assert.deepEqual(first?.fields.pricingSnapshot, { amount: 499 });
  assert.equal(second?.updateTime, "2025-12-31T23:59:00.000000Z");
  assert.equal(fake.tokenCalls, 1, "service-account token is cached");
  const reads = fake.calls.filter((call) =>
    call.url.pathname.includes("/documents/"),
  );
  for (const read of reads)
    assert.equal(
      (read.init.headers as Record<string, string>).authorization,
      "Bearer sa-token",
    );
});

test("transaction writes only the named fields with an update-time precondition", async () => {
  const fake = fakeFirestore();
  const amount = await fake.db.runTransaction(async (tx) => {
    const snapshot = await tx.get("bookings/booking-1");
    tx.update(
      "bookings/booking-1",
      {
        paymentStatus: "paid",
        paymentVerification: { method: "payment_gateway_verified" },
      },
      snapshot!.updateTime,
    );
    return snapshot!.fields.amount;
  });
  assert.equal(amount, 499);
  const body = commitWrites(fake.calls);
  assert.equal(body.writes.length, 1);
  const write = body.writes[0];
  assert.equal(
    write.update.name,
    "projects/test-project/databases/(default)/documents/bookings/booking-1",
  );
  assert.deepEqual(write.updateMask.fieldPaths.sort(), [
    "paymentStatus",
    "paymentVerification",
  ]);
  assert.equal(
    write.currentDocument.updateTime,
    "2025-12-31T23:59:00.000000Z",
  );
  assert.equal(write.update.fields.amount, undefined, "unrelated fields are untouched");
});

test("creation requires the document to be absent", async () => {
  const fake = fakeFirestore();
  await fake.db.runTransaction(async (tx) => {
    tx.create("paymentGatewayOrders/pg_1", { id: "pg_1", amountPaise: 49900 });
  });
  const write = commitWrites(fake.calls).writes[0];
  assert.deepEqual(write.currentDocument, { exists: false });
  assert.deepEqual(write.updateMask.fieldPaths.sort(), ["amountPaise", "id"]);
});

test("a concurrent write conflict retries the transaction", async () => {
  const fake = fakeFirestore({ conflictOnce: true });
  const result = await fake.db.runTransaction(async (tx) => {
    const snapshot = await tx.get("bookings/booking-1");
    tx.update(
      "bookings/booking-1",
      { note: `attempt-${fake.begins}` },
      snapshot!.updateTime,
    );
    return fake.begins;
  });
  assert.equal(result, 2);
  assert.equal(fake.begins, 2);
  assert.equal(fake.commits, 2);
  const rollbacks = fake.calls.filter((call) =>
    call.url.pathname.endsWith(":rollback"),
  );
  assert.equal(rollbacks.length, 1, "a conflicted transaction is rolled back");
});
