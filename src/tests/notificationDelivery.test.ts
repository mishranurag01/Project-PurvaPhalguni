import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { validDevice } from "../server/notificationDevices";
import {
  expiredToken,
  deliverNotification,
} from "../server/notificationDelivery";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";

test("device input rejects arbitrary privileged fields and malformed tokens", () => {
  assert.ok(validDevice({ token: "a".repeat(32), enabled: true }));
  for (const input of [
    { token: "x", enabled: true },
    { token: "a".repeat(32), enabled: true, uid: "victim" },
    { token: "https://host", enabled: true },
  ])
    assert.equal(validDevice(input), false);
  assert.equal(
    expiredToken({ code: "messaging/registration-token-not-registered" }),
    true,
  );
  assert.equal(expiredToken({ code: "messaging/internal-error" }), false);
});
test("background push is generic, foreground is suppressed, clicks are constrained", async () => {
  const handlers: any = {};
  const shown: any[] = [];
  const opened: string[] = [];
  let windows: any[] = [];
  const self = {
    addEventListener: (k: string, v: any) => (handlers[k] = v),
    location: { origin: "https://studio.example" },
    registration: { showNotification: async (...a: any[]) => shown.push(a) },
    clients: {
      matchAll: async () => windows,
      openWindow: async (url: string) => opened.push(url),
    },
  };
  const source = readFileSync("studio/public/sw.js", "utf8").replace(
    /^import .*;\n/gm,
    "",
  );
  vm.runInNewContext(source, { self, URL });
  async function push(data: any) {
    let pending: Promise<any> = Promise.resolve();
    handlers.push({
      data: { json: () => data },
      waitUntil: (p: Promise<any>) => (pending = p),
    });
    await pending;
  }
  await push({ data: { eventId: "event-1", body: "PRIVATE" } });
  assert.equal(shown.length, 1);
  assert.ok(!JSON.stringify(shown).includes("PRIVATE"));
  windows = [{ visibilityState: "visible" }];
  await push({ data: { eventId: "event-1" } });
  assert.equal(shown.length, 1);
  await push({ data: { eventId: "../invalid" } });
  assert.equal(shown.length, 1);
  windows = [];
  let pending: Promise<any> = Promise.resolve();
  handlers.notificationclick({
    notification: { close() {}, data: { url: "https://evil.example" } },
    waitUntil: (p: Promise<any>) => (pending = p),
  });
  await pending;
  assert.deepEqual(opened, ["https://studio.example/#/notifications"]);
});
test("emulator: duplicate delivery, expired cleanup, fallback and revocation", async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  const { db } = getFirebaseAdminServices();
  const uid = "phase5-delivery";
  await db.doc("admins/" + uid).set({});
  await db.doc("notificationPreferences/" + uid).set({ emailEnabled: true });
  await db.doc("notificationDevices/phase5-device").set({
    uid,
    enabled: true,
    token: "synthetic",
    updatedAt: new Date().toISOString(),
  });
  const eventId = "phase5-" + Date.now();
  await db
    .doc("adminNotifications/" + eventId)
    .set({ createdAt: new Date().toISOString() });
  let pushes = 0,
    emails = 0;
  const providers = {
    push: async () => {
      pushes++;
      throw Object.assign(new Error("expired"), {
        code: "messaging/registration-token-not-registered",
      });
    },
    email: async () => {
      emails++;
    },
  };
  await deliverNotification(db, eventId, uid, providers);
  await deliverNotification(db, eventId, uid, providers);
  assert.equal(pushes, 1);
  assert.equal(emails, 1);
  assert.equal(
    (await db.doc("notificationDevices/phase5-device").get()).exists,
    false,
  );
  await db.doc("admins/" + uid).delete();
  await assert.rejects(
    deliverNotification(db, eventId + "-revoked", uid, providers),
  );
  assert.equal(emails, 1);
});

test("explicit permission flow: denied, granted registration and registration failure cleanup", async () => {
  const { requestPushRegistration } = await import(
    "../shared/notificationPermission"
  );
  let tokens = 0,
    registrations = 0,
    removed = 0;
  const deps = {
    permission: async () => "denied",
    token: async () => {
      tokens++;
      return "synthetic";
    },
    register: async (token: string) => {
      assert.equal(token, "synthetic");
      registrations++;
    },
    remove: async () => {
      removed++;
    },
  };
  await assert.rejects(requestPushRegistration(deps), /denied/);
  assert.equal(tokens, 0);
  deps.permission = async () => "granted";
  assert.equal(await requestPushRegistration(deps), "synthetic");
  assert.equal(registrations, 1);
  deps.register = async () => {
    throw new Error("offline");
  };
  await assert.rejects(requestPushRegistration(deps), /offline/);
  assert.equal(removed, 1);
});

test("sign-out attempts local subscription deletion even when backend removal fails", async () => {
  const { removePushRegistration } = await import(
    "../shared/notificationPermission"
  );
  let deleted = 0;
  await assert.rejects(
    removePushRegistration({
      unregister: async () => {
        throw new Error("revoked or offline");
      },
      remove: async () => {
        deleted++;
      },
    }),
  );
  assert.equal(deleted, 1);
});
