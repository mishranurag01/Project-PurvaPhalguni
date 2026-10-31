import { Router } from "express";
import { createHash } from "node:crypto";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { assertTransactionAdmin } from "./adminAuthorization";

export const notificationDevicesRouter = Router();
export function validDevice(input: any): boolean {
  return (
    !!input &&
    Object.keys(input).every((k) => ["token", "enabled"].includes(k)) &&
    typeof input.enabled === "boolean" &&
    typeof input.token === "string" &&
    /^[A-Za-z0-9:_-]{20,4096}$/.test(input.token)
  );
}
notificationDevicesRouter.put("/", async (req, res) => {
  if (!validDevice(req.body)) {
    res.status(400).json({ error: "Invalid device registration." });
    return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    const uid = res.locals.studioUid;
    const id = createHash("sha256").update(req.body.token).digest("hex");
    await db.runTransaction(async (tx) => {
      await assertTransactionAdmin(db, tx, uid);
      const ref = db.doc("notificationDevices/" + id);
      const old = await tx.get(ref);
      if (old.exists && old.get("uid") !== uid)
        throw new Error("Device belongs to another account.");
      const devices = await tx.get(
        db.collection("notificationDevices").where("uid", "==", uid).limit(20),
      );
      if (req.body.enabled && !old.exists && devices.size >= 20)
        throw new Error("Device limit reached.");
      if (!req.body.enabled) tx.delete(ref);
      else
        tx.set(ref, {
          uid,
          token: req.body.token,
          enabled: true,
          updatedAt: new Date().toISOString(),
        });
    });
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: "Device registration unavailable." });
  }
});

notificationDevicesRouter.get("/preferences", async (_req, res) => {
  try {
    const snapshot = await getFirebaseAdminServices()
      .db.doc("notificationPreferences/" + res.locals.studioUid)
      .get();
    res.json({ emailEnabled: snapshot.get("emailEnabled") === true });
  } catch {
    res.status(503).json({ error: "Preferences unavailable." });
  }
});
notificationDevicesRouter.put("/preferences", async (req, res) => {
  if (
    !req.body ||
    Object.keys(req.body).length !== 1 ||
    typeof req.body.emailEnabled !== "boolean"
  ) {
    res.status(400).json({ error: "Invalid preferences." });
    return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    await db.runTransaction(async (tx) => {
      await assertTransactionAdmin(db, tx, res.locals.studioUid);
      tx.set(db.doc("notificationPreferences/" + res.locals.studioUid), {
        emailEnabled: req.body.emailEnabled,
      });
    });
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: "Preferences unavailable." });
  }
});
