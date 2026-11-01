/** Owner-run single-device probe. Default is offline dry run. No fan-out/drain or fabricated event. */
import { getMessaging } from "firebase-admin/messaging";
import { getFirebaseAdminServices } from "../src/server/firebaseAdmin";
import {
  enqueueAdminNotification,
  processDelivery,
  deliveryId,
} from "../src/server/notificationDelivery";
const execute = process.argv.includes("--execute");
if (!execute) {
  console.log(
    JSON.stringify(
      {
        mode: "offline_dry_run",
        sends: 0,
        productionWrites: 0,
        required: [
          "Explicit owner/device consent",
          "Confirmed existing Node runtime",
          "NOTIFICATION_DEVICE_TEST_APPROVED=true",
          "FIREBASE_PROJECT_ID",
          "NOTIFICATION_TEST_ADMIN_UID",
          "NOTIFICATION_TEST_DEVICE_RECORD_ID",
          "NOTIFICATION_TEST_EVENT_ID",
        ],
        milestones: {
          deviceRegistration: "not_verified",
          backendProcessing: "not_verified",
          fcmAcceptance: "not_verified",
          androidDisplay: "owner_must_observe",
        },
      },
      null,
      2,
    ),
  );
} else {
  const uid = process.env.NOTIFICATION_TEST_ADMIN_UID || "";
  const device = process.env.NOTIFICATION_TEST_DEVICE_RECORD_ID || "";
  const event = process.env.NOTIFICATION_TEST_EVENT_ID || "";
  if (
    process.env.NOTIFICATION_DEVICE_TEST_APPROVED !== "true" ||
    process.env.FIREBASE_PROJECT_ID !== "purvaphalguni092" ||
    process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(uid) ||
    !/^[a-f0-9]{64}$/.test(device) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(event)
  )
    throw new Error(
      "Explicit production/device authorization and exact existing target required.",
    );
  const { db, app } = getFirebaseAdminServices();
  const registration = await db.doc("notificationDevices/" + device).get();
  if (
    !registration.exists ||
    registration.get("uid") !== uid ||
    !registration.get("enabled")
  )
    throw new Error("Authorized administrator/device registration not found.");
  // Source event must already exist through a trusted operation. No synthetic production creation here.
  await enqueueAdminNotification(db, event, uid, Date.now(), device);
  const id = deliveryId(event, uid, device);
  const job = await db.doc("notificationDeliveries/" + id).get();
  if (!job.exists || job.get("state") === "provider_accepted")
    throw new Error(
      "No eligible unaccepted job. Do not replay an accepted event.",
    );
  const processed = await processDelivery(db, id, {
    push: (token) =>
      getMessaging(app).send({
        token,
        data: { eventId: event },
        webpush: { headers: { TTL: "300" } },
      }),
  });
  const outcome = await db.doc("notificationDeliveries/" + id).get();
  console.log(
    JSON.stringify({
      deviceRegistration: "verified",
      backendProcessing: processed ? "verified" : "not_processed",
      jobId: id,
      state: outcome.get("state"),
      fcmAcceptance:
        outcome.get("state") === "provider_accepted"
          ? "verified"
          : "not_verified",
      androidDisplay: "not_verified_owner_must_observe",
    }),
  );
}
