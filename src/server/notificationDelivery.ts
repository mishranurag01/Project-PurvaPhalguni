/** Server-only durable FCM outbox. No client delivery endpoint or email sends. */
import { createHash, randomUUID } from "node:crypto";
import {
  FieldPath,
  FieldValue,
  type Firestore,
} from "firebase-admin/firestore";
import {
  isActiveAdminMembership,
  isActiveStatus,
} from "../shared/accountStatus";
import { assertTransactionAdmin } from "./adminAuthorization";

export interface NotificationProviders {
  push(token: string, eventId: string): Promise<string | void>;
  /** Preserved integration boundary; deliberately unused until owner approval. */
  email?(uid: string, idempotencyKey: string): Promise<void>;
}
export const DELIVERY_LEASE_MS = 5 * 60_000;
export const MAX_ATTEMPTS = 8;
export const MAX_EVENT_AGE_MS = 7 * 86400_000;
export const deviceIsFresh = (value: unknown, now = Date.now()) =>
  typeof value === "string" &&
  Number.isFinite(Date.parse(value)) &&
  Date.parse(value) >= now - 30 * 86400_000;
export const deliveryId = (...parts: string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
export function expiredToken(error: any) {
  return [
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
  ].includes(error?.code);
}
export function retryDelay(
  attempt: number,
  error: any,
  random = Math.random,
): number {
  // Quota errors require at least one minute. Honor exposed Retry-After, including HTTP dates.
  const raw =
    error?.retryAfter ?? error?.httpResponse?.headers?.["retry-after"];
  const seconds = Number(raw);
  const serverDelay =
    raw == null
      ? 0
      : Number.isFinite(seconds)
        ? seconds * 1000
        : Date.parse(String(raw)) - Date.now();
  return Math.max(
    Number.isFinite(serverDelay) ? serverDelay : 0,
    Math.min(3600_000, 60_000 * 2 ** (attempt - 1)) * (1 + random()),
  );
}
function errorCode(error: any): string {
  const known = [
    "messaging/server-unavailable",
    "messaging/internal-error",
    "messaging/unknown-error",
    "messaging/quota-exceeded",
    "messaging/message-rate-exceeded",
    "messaging/device-message-rate-exceeded",
    "messaging/invalid-argument",
    "messaging/mismatched-credential",
    "messaging/authentication-error",
    "messaging/third-party-auth-error",
    "messaging/invalid-apns-credentials",
  ];
  return expiredToken(error)
    ? error.code
    : known.includes(error?.code)
      ? error.code
      : "transport/uncertain";
}
const permanent = new Set([
  "messaging/invalid-argument",
  "messaging/mismatched-credential",
  "messaging/authentication-error",
  "messaging/third-party-auth-error",
  "messaging/invalid-apns-credentials",
]);

/** Idempotent fan-out for one active administrator, all registered devices (limit enforced at registration). */
export async function enqueueAdminNotification(
  db: Firestore,
  eventId: string,
  uid: string,
  now = Date.now(),
  onlyDeviceId?: string,
) {
  return db.runTransaction(async (tx) => {
    await assertTransactionAdmin(db, tx, uid);
    const [event, devices, legacy] = await Promise.all([
      tx.get(db.doc("adminNotifications/" + eventId)),
      tx.get(
        db.collection("notificationDevices").where("uid", "==", uid).limit(20),
      ),
      tx.get(db.doc("notificationDeliveries/" + deliveryId(eventId, uid))),
    ]);
    // Legacy claims have uncertain outcomes. Never replay them implicitly during migration.
    if (!event.exists || legacy.exists || event.get("readBy")?.includes(uid))
      return 0;
    const created = Date.parse(event.get("createdAt"));
    if (!Number.isFinite(created) || now - created > MAX_EVENT_AGE_MS) return 0;
    const eligible = devices.docs.filter(
      (d) =>
        (!onlyDeviceId || d.id === onlyDeviceId) &&
        d.get("enabled") &&
        deviceIsFresh(d.get("updatedAt"), now) &&
        Date.parse(d.get("createdAt") || d.get("updatedAt")) <= created,
    );
    const jobs = await Promise.all(
      eligible.map((d) =>
        tx.get(
          db.doc("notificationDeliveries/" + deliveryId(eventId, uid, d.id)),
        ),
      ),
    );
    let count = 0;
    jobs.forEach((job, i) => {
      if (job.exists) return;
      tx.create(job.ref, {
        schemaVersion: 2,
        eventId,
        uid,
        deviceId: eligible[i].id,
        state: "pending",
        attempts: 0,
        nextAttemptAt: now,
        expiresAt: Math.min(created, now) + MAX_EVENT_AGE_MS,
        createdAt: new Date(now).toISOString(),
        displayStatus: "unconfirmed",
      });
      count++;
    });
    return count;
  });
}

/** Recoverable lease with a fencing ID. Provider timeout in production is shorter than this lease. */
export async function processDelivery(
  db: Firestore,
  id: string,
  providers: NotificationProviders,
  now = Date.now(),
) {
  const ref = db.doc("notificationDeliveries/" + id);
  const leaseId = randomUUID();
  const claimed = await db.runTransaction(async (tx) => {
    const job = await tx.get(ref);
    if (
      !job.exists ||
      job.get("schemaVersion") !== 2 ||
      typeof job.get("nextAttemptAt") !== "number" ||
      job.get("nextAttemptAt") > now
    )
      return null;
    const data = job.data()!;
    const [member, profile, device, event] = await Promise.all([
      tx.get(db.doc("admins/" + data.uid)),
      tx.get(db.doc("users/" + data.uid)),
      tx.get(db.doc("notificationDevices/" + data.deviceId)),
      tx.get(db.doc("adminNotifications/" + data.eventId)),
    ]);
    const revoked =
      !member.exists ||
      !isActiveAdminMembership(member.data()) ||
      (profile.exists && !isActiveStatus(profile.get("activeStatus")));
    let terminal = revoked
      ? "cancelled_revoked"
      : !event.exists
        ? "cancelled_event"
        : event.get("readBy")?.includes(data.uid)
          ? "cancelled_read"
          : !device.exists ||
              device.get("uid") !== data.uid ||
              !device.get("enabled")
            ? "cancelled_device"
            : !deviceIsFresh(device.get("updatedAt"), now)
              ? "expired_token"
              : data.expiresAt <= now
                ? "expired_event"
                : data.attempts >= MAX_ATTEMPTS
                  ? "dead_letter"
                  : "";
    if (terminal) {
      tx.update(ref, {
        state: terminal,
        nextAttemptAt: FieldValue.delete(),
        updatedAt: new Date(now).toISOString(),
      });
      if (
        (revoked || terminal === "expired_token") &&
        device.exists &&
        device.get("uid") === data.uid
      )
        tx.delete(device.ref);
      tx.set(db.doc("notificationDeliveryAudits/" + id + "-terminal"), {
        jobId: id,
        state: terminal,
        createdAt: new Date(now).toISOString(),
      });
      return null;
    }
    const bucket = Math.floor(now / 60_000);
    const budgetRef = db.doc(
      "notificationPushBudgets/" + data.uid + "-" + bucket,
    );
    const budget = await tx.get(budgetRef);
    if (Number(budget.get("count") || 0) >= 60) {
      tx.update(ref, {
        state: "rate_limited",
        nextAttemptAt: (bucket + 1) * 60_000,
        leaseId: FieldValue.delete(),
        updatedAt: new Date(now).toISOString(),
      });
      return null;
    }
    tx.set(budgetRef, {
      count: Number(budget.get("count") || 0) + 1,
      createdAt: new Date(now).toISOString(),
    });
    const attempt = data.attempts + 1;
    const auditId = id + "-" + (data.recoveryCount || 0) + "-" + attempt;
    tx.update(ref, {
      state: "sending",
      attempts: attempt,
      leaseId,
      nextAttemptAt: now + DELIVERY_LEASE_MS,
      updatedAt: new Date(now).toISOString(),
    });
    tx.set(db.doc("notificationDeliveryAudits/" + auditId), {
      jobId: id,
      attempt,
      state: "sending",
      recovery: data.state === "sending",
      createdAt: new Date(now).toISOString(),
    });
    return {
      uid: String(data.uid),
      eventId: String(data.eventId),
      deviceId: String(data.deviceId),
      token: device.get("token") as string,
      attempt,
      auditId,
    };
  });
  if (!claimed) return false;
  // No user-controlled text, token or raw exception message is written to diagnostics.
  let state = "provider_accepted",
    code = "",
    messageId: string | void;
  try {
    messageId = await providers.push(claimed.token, claimed.eventId);
  } catch (error) {
    code = errorCode(error);
    state = expiredToken(error)
      ? "invalid_token"
      : permanent.has(code) || claimed.attempt >= MAX_ATTEMPTS
        ? "dead_letter"
        : "retry_wait";
    messageId = undefined;
    const nextAttemptAt = now + retryDelay(claimed.attempt, error);
    await finish(state, code, undefined, nextAttemptAt);
    return true;
  }
  await finish(state, code, messageId);
  return true;

  async function finish(
    state: string,
    code: string,
    messageId?: string | void,
    nextAttemptAt?: number,
  ) {
    await db.runTransaction(async (tx) => {
      const job = await tx.get(ref);
      const deviceRef = db.doc("notificationDevices/" + claimed!.deviceId);
      const device = state === "invalid_token" ? await tx.get(deviceRef) : null;
      if (job.get("leaseId") !== leaseId || job.get("state") !== "sending")
        return;
      tx.update(ref, {
        state,
        errorCode: code,
        providerMessageId: messageId || null,
        displayStatus: "unconfirmed",
        nextAttemptAt:
          state === "retry_wait" ? nextAttemptAt : FieldValue.delete(),
        leaseId: FieldValue.delete(),
        updatedAt: new Date().toISOString(),
      });
      // A renewal racing an old-token failure must not delete the replacement token.
      if (
        device?.exists &&
        device.get("uid") === claimed!.uid &&
        device.get("token") === claimed!.token
      )
        tx.delete(deviceRef);
      tx.set(
        db.doc("notificationDeliveryAudits/" + claimed!.auditId),
        {
          jobId: id,
          attempt: claimed!.attempt,
          state,
          errorCode: code,
          providerMessageId: messageId || null,
          displayStatus: "unconfirmed",
          completedAt: new Date().toISOString(),
        },
        { merge: true },
      );
    });
  }
}

/** Page source events by document ID; durable cursor wraps so late/out-of-order inserts cannot be lost. */
export async function fanoutPage(
  db: Firestore,
  options: { startAt: string; pageSize?: number; adminPageSize?: number },
) {
  if (!Number.isFinite(Date.parse(options.startAt)))
    throw new Error("Explicit notification cutover time required.");
  const size = Math.max(1, Math.min(options.pageSize || 50, 100));
  const cursorRef = db.doc("notificationWorkerState/events-v2");
  const cursor = await cursorRef.get();
  let query = db
    .collection("adminNotifications")
    .orderBy(FieldPath.documentId())
    .limit(size);
  if (cursor.get("after")) query = query.startAfter(cursor.get("after"));
  const events = await query.get();
  for (const event of events.docs) {
    const marker = db.doc("notificationEventProcessing/" + event.id);
    const processing = await marker.get();
    if (processing.get("complete")) continue;
    if (
      Date.parse(event.get("createdAt")) < Date.parse(options.startAt) ||
      !Number.isFinite(Date.parse(event.get("createdAt")))
    ) {
      await marker.set({
        complete: true,
        state: "before_cutover",
        completedAt: new Date().toISOString(),
      });
      continue;
    }
    let admins = db
      .collection("admins")
      .orderBy(FieldPath.documentId())
      .limit(Math.max(1, Math.min(options.adminPageSize || 50, 100)));
    if (processing.get("afterAdmin"))
      admins = admins.startAfter(processing.get("afterAdmin"));
    const page = await admins.get();
    for (const admin of page.docs) {
      try {
        await enqueueAdminNotification(db, event.id, admin.id);
      } catch (error) {
        if ((error as any)?.status !== 403) throw error;
      }
    }
    if (page.size === 0)
      await marker.set({
        complete: true,
        state: "queued",
        completedAt: new Date().toISOString(),
      });
    else {
      await marker.set({ afterAdmin: page.docs.at(-1)!.id, complete: false });
      return { events: events.size, more: true };
    }
  }
  const nextCursor = events.size === size ? events.docs.at(-1)!.id : null;
  // Preserve progress, but do not spend a write on an unchanged idle cursor.
  if ((cursor.get("after") ?? null) !== nextCursor)
    await cursorRef.set({
      after: nextCursor,
      updatedAt: new Date().toISOString(),
    });
  return { events: events.size, more: events.size === size };
}
export async function drainDeliveryQueue(
  db: Firestore,
  providers: NotificationProviders,
  options: { pageSize?: number; maxPages?: number; now?: number } = {},
) {
  const now = options.now ?? Date.now();
  const size = Math.max(1, Math.min(options.pageSize || 50, 100));
  let after: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  let processed = 0;
  for (
    let page = 0;
    page < Math.max(1, Math.min(options.maxPages || 10, 100));
    page++
  ) {
    let query = db
      .collection("notificationDeliveries")
      .where("nextAttemptAt", "<=", now)
      .orderBy("nextAttemptAt")
      .limit(size);
    if (after) query = query.startAfter(after);
    const jobs = await query.get();
    for (const job of jobs.docs)
      if (
        await processDelivery(db, job.id, providers, options.now ?? Date.now())
      )
        processed++;
    if (jobs.size < size) break;
    after = jobs.docs.at(-1);
  }
  return processed;
}
/** Compatibility entry point for trusted callers. Email remains disabled. */
export async function deliverNotification(
  db: Firestore,
  eventId: string,
  uid: string,
  providers: NotificationProviders,
) {
  await enqueueAdminNotification(db, eventId, uid);
  const devices = await db
    .collection("notificationDevices")
    .where("uid", "==", uid)
    .limit(20)
    .get();
  for (const device of devices.docs)
    await processDelivery(db, deliveryId(eventId, uid, device.id), providers);
}

/** Paginated maintenance, including deleted admins with no new events. */
export async function cleanupDevicePage(
  db: Firestore,
  pageSize = 100,
  now = Date.now(),
) {
  const cursorRef = db.doc("notificationWorkerState/devices-v2");
  const cursor = await cursorRef.get();
  const size = Math.max(1, Math.min(pageSize, 100));
  let query = db
    .collection("notificationDevices")
    .orderBy(FieldPath.documentId())
    .limit(size);
  if (cursor.get("after")) query = query.startAfter(cursor.get("after"));
  const devices = await query.get();
  let removed = 0;
  for (const device of devices.docs) {
    await db.runTransaction(async (tx) => {
      const current = await tx.get(device.ref);
      if (!current.exists) return;
      const uid = current.get("uid");
      if (typeof uid !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        tx.delete(device.ref);
        removed++;
        return;
      }
      const [admin, profile] = await Promise.all([
        tx.get(db.doc("admins/" + uid)),
        tx.get(db.doc("users/" + uid)),
      ]);
      if (
        !admin.exists ||
        !isActiveAdminMembership(admin.data()) ||
        (profile.exists && !isActiveStatus(profile.get("activeStatus"))) ||
        !deviceIsFresh(current.get("updatedAt"), now)
      ) {
        tx.delete(device.ref);
        removed++;
      }
    });
  }
  const nextCursor = devices.size === size ? devices.docs.at(-1)!.id : null;
  // Preserve progress, but do not spend a write on an unchanged idle cursor.
  if ((cursor.get("after") ?? null) !== nextCursor)
    await cursorRef.set({
      after: nextCursor,
      updatedAt: new Date(now).toISOString(),
    });
  return removed;
}

export async function cleanupTokenOwnerPage(db: Firestore, pageSize = 100) {
  const cursorRef = db.doc("notificationWorkerState/token-owners-v2");
  const cursor = await cursorRef.get();
  const size = Math.max(1, Math.min(pageSize, 100));
  let query = db
    .collection("notificationTokenOwners")
    .orderBy(FieldPath.documentId())
    .limit(size);
  if (cursor.get("after")) query = query.startAfter(cursor.get("after"));
  const owners = await query.get();
  for (const owner of owners.docs)
    await db.runTransaction(async (tx) => {
      const current = await tx.get(owner.ref);
      if (!current.exists) return;
      const id = current.get("deviceId");
      if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) {
        tx.delete(owner.ref);
        return;
      }
      const device = await tx.get(db.doc("notificationDevices/" + id));
      if (
        !device.exists ||
        device.get("uid") !== current.get("uid") ||
        createHash("sha256").update(device.get("token")).digest("hex") !==
          current.id
      )
        tx.delete(owner.ref);
    });
  const nextCursor = owners.size === size ? owners.docs.at(-1)!.id : null;
  // Preserve progress, but do not spend a write on an unchanged idle cursor.
  if ((cursor.get("after") ?? null) !== nextCursor)
    await cursorRef.set({
      after: nextCursor,
      updatedAt: new Date().toISOString(),
    });
}

