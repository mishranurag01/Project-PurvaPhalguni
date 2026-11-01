/** Trusted operator tool: never calls FCM, and never resets accepted/cancelled/expired jobs. */
import { getFirebaseAdminServices } from "../src/server/firebaseAdmin";
import { requeueDelivery } from "../src/server/notificationDelivery";
if (
  process.env.NOTIFICATION_RECOVERY_ENABLED !== "true" ||
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||
  !process.env.FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID.startsWith("demo-")
)
  throw new Error("Explicit approved recovery configuration required.");
await requeueDelivery(
  getFirebaseAdminServices().db,
  process.argv[2] || "",
  process.env.NOTIFICATION_OPERATOR || "",
);
console.log(
  "Dead-letter job queued for the trusted worker. Device display remains unconfirmed.",
);
