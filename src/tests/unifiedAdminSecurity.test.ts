/** Red-team regressions. Synthetic identities and loopback emulators only. */
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { createApp } from "../server/app";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";
import {
  readAdminResource,
  writeAdminResource,
} from "../server/adminResources";
import { removeAdminAffiliate } from "../server/adminAffiliate";
import { DEMO_SETTINGS, DEMO_SERVICES } from "../services/demoData";

let server: Server, base: string, token: string;
const uid = "security-emulator-admin";
const project = "demo-purvaphalguni";
before(async () => {
  for (const name of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST"])
    assert.match(process.env[name] || "", /^(127\.0\.0\.1|localhost):\d+$/);
  process.env.FIREBASE_PROJECT_ID = project;
  process.env.STUDIO_BACKEND_ENABLED = "true";
  const { db, auth } = getFirebaseAdminServices();
  await auth.createUser({
    uid,
    email: "security-admin@example.test",
    password: "SyntheticAudit2026!",
  });
  await db.doc("admins/" + uid).set({ activeStatus: "active" });
  await db
    .doc("users/" + uid)
    .set({
      id: uid,
      role: "admin",
      name: "Synthetic administrator",
      email: "security-admin@example.test",
      consentGiven: false,
      activeStatus: "active",
    });
  const customToken = await auth.createCustomToken(uid);
  const response = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    },
  );
  token = ((await response.json()) as any).idToken;
  assert.ok(token);
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  assert.equal(
    (await request("/api/studio/session")).status,
    200,
    "Synthetic administrator fixture must be valid before red-team checks.",
  );
});
after(async () => {
  if (server)
    await new Promise<void>((resolve) => server.close(() => resolve()));
});
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  bearer: string | undefined = token,
) {
  return fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
test("malformed administrator membership and profile statuses fail closed", async () => {
  const { db } = getFirebaseAdminServices();
  try {
    for (const path of ["admins/", "users/"])
      for (const activeStatus of [false, null, "disabled", "", 0]) {
        await db.doc(path + uid).update({ activeStatus });
        assert.equal(
          (await request("/api/studio/session")).status,
          403,
          `${path}: ${JSON.stringify(activeStatus)}`,
        );
        await db.doc(path + uid).update({ activeStatus: "active" });
      }
  } finally {
    await db.doc("admins/" + uid).update({ activeStatus: "active" });
    await db.doc("users/" + uid).update({ activeStatus: "active" });
  }
});
test("transactional administration refuses an administrator deactivated after request authorization", async () => {
  const { db } = getFirebaseAdminServices();
  const initial = await readAdminResource(db, "settings");
  await db.doc("admins/" + uid).update({ activeStatus: "deactivated" });
  try {
    await assert.rejects(
      writeAdminResource(db, uid, "settings", {
        version: initial.version,
        value: { ...initial.value, brandName: "Must not commit" },
      }),
      (error: any) => error.status === 403,
    );
    assert.equal(
      (await readAdminResource(db, "settings")).version,
      initial.version,
    );
  } finally {
    await db.doc("admins/" + uid).update({ activeStatus: "active" });
  }
});
test("public projection never exposes unexpected private metadata and publication rejects unknown service fields", async () => {
  const { db } = getFirebaseAdminServices();
  const canary = "PRIVATE_AUDIT_CANARY";
  try {
    await db
      .doc("administration/services")
      .set({
        value: DEMO_SERVICES.map((s) => ({ ...s, internalMemo: canary })),
      });
    await db
      .doc("administration/settings")
      .set({ value: { ...DEMO_SETTINGS, internalMemo: canary } });
    for (const path of [
      "/api/administration-public",
      "/api/services",
      "/api/settings",
    ]) {
      const response = await request(path);
      assert.equal(response.status, 200);
      assert.doesNotMatch(await response.text(), /PRIVATE_AUDIT_CANARY/);
    }
  } finally {
    await db.doc("administration/services").delete();
    await db.doc("administration/settings").delete();
  }
  const state = await readAdminResource(db, "services");
  assert.equal(
    (
      await request("/api/studio/administration/services", "PUT", {
        version: state.version,
        value: state.value.map((s: any) => ({ ...s, internalMemo: canary })),
      })
    ).status,
    400,
  );
});
test("practitioner transfer cannot rewrite a reserved slot owned by a different booking", async () => {
  const { db } = getFirebaseAdminServices();
  await db
    .doc("users/security-source")
    .set({ role: "affiliate", activeStatus: "active" });
  await db
    .doc("users/security-target")
    .set({ role: "affiliate", activeStatus: "active" });
  await db
    .doc("bookings/security-transfer")
    .set({
      affiliateId: "security-source",
      status: "confirmed",
      slotId: "security-victim-slot",
      version: 1,
      appointmentStartAt: "2099-01-01T10:00:00.000Z",
      appointmentEndAt: "2099-01-01T10:40:00.000Z",
      paymentStatus: "paid",
    });
  await db
    .doc("bookingSlots/security-victim-slot")
    .set({
      bookingId: "another-booking",
      practitionerId: "another-practitioner",
    });
  await assert.rejects(
    removeAdminAffiliate(db, uid, "security-source", {
      reason: "Reviewed transfer",
      targetId: "security-target",
    }),
    (error: any) => error.status === 409,
  );
  assert.equal(
    (await db.doc("bookingSlots/security-victim-slot").get()).get(
      "practitionerId",
    ),
    "another-practitioner",
  );
  assert.equal(
    (await db.doc("users/security-source").get()).get("activeStatus"),
    "active",
  );
});

test("disabled membership, disabled Firebase user, expired token and wrong audience are rejected", async () => {
  const { db, auth } = getFirebaseAdminServices();
  try {
    await db.doc("admins/" + uid).update({ enabled: false });
    assert.equal((await request("/api/studio/session")).status, 403);
    await db.doc("admins/" + uid).update({ enabled: true });
    await auth.updateUser(uid, { disabled: true });
    assert.equal((await request("/api/studio/session")).status, 401);
    await auth.updateUser(uid, { disabled: false });
    const parts = token.split(".");
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    for (const patch of [{ exp: 1, iat: 0 }, { aud: "demo-wrong-audience" }]) {
      const altered = [
        parts[0],
        Buffer.from(JSON.stringify({ ...claims, ...patch })).toString(
          "base64url",
        ),
        parts[2],
      ].join(".");
      assert.equal(
        (await request("/api/studio/session", "GET", undefined, altered))
          .status,
        401,
      );
    }
  } finally {
    await auth.updateUser(uid, { disabled: false });
    await db.doc("admins/" + uid).update({ enabled: true });
  }
});
test("every administrator API authenticates before validation and rejects forged roles", async () => {
  const { auth, db } = getFirebaseAdminServices();
  const client = "security-no-membership";
  await auth.createUser({ uid: client });
  await db
    .doc("users/" + client)
    .set({ id: client, role: "admin", activeStatus: "active" });
  const custom = await auth.createCustomToken(client);
  const signin = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    },
  );
  const clientToken = ((await signin.json()) as any).idToken;
  const endpoints: [string, string][] = [
    ["GET", "/session"],
    ["GET", "/administration"],
    ["GET", "/templates"],
    ["PUT", "/templates/request_received"],
    ["PATCH", "/notifications/notice/read"],
    ["POST", "/administration/events"],
    ["POST", "/administration/affiliates/source/remove"],
    ["GET", "/slots"],
    ["POST", "/slots"],
    ["GET", "/bookings/booking/payment-review"],
    ["POST", "/bookings/booking/actions"],
    ["POST", "/bookings/booking/manual-upi"],
    ["POST", "/bookings/booking/confirm"],
  ];
  for (const key of [
    "settings",
    "services",
    "users",
    "reviews",
    "knowledge_notes",
    "documents",
    "research_study",
    "research_participants",
    "audit_logs",
    "bulletins",
    "payouts",
  ])
    endpoints.push(["PUT", "/administration/" + key]);
  for (const [method, path] of endpoints) {
    for (const [bearer, status] of [
      ["", 401],
      [clientToken, 403],
    ] as const) {
      const response = await request(
        "/api/studio" + path,
        method,
        method === "GET" ? undefined : { role: "admin", uid },
        bearer,
      );
      assert.equal(response.status, status, method + " " + path);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
  }
  for (const key of ["bookings", "bankTransactions", "manualPaymentClaims"])
    assert.equal(
      (
        await request("/api/studio/administration/" + key, "PUT", {
          version: "forged",
          value: {
            paymentStatus: "paid",
            paymentVerification: { method: "manual_upi_reconciled" },
          },
        })
      ).status,
      404,
    );
  assert.equal(
    (
      await request("/api/studio/bookings/booking/actions", "POST", {
        action: ["cancel"],
        version: 1,
        reason: "Forged type",
        operationId: "security-type-operation",
      })
    ).status,
    400,
  );
});
test("live backend rejects prototype login, registration and preexisting legacy sessions", async () => {
  const { ServerSessionStore } = await import("../server/sessionStore");
  const { PracticeStore } = await import("../services/store");
  const user = {
    id: "security-legacy",
    email: "legacy@example.test",
    name: "Synthetic legacy",
    role: "admin" as const,
    consentGiven: false,
  };
  PracticeStore.saveUsers([user]);
  const legacy = ServerSessionStore.createSession(user);
  assert.equal(
    (await request("/api/auth/me", "GET", undefined, legacy.token)).status,
    401,
  );
  assert.equal(
    (
      await request("/api/auth/login", "POST", {
        email: user.email,
        password: "SyntheticOnly!",
      })
    ).status,
    410,
  );
  assert.equal(
    (
      await request("/api/auth/register-client", "POST", {
        email: "fake@example.test",
        password: "SyntheticOnly!",
      })
    ).status,
    410,
  );
});
test("HTTP limits return 429 and Retry-After without trusting forwarded addresses", async () => {
  const limited = createApp({ rateLimits: { write: 2, ip: 10 } });
  let http: Server;
  await new Promise<void>((resolve) => {
    http = limited.listen(0, "127.0.0.1", resolve);
  });
  const url = `http://127.0.0.1:${(http!.address() as any).port}/api/studio/notifications/missing/read`;
  try {
    for (let i = 0; i < 3; i++) {
      const response = await fetch(url, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-Forwarded-For": `192.0.2.${i}`,
        },
        body: JSON.stringify({ read: true }),
      });
      assert.equal(response.status, i < 2 ? 404 : 429);
      if (i === 2) assert.ok(Number(response.headers.get("retry-after")) > 0);
    }
  } finally {
    await new Promise<void>((resolve) => http!.close(() => resolve()));
  }
});

