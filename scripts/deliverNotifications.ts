/** Existing-host worker only. No scheduler/resource provisioning, no browser send endpoint. */
import { getMessaging } from "firebase-admin/messaging";
import { getFirebaseAdminServices } from "../src/server/firebaseAdmin";
import {
  cleanupDevicePage,
  cleanupTokenOwnerPage,
  drainDeliveryQueue,
  fanoutPage,
} from "../src/server/notificationDelivery";

if (
  process.env.NOTIFICATION_DELIVERY_ENABLED !== "true" ||
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST
)
  throw new Error(
    "Live delivery is disabled. Test the injected providers instead.",
  );
const startAt = process.env.NOTIFICATION_DELIVERY_START_AT || "";
if (
  !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(startAt) ||
  !Number.isFinite(Date.parse(startAt))
)
  throw new Error("Set a fixed UTC notification activation time.");
if (
  !process.env.FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID.startsWith("demo-")
)
  throw new Error("An explicit approved Firebase project is required.");
const { db, app } = getFirebaseAdminServices();
const once = process.argv.includes("--once");
async function tick() {
  // Persisted cursors and leases allow restart/multiple processes without resetting progress.
  await cleanupDevicePage(db);
  await cleanupTokenOwnerPage(db);
  for (let page = 0; page < 20; page++)
    if (!(await fanoutPage(db, { startAt })).more) break;
  const processed = await drainDeliveryQueue(db, {
    push: async (token, eventId) =>
      getMessaging(app).send({
        token,
        data: { eventId },
        webpush: { headers: { TTL: "86400", Urgency: "normal" } },
      }),
  });
  console.log(
    JSON.stringify({
      component: "admin-notifications",
      processed,
      at: new Date().toISOString(),
      displayConfirmed: false,
    }),
  );
}
let stopping = false;
process.once("SIGTERM", () => {
  stopping = true;
});
process.once("SIGINT", () => {
  stopping = true;
});
do {
  try {
    await tick();
  } catch {
    console.error(
      JSON.stringify({
        component: "admin-notifications",
        state: "worker_error",
        at: new Date().toISOString(),
      }),
    );
    if (once) process.exitCode = 1;
  }
  if (!once && !stopping)
    await new Promise((resolve) => setTimeout(resolve, 15000));
} while (!once && !stopping);
