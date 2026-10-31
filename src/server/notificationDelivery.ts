/** Trusted worker only. No HTTP delivery endpoint. Inbox is the durable source of truth. */
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import {
  isActiveAdminMembership,
  isActiveStatus,
} from "../shared/accountStatus";
import { assertTransactionAdmin } from "./adminAuthorization";

export interface NotificationProviders {
  push(token: string, eventId: string): Promise<void>;
  // Adapter MUST deduplicate this key. Never include client details in email.
  email?(uid: string, idempotencyKey: string): Promise<void>;
}
export function expiredToken(error: any) {
  return [
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
  ].includes(error?.code);
}
/** At-most-once dispatch: uncertain/crashed claims require operator reconciliation, never blind retries. */
export async function deliverNotification(
  db: Firestore,
  eventId: string,
  uid: string,
  providers: NotificationProviders,
) {
  const id = createHash("sha256")
    .update(JSON.stringify([eventId, uid]))
    .digest("hex");
  const receipt = db.doc("notificationDeliveries/" + id);
  const devices = await db
    .collection("notificationDevices")
    .where("uid", "==", uid)
    .limit(20)
    .get();
  const [membership, profile] = await Promise.all([
    db.doc("admins/" + uid).get(),
    db.doc("users/" + uid).get(),
  ]);
  if (
    !membership.exists ||
    !isActiveAdminMembership(membership.data()) ||
    (profile.exists && !isActiveStatus(profile.get("activeStatus")))
  ) {
    const batch = db.batch();
    for (const device of devices.docs) batch.delete(device.ref);
    await batch.commit();
    throw new Error("Administrator revoked. Devices removed.");
  }
  const claimed = await db.runTransaction(async (tx) => {
    await assertTransactionAdmin(db, tx, uid);
    const [event, previous] = await Promise.all([
      tx.get(db.doc("adminNotifications/" + eventId)),
      tx.get(receipt),
    ]);
    if (!event.exists || previous.exists) return false;
    // Old history must not flood newly enabled devices.
    const age = Date.now() - Date.parse(event.get("createdAt"));
    if (!Number.isFinite(age) || age < 0 || age > 3600000) return false;
    tx.create(receipt, {
      uid,
      eventId,
      state: "claimed",
      createdAt: new Date().toISOString(),
    });
    return true;
  });
  if (!claimed) return;
  let delivered = false;
  for (const device of devices.docs) {
    if (!device.get("enabled")) continue;
    if (Date.parse(device.get("updatedAt")) < Date.now() - 30 * 86400000) {
      await device.ref.delete();
      continue;
    }
    try {
      // Recheck revocation and device removal immediately before each external send.
      const allowed = await db.runTransaction(async (tx) => {
        await assertTransactionAdmin(db, tx, uid);
        const current = await tx.get(device.ref);
        return (
          current.exists && current.get("enabled") && current.get("uid") === uid
        );
      });
      if (!allowed) continue;
      await providers.push(device.get("token"), eventId);
      delivered = true;
    } catch (error) {
      if (expiredToken(error)) await device.ref.delete();
    }
  }
  const preferences = await db.doc("notificationPreferences/" + uid).get();
  if (
    !delivered &&
    providers.email &&
    preferences.get("emailEnabled") === true
  ) {
    const budget = db.doc(
      "notificationEmailBudgets/" +
        uid +
        "-" +
        new Date().toISOString().slice(0, 10),
    );
    const allowed = await db.runTransaction(async (tx) => {
      await assertTransactionAdmin(db, tx, uid);
      const previous = await tx.get(budget);
      const count = Number(previous.get("count") || 0);
      if (count >= 10) return false;
      tx.set(budget, { count: count + 1 });
      return true;
    });
    if (allowed) await providers.email(uid, id); // trusted recipient lookup belongs to the provider
  }
  await receipt.update({
    state: delivered ? "push_accepted" : "fallback_or_inbox",
    completedAt: new Date().toISOString(),
  });
}
