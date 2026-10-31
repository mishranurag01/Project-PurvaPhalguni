/** Explicit one-shot worker; schedule only after staging approval. Never runs in tests. */
import { getMessaging } from "firebase-admin/messaging";
import { getFirebaseAdminServices } from "../src/server/firebaseAdmin";
import { deliverNotification } from "../src/server/notificationDelivery";
if (
  process.env.NOTIFICATION_DELIVERY_ENABLED !== "true" ||
  process.env.FIRESTORE_EMULATOR_HOST
)
  throw new Error("Live delivery is disabled.");
const { db, app } = getFirebaseAdminServices();
const events = await db
  .collection("adminNotifications")
  .where("createdAt", ">=", new Date(Date.now() - 3600000).toISOString())
  .limit(100)
  .get();
const admins = await db.collection("admins").limit(100).get();
for (const event of events.docs)
  for (const admin of admins.docs) {
    try {
      await deliverNotification(db, event.id, admin.id, {
        push: async (token, eventId) => {
          await getMessaging(app).send({
            token,
            data: { eventId },
            webpush: { headers: { TTL: "300" } },
          });
        },
      });
    } catch {
      console.error("Delivery requires review:", event.id, admin.id);
    }
  }