/** Operator-only recovery boundary. Never exposed through an HTTP/admin-browser route. */
export async function requeueDelivery(
  db: Firestore,
  id: string,
  operator: string,
  now = Date.now(),
) {
  if (!/^[a-f0-9]{64}$/.test(id) || !/^[a-zA-Z0-9@._-]{1,100}$/.test(operator))
    throw new Error("Explicit job and operator identity required.");
  await db.runTransaction(async (tx) => {
    const ref = db.doc("notificationDeliveries/" + id);
    const job = await tx.get(ref);
    if (
      !job.exists ||
      job.get("schemaVersion") !== 2 ||
      job.get("state") !== "dead_letter" ||
      job.get("expiresAt") <= now
    )
      throw new Error("Only unexpired dead letters can be requeued.");
    await assertTransactionAdmin(db, tx, job.get("uid"));
    const device = await tx.get(
      db.doc("notificationDevices/" + job.get("deviceId")),
    );
    if (
      !device.exists ||
      device.get("uid") !== job.get("uid") ||
      !device.get("enabled") ||
      !deviceIsFresh(device.get("updatedAt"), now)
    )
      throw new Error("Active device registration required.");
    const recovery = Number(job.get("recoveryCount") || 0) + 1;
    tx.update(ref, {
      state: "pending",
      attempts: 0,
      nextAttemptAt: now,
      recoveryCount: recovery,
      errorCode: "",
      updatedAt: new Date(now).toISOString(),
    });
    tx.create(
      db.doc("notificationDeliveryAudits/" + id + "-requeue-" + recovery),
      {
        jobId: id,
        operator,
        state: "operator_requeued",
        createdAt: new Date(now).toISOString(),
      },
    );
  });
}