test("revocation between HTTP verification and a template transaction prevents commit", async () => {
  const { db } = getFirebaseAdminServices();
  const before = await db.doc("studioTemplates/request_received").get();
  const version = before.exists ? before.get("version") : 0;
  const original = db.runTransaction;
  (db as any).runTransaction = async function (
    callback: any,
    ...options: any[]
  ) {
    (db as any).runTransaction = original;
    await db.doc("admins/" + uid).update({ activeStatus: "deactivated" });
    return (original as any).call(db, callback, ...options);
  };
  try {
    assert.equal(
      (
        await request("/api/studio/templates/request_received", "PUT", {
          version,
          body: "Revoked mutation must not publish",
        })
      ).status,
      403,
    );
    const after = await db.doc("studioTemplates/request_received").get();
    assert.equal(after.exists, before.exists);
    if (after.exists) assert.deepEqual(after.data(), before.data());
  } finally {
    (db as any).runTransaction = original;
    await db.doc("admins/" + uid).update({ activeStatus: "active" });
  }
});
test("all payment, booking, availability and transfer transactions enforce current actor membership", async () => {
  const { db } = getFirebaseAdminServices();
  const { manualPaymentAction } = await import(
    "../server/manualReconciliation"
  );
  const { confirmBooking, publishSlot } = await import(
    "../server/bookingConfirmation"
  );
  const { manageBooking } = await import("../server/bookingManagement");
  await db.doc("admins/" + uid).update({ activeStatus: "suspended" });
  const operationId = "security-revocation-operation";
  try {
    for (const execute of [
      () =>
        manualPaymentAction(db, uid, "absent", {
          action: "record",
          version: 1,
          operationId,
          reference: "SECURITY123456",
          amount: "499.00",
          paymentDate: "2026-01-01",
          notes: "Synthetic record",
        }),
      () =>
        confirmBooking(db, uid, "absent", {
          version: 1,
          operationId,
          slotId: "slot",
          notes: "Synthetic confirmation",
        }),
      () =>
        publishSlot(db, uid, {
          operationId,
          practitionerId: "practitioner",
          serviceId: "service-c",
          startAt: "2099-01-01T10:00:00.000Z",
          endAt: "2099-01-01T10:30:00.000Z",
          timezone: "Etc/UTC",
        }),
      () =>
        manageBooking(db, uid, "absent", {
          action: "review",
          version: 1,
          operationId,
          reason: "Synthetic review",
        }),
      () =>
        removeAdminAffiliate(db, uid, "absent", {
          reason: "Synthetic transfer",
        }),
    ])
      await assert.rejects(execute, (error: any) => error.status === 403);
  } finally {
    await db.doc("admins/" + uid).update({ activeStatus: "active" });
  }
});
test("pre-authentication IP budget ignores spoofed forwarded addresses", async () => {
  let http: Server;
  await new Promise<void>((resolve) => {
    http = createApp({ rateLimits: { ip: 2 } }).listen(0, "127.0.0.1", resolve);
  });
  try {
    for (let i = 0; i < 3; i++) {
      const response = await fetch(
        `http://127.0.0.1:${(http!.address() as any).port}/api/studio/session`,
        { headers: { "X-Forwarded-For": `192.0.2.${i}` } },
      );
      assert.equal(response.status, i < 2 ? 401 : 429);
    }
  } finally {
    await new Promise<void>((resolve) => http!.close(() => resolve()));
  }
});
