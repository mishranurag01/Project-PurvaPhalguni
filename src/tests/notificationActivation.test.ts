import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationReadiness } from "../server/notificationReadiness";
import { getFirebaseAdminServices } from "../server/firebaseAdmin";
import {
  enqueueAdminNotification,
  deliveryId,
  processDelivery,
} from "../server/notificationDelivery";
test("readiness distinguishes configured values from live verification and never returns credentials", () => {
  const key = Buffer.alloc(65);
  key[0] = 4;
  const report = notificationReadiness(
    {
      VITE_STUDIO_VAPID_KEY: key.toString("base64url"),
      FIREBASE_PROJECT_ID: "demo-purvaphalguni",
      FIREBASE_SERVICE_ACCOUNT_JSON: "PRIVATE_SENTINEL",
      NOTIFICATION_DELIVERY_START_AT: "2026-10-31T00:00:00.000Z",
    },
    "demo-purvaphalguni",
  );
  assert.equal(report.publicVapidKeyConfigured, true);
  assert.equal(report.workerProjectMatches, true);
  assert.equal(report.activationTimestampConfigured, true);
  assert.equal(report.androidDisplayVerified, false);
  assert.equal(report.fcmApiAndIamVerified, false);
  assert.equal(report.emailDeliveryEnabled, false);
  assert.ok(!JSON.stringify(report).includes("PRIVATE_SENTINEL"));
  assert.equal(
    notificationReadiness({}, "demo-purvaphalguni").publicVapidKeyConfigured,
    false,
  );
});
test("authorized device probe enqueues and sends only the selected device, preserving ordinary fanout", async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  const { db } = getFirebaseAdminServices();
  const uid = "activation-probe";
  const eventId = "activation-probe-event";
  const now = Date.now();
  await db.doc("admins/" + uid).set({ enabled: true });
  for (const id of ["allowed", "excluded"])
    await db
      .doc("notificationDevices/" + uid + "-" + id)
      .set({
        uid,
        enabled: true,
        token: id,
        createdAt: new Date(now - 1000).toISOString(),
        updatedAt: new Date(now - 1000).toISOString(),
      });
  await db
    .doc("adminNotifications/" + eventId)
    .set({ createdAt: new Date(now - 500).toISOString() });
  assert.equal(
    await enqueueAdminNotification(db, eventId, uid, now, uid + "-allowed"),
    1,
  );
  assert.equal(
    (
      await db
        .doc(
          "notificationDeliveries/" +
            deliveryId(eventId, uid, uid + "-excluded"),
        )
        .get()
    ).exists,
    false,
  );
  let calls = 0;
  await processDelivery(db, deliveryId(eventId, uid, uid + "-allowed"), {
    push: async (token) => {
      assert.equal(token, "allowed");
      calls++;
    },
  });
  assert.equal(calls, 1);
  assert.equal(
    (
      await db
        .doc(
          "notificationDeliveries/" +
            deliveryId(eventId, uid, uid + "-allowed"),
        )
        .get()
    ).get("displayStatus"),
    "unconfirmed",
  );
  assert.equal(await enqueueAdminNotification(db, eventId, uid, now), 1);
});
