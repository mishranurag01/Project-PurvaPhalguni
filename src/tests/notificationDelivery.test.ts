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
  const { displayPushOnce } = await import(
    "../../studio/public/push-policy.js"
  );
  const seen = new Set<string>();
  const receipts = {
    enabled: async () => true,
    claim: async (id: string) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    },
    release: async (id: string) => {
      seen.delete(id);
    },
  };
  vm.runInNewContext(source, {
    self,
    URL,
    displayPushOnce: (id: string, show: () => Promise<void>) =>
      displayPushOnce(id, show, receipts),
  });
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
test("emulator: duplicate delivery, expired cleanup, disabled email boundary and revocation", async () => {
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
  assert.equal(emails, 0);
  assert.equal(
    (await db.doc("notificationDevices/phase5-device").get()).exists,
    false,
  );
  await db.doc("admins/" + uid).delete();
  await assert.rejects(
    deliverNotification(db, eventId + "-revoked", uid, providers),
  );
  assert.equal(emails, 0);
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

test("renewal never prompts, refreshes granted tokens and respects disable/permission revocation", async () => {
  const { renewPushRegistration } = await import(
    "../shared/notificationPermission"
  );
  let enabled = true,
    permission = "granted",
    tokens = 0,
    registered = 0,
    removed = 0;
  const deps = {
    permission: () => permission,
    enabled: async () => enabled,
    token: async () => {
      tokens++;
      return "new-token";
    },
    register: async (token: string) => {
      assert.equal(token, "new-token");
      registered++;
    },
    remove: async () => {
      removed++;
    },
  };
  assert.equal(await renewPushRegistration(deps), true);
  assert.equal(registered, 1);
  enabled = false;
  assert.equal(await renewPushRegistration(deps), false);
  assert.equal(tokens, 1);
  enabled = true;
  permission = "denied";
  assert.equal(await renewPushRegistration(deps), false);
  assert.equal(tokens, 1);
  assert.equal(removed, 2);
});

test("persisted display dedup suppresses retries and releases failed display claims", async () => {
  const { displayPushOnce } = await import(
    "../../studio/public/push-policy.js"
  );
  const ids = new Set<string>();
  let enabled = true,
    shows = 0;
  const receipts = {
    enabled: async () => enabled,
    claim: async (id: string) => {
      if (ids.has(id)) return false;
      ids.add(id);
      return true;
    },
    release: async (id: string) => {
      ids.delete(id);
    },
  };
  const show = async () => {
    shows++;
  };
  await Promise.all([
    displayPushOnce("one", show, receipts),
    displayPushOnce("one", show, receipts),
  ]);
  assert.equal(shows, 1);
  await assert.rejects(
    displayPushOnce(
      "two",
      async () => {
        throw new Error("denied");
      },
      receipts,
    ),
  );
  assert.equal(ids.has("two"), false);
  enabled = false;
  assert.equal(await displayPushOnce("three", show, receipts), false);
  assert.equal(shows, 1);
});

async function fixture(suffix: string, count = 1) {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  const { db } = getFirebaseAdminServices();
  const uid = "phase5-" + suffix;
  const eventId = "phase5-event-" + suffix;
  const now = Date.now();
  await db.doc("admins/" + uid).set({ enabled: true });
  for (let i = 0; i < count; i++)
    await db.doc("notificationDevices/" + uid + "-" + i).set({
      uid,
      enabled: true,
      token: "synthetic-" + i,
      createdAt: new Date(now - 1000).toISOString(),
      updatedAt: new Date(now - 1000).toISOString(),
    });
  await db
    .doc("adminNotifications/" + eventId)
    .set({ kind: "admin_alert", createdAt: new Date(now - 500).toISOString() });
  return { db, uid, eventId, now };
}

test("durable retries preserve accepted devices, honor backoff and never claim confirmed display", async () => {
  const { enqueueAdminNotification, processDelivery, deliveryId, retryDelay } =
    await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("retry", 2);
  assert.equal(await enqueueAdminNotification(db, eventId, uid, now), 2);
  assert.equal(await enqueueAdminNotification(db, eventId, uid, now), 0);
  const calls: string[] = [];
  let fail = true;
  const providers = {
    push: async (token: string) => {
      calls.push(token);
      if (token === "synthetic-1" && fail)
        throw { code: "messaging/server-unavailable", retryAfter: 120 };
      return "provider-message-id";
    },
  };
  const first = deliveryId(eventId, uid, uid + "-0"),
    second = deliveryId(eventId, uid, uid + "-1");
  await Promise.all([
    processDelivery(db, first, providers, now),
    processDelivery(db, first, providers, now),
  ]);
  assert.equal(calls.length, 1);
  await processDelivery(db, second, providers, now);
  const retry = await db.doc("notificationDeliveries/" + second).get();
  assert.equal(retry.get("state"), "retry_wait");
  assert.ok(retry.get("nextAttemptAt") >= now + 120000);
  assert.equal(await processDelivery(db, second, providers, now + 1), false);
  fail = false;
  await processDelivery(db, second, providers, retry.get("nextAttemptAt"));
  assert.equal(
    (await db.doc("notificationDeliveries/" + first).get()).get("attempts"),
    1,
  );
  const accepted = await db.doc("notificationDeliveries/" + second).get();
  assert.equal(accepted.get("state"), "provider_accepted");
  assert.equal(accepted.get("displayStatus"), "unconfirmed");
  assert.equal(accepted.get("nextAttemptAt"), undefined);
  assert.equal(
    retryDelay(1, { retryAfter: 300 }, () => 0),
    300000,
  );
});

test("lease recovery fences late workers and permanent/exhausted failures become diagnosable dead letters", async () => {
  const {
    enqueueAdminNotification,
    processDelivery,
    deliveryId,
    DELIVERY_LEASE_MS,
    MAX_ATTEMPTS,
  } = await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("recovery");
  await enqueueAdminNotification(db, eventId, uid, now);
  const id = deliveryId(eventId, uid, uid + "-0");
  let release: (value: string) => void = () => {};
  let started: () => void = () => {};
  const sending = new Promise<void>((r) => (started = r));
  const old = processDelivery(
    db,
    id,
    {
      push: async () => {
        started();
        return new Promise<string>((r) => (release = r));
      },
    },
    now,
  );
  await sending;
  assert.equal(
    await processDelivery(
      db,
      id,
      {
        push: async () => {
          throw new Error("must not run");
        },
      },
      now + 1,
    ),
    false,
  );
  await processDelivery(
    db,
    id,
    { push: async () => "recovered" },
    now + DELIVERY_LEASE_MS + 1,
  );
  release("late-old-worker");
  await old;
  assert.equal(
    (await db.doc("notificationDeliveries/" + id).get()).get(
      "providerMessageId",
    ),
    "recovered",
  );
  assert.equal(
    (await db.doc("notificationDeliveryAudits/" + id + "-0-2").get()).get(
      "recovery",
    ),
    true,
  );
  await db.doc("notificationDeliveries/" + id).update({
    state: "pending",
    nextAttemptAt: now,
    attempts: MAX_ATTEMPTS - 1,
  });
  await processDelivery(
    db,
    id,
    {
      push: async () => {
        throw { code: "messaging/internal-error", message: "PRIVATE TOKEN" };
      },
    },
    now,
  );
  const dead = await db.doc("notificationDeliveries/" + id).get();
  assert.equal(dead.get("state"), "dead_letter");
  assert.equal(dead.get("nextAttemptAt"), undefined);
  assert.ok(!JSON.stringify(dead.data()).includes("PRIVATE TOKEN"));
});

test("invalid-token failures cannot remove a concurrently renewed token; revoked/stale devices are cleaned without new events", async () => {
  const {
    enqueueAdminNotification,
    processDelivery,
    deliveryId,
    cleanupDevicePage,
  } = await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("renew-race");
  await enqueueAdminNotification(db, eventId, uid, now);
  const device = db.doc("notificationDevices/" + uid + "-0");
  await processDelivery(
    db,
    deliveryId(eventId, uid, uid + "-0"),
    {
      push: async () => {
        await device.update({ token: "replacement-token" });
        throw { code: "messaging/registration-token-not-registered" };
      },
    },
    now,
  );
  assert.equal((await device.get()).get("token"), "replacement-token");
  await db.doc("admins/" + uid).delete();
  // Walk all maintenance pages, including legacy fixtures and deleted memberships.
  for (let i = 0; i < 100; i++) await cleanupDevicePage(db, 2, now);
  assert.equal((await device.get()).exists, false);
});

test("durable fanout and queued delivery paginate, resume and discover late IDs behind the cursor", async () => {
  const { fanoutPage, drainDeliveryQueue, enqueueAdminNotification } =
    await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("pagination", 3);
  // Isolate the source namespace in a temporary emulator-only named collection via cleanup of the cursor/markers.
  await db.doc("notificationWorkerState/events-v2").delete();
  for (let i = 0; i < 6; i++)
    await db
      .doc("adminNotifications/pagination-" + i)
      .set({ createdAt: new Date(now - 500).toISOString() });
  await enqueueAdminNotification(db, eventId, uid, now);
  let sends = 0;
  const processed = await drainDeliveryQueue(
    db,
    {
      push: async () => {
        sends++;
        return "accepted";
      },
    },
    { pageSize: 1, maxPages: 100, now },
  );
  assert.ok(processed >= 3);
  assert.equal(processed, sends);
  // Each pass is bounded, and a process restart resumes admin/source cursors.
  for (let i = 0; i < 200; i++)
    await fanoutPage(db, {
      startAt: new Date(now - 2000).toISOString(),
      pageSize: 2,
      adminPageSize: 2,
    });
  assert.equal(
    (await db.doc("notificationEventProcessing/" + eventId).get()).get(
      "complete",
    ),
    true,
  );
  await db
    .doc("adminNotifications/000-late-event")
    .set({ createdAt: new Date(now + 1).toISOString() });
  for (let i = 0; i < 200; i++)
    await fanoutPage(db, {
      startAt: new Date(now - 2000).toISOString(),
      pageSize: 2,
      adminPageSize: 2,
    });
  assert.equal(
    (await db.doc("notificationEventProcessing/000-late-event").get()).get(
      "complete",
    ),
    true,
  );
});

test("read events cancel queued alerts; push budget defers without losing jobs or consuming attempts", async () => {
  const { enqueueAdminNotification, processDelivery, deliveryId } =
    await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("budget-read");
  await enqueueAdminNotification(db, eventId, uid, now);
  const id = deliveryId(eventId, uid, uid + "-0");
  await db
    .doc("notificationPushBudgets/" + uid + "-" + Math.floor(now / 60000))
    .set({ count: 60 });
  const providers = {
    push: async () => {
      throw new Error("rate limited or read alert must not send");
    },
  };
  assert.equal(await processDelivery(db, id, providers, now), false);
  const delayed = await db.doc("notificationDeliveries/" + id).get();
  assert.equal(delayed.get("state"), "rate_limited");
  assert.equal(delayed.get("attempts"), 0);
  await db.doc("adminNotifications/" + eventId).update({ readBy: [uid] });
  await processDelivery(db, id, providers, delayed.get("nextAttemptAt"));
  assert.equal(
    (await db.doc("notificationDeliveries/" + id).get()).get("state"),
    "cancelled_read",
  );
});

test("operator recovery preserves audit history and cannot replay accepted jobs or revoked memberships", async () => {
  const {
    enqueueAdminNotification,
    processDelivery,
    deliveryId,
    requeueDelivery,
  } = await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("operator");
  await enqueueAdminNotification(db, eventId, uid, now);
  const id = deliveryId(eventId, uid, uid + "-0");
  await processDelivery(
    db,
    id,
    {
      push: async () => {
        throw { code: "messaging/mismatched-credential" };
      },
    },
    now,
  );
  assert.equal(
    (await db.doc("notificationDeliveries/" + id).get()).get("state"),
    "dead_letter",
  );
  await requeueDelivery(db, id, "synthetic-operator", now + 1);
  await processDelivery(
    db,
    id,
    { push: async () => "accepted-after-fix" },
    now + 2,
  );
  assert.equal(
    (await db.doc("notificationDeliveryAudits/" + id + "-0-1").get()).get(
      "state",
    ),
    "dead_letter",
  );
  assert.equal(
    (await db.doc("notificationDeliveryAudits/" + id + "-1-1").get()).get(
      "state",
    ),
    "provider_accepted",
  );
  await assert.rejects(requeueDelivery(db, id, "synthetic-operator", now + 3));
});

test("minor backend/worker clock skew does not silently discard a trusted event", async () => {
  const { enqueueAdminNotification, deliveryId, MAX_EVENT_AGE_MS } =
    await import("../server/notificationDelivery");
  const { db, uid, eventId, now } = await fixture("clock-skew");
  await db
    .doc("adminNotifications/" + eventId)
    .update({ createdAt: new Date(now + 2000).toISOString() });
  assert.equal(await enqueueAdminNotification(db, eventId, uid, now), 1);
  assert.equal(
    (
      await db
        .doc("notificationDeliveries/" + deliveryId(eventId, uid, uid + "-0"))
        .get()
    ).get("expiresAt"),
    now + MAX_EVENT_AGE_MS,
  );
});
