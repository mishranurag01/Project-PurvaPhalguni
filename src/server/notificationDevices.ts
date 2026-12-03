import { Router } from "express";
import { signalChange } from './changeSignals';
import { createHash } from "node:crypto";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import { assertTransactionAdmin } from "./adminAuthorization";
import { RequestError } from "./bookingValidation";
export const notificationDevicesRouter = Router();
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9-]{36}$/.test(value);
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function validDevice(input: any): boolean {
  return (
    !!input &&
    Object.keys(input).every((k) =>
      ["token", "enabled", "deviceId", "renewal"].includes(k),
    ) &&
    typeof input.enabled === "boolean" &&
    (input.renewal === undefined ||
      (input.renewal === true &&
        input.enabled === true &&
        validId(input.deviceId))) &&
    (input.deviceId === undefined || validId(input.deviceId)) &&
    (input.enabled || !input.deviceId
      ? typeof input.token === "string" &&
        /^[A-Za-z0-9:_-]{20,4096}$/.test(input.token)
      : input.token === undefined || typeof input.token === "string")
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
    const id = hash(
      req.body.deviceId ? "device:" + req.body.deviceId : req.body.token,
    );
    await db.runTransaction(async (tx) => {
      await assertTransactionAdmin(db, tx, uid);
      const ref = db.doc("notificationDevices/" + id);
      const revocationRef = db.doc("notificationDeviceRevocations/" + id);
      const [old, devices, revocation] = await Promise.all([
        tx.get(ref),
        tx.get(
          db
            .collection("notificationDevices")
            .where("uid", "==", uid)
            .limit(20),
        ),
        tx.get(revocationRef),
      ]);
      if (old.exists && old.get("uid") !== uid)
        throw new RequestError(403, "Device belongs to another account.");
      if (revocation.exists && revocation.get("uid") !== uid)
        throw new RequestError(403, "Device belongs to another account.");
      if (req.body.renewal && revocation.exists)
        throw new RequestError(
          409,
          "Device notifications were disabled. Use Enable to opt in again.",
        );
      // Token ownership prevents attaching another administrator's known token.
      const ownerRef = req.body.token
        ? db.doc("notificationTokenOwners/" + hash(req.body.token))
        : null;
      const owner = ownerRef ? await tx.get(ownerRef) : null;
      const oldOwnerRef = old.exists
        ? db.doc("notificationTokenOwners/" + hash(old.get("token")))
        : null;
      const oldOwner = oldOwnerRef ? await tx.get(oldOwnerRef) : null;
      const legacy = req.body.token
        ? await tx.get(db.doc("notificationDevices/" + hash(req.body.token)))
        : null;
      if (
        req.body.enabled &&
        ((owner?.exists && owner.get("uid") !== uid) ||
          (legacy?.exists && legacy.get("uid") !== uid))
      )
        throw new RequestError(403, "Token belongs to another account.");
      const duplicate = devices.docs.filter(
        (d) => d.id !== id && d.get("token") === req.body.token,
      );
      if (
        req.body.enabled &&
        !old.exists &&
        devices.size - duplicate.length >= 20
      )
        throw new RequestError(409, "Device limit reached.");
      if (oldOwner?.get("deviceId") === id) tx.delete(oldOwnerRef!);
      if (!req.body.enabled) {
        tx.delete(ref);
        tx.set(db.doc("notificationDeviceRevocations/" + id), {
          uid,
          disabledAt: new Date().toISOString(),
        });
      } else {
        tx.delete(db.doc("notificationDeviceRevocations/" + id));
        const now = new Date().toISOString();
        for (const previous of duplicate) tx.delete(previous.ref);
        tx.set(ref, {
          uid,
          token: req.body.token,
          enabled: true,
          createdAt: old.get("createdAt") || old.get("updatedAt") || now,
          updatedAt: now,
        });
        tx.set(ownerRef!, { uid, deviceId: id, updatedAt: now });
      }
    });
    res.json({ success: true });
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Device registration unavailable.",
    });
  }
});
notificationDevicesRouter.get("/status", async (req, res) => {
  if (!validId(req.query.deviceId)) {
    res.status(400).json({ error: "Invalid device ID." });
    return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    const id = hash("device:" + req.query.deviceId);
    const [device, revoked] = await Promise.all([
      db.doc("notificationDevices/" + id).get(),
      db.doc("notificationDeviceRevocations/" + id).get(),
    ]);
    res.json({
      enabled:
        device.exists &&
        device.get("uid") === res.locals.studioUid &&
        device.get("enabled") === true,
      renewable:
        !revoked.exists &&
        (!device.exists || device.get("uid") === res.locals.studioUid),
    });
  } catch {
    res.status(503).json({ error: "Device status unavailable." });
  }
});
notificationDevicesRouter.get("/diagnostics", async (_req, res) => {
  try {
    const jobs = await getFirebaseAdminServices()
      .db.collection("notificationDeliveries")
      .where("uid", "==", res.locals.studioUid)
      .limit(100)
      .get();
    // Own bounded ledger only. Never return registration tokens or client data.
    res.json({
      displayConfirmed: false,
      items: jobs.docs.map((d) => ({
        id: d.id,
        eventId: d.get("eventId"),
        state: d.get("state"),
        attempts: d.get("attempts"),
        errorCode: d.get("errorCode") || "",
        updatedAt: d.get("updatedAt") || d.get("createdAt"),
      })),
    });
  } catch {
    res.status(503).json({ error: "Diagnostics unavailable." });
  }
});
notificationDevicesRouter.get("/preferences", async (_req, res) => {
  try {
    const snapshot = await getFirebaseAdminServices()
      .db.doc("notificationPreferences/" + res.locals.studioUid)
      .get();
    res.json({
      emailEnabled: snapshot.get("emailEnabled") === true,
      emailDeliveryEnabled: false,
    });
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
      signalChange(db, tx, 'studioPreferenceSignals/' + res.locals.studioUid);
    });
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: "Preferences unavailable." });
  }
});
