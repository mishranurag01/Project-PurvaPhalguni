import { prepareServicePublication } from './publicServiceCatalog';
import { normalizeCatalogServices, parsePublicServiceCatalog } from '../shared/publicServiceCatalog';
import { SERVICE_PRESENTATION } from '../services/serviceCatalog';
import { INITIAL_SETTINGS } from '../services/releaseStoreDefaults';
import { isActiveStatus } from '../shared/accountStatus';
import { signalChange } from './changeSignals';
import { publicAdminProjection } from './adminPublicProjection';
import { canonicalValue as canonical } from '../shared/canonicalValue';
import { assertTransactionAdmin } from './adminAuthorization';
import { FieldValue } from "firebase-admin/firestore";
import { removeAdminAffiliate } from "./adminAffiliate";
import { createHash } from "node:crypto";
import { Router } from "express";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { getFirebaseAdminServices } from "./firebaseAdmin";
import {
  ADMIN_RESOURCES,
  isAdminResource,
  validAdminResource,
  type AdminResource,
  type ResourceRecord,
} from "../shared/adminResources";
import { RequestError } from "./bookingValidation";

function version(value: unknown) {
  return createHash("sha256").update(canonical(value)).digest("hex");
}
const empty = (key: AdminResource): any =>
  key === "settings"
    ? {
        ...INITIAL_SETTINGS,
        contactEmail: "",
        contactPhone: "",
        officeLocation: "",
      }
    : key === "research_study"
      ? {
          id: "research-study",
          protocolNumber: "",
          title: "No research study configured",
          hypothesis: "",
          leadResearcher: "",
          status: "Draft",
          limitations: [],
          variableCount: 0,
          sampleSize: 0,
        }
      : key === "services"
        ? []
        : [];
function cleanUser(data: any, id: string) {
  const {
    password,
    passwordHash,
    passwordSalt,
    passwordAlgorithm,
    ...profile
  } = data;
  return JSON.parse(
    JSON.stringify({
      ...profile,
      id,
      name: typeof profile.name === "string" ? profile.name : id,
      email: typeof profile.email === "string" ? profile.email : "",
      consentGiven: profile.consentGiven === true,
    }),
  );
}
export async function readAdminResource(
  db: Firestore,
  key: AdminResource,
  tx?: Transaction,
): Promise<ResourceRecord> {
  const read = (ref: any): Promise<any> => (tx ? tx.get(ref) : ref.get());
  let value: any;
  if (key === "audit_logs") {
    const events = await read(
      db.collection("administrationEvents").orderBy("at", "desc").limit(150),
    );
    value = events.docs.map((s: any) => ({
      id: s.id,
      timestamp: s.get("at"),
      actorId: s.get("actorId"),
      actorName: s.get("actorId"),
      actorRole: "admin",
      action: s.get("action") || "SETTINGS_CHANGED",
      details: s.get("details") || `Updated ${s.get("resource")}`,
      ipAddress: "Trusted backend",
      isSensitive: true,
    }));
  } else if (key === "users") {
    const users = await read(
      db.collection("users").orderBy("__name__").limit(1001),
    );
    if (users.size > 1000)
      throw new RequestError(
        409,
        "User roster requires pagination before editing.",
      );
    value = users.docs.map((s: any) => cleanUser(s.data(), s.id));
  } else {
    const record = await read(db.collection("administration").doc(key));
    value = record.exists ? record.get("value") : empty(key);
    if (key === "settings") {
      const contact = await read(db.doc("publicSettings/contact"));
      if (contact.exists) value = { ...value, ...contact.data() };
    }
    if (key === "services") {
      const catalog = await read(db.doc("publicCatalog/vision"));
      if (!record.exists) {
        if (!catalog.exists) throw new RequestError(503, "Published service catalog unavailable.");
        try { value = parsePublicServiceCatalog(catalog.data(), SERVICE_PRESENTATION).services; }
        catch { throw new RequestError(503, "Published service catalog is invalid."); }
      }
      // Only legacy unversioned catalogs supplied pre-administration pricing.
      // Revisioned publications are derived data, never an override of authority.
      if (record.exists && catalog.exists && catalog.get('schemaVersion') === undefined)
        value = value.map((s: any) => ({
          ...s,
          ...catalog.get("services")?.find((r: any) => r.id === s.id),
        }));
    }
  }
  return { value, version: version(value) };
}
export async function writeAdminResource(
  db: Firestore,
  uid: string,
  key: AdminResource,
  input: any,
): Promise<ResourceRecord> {
  if (key === "audit_logs")
    throw new RequestError(403, "Audit events are server authored.");
  if (
    !input ||
    Object.keys(input).some((k) => !["version", "value"].includes(k)) ||
    typeof input.version !== "string" ||
    !validAdminResource(key, input.value)
  )
    throw new RequestError(400, "Invalid administration record.");
  if (key === 'services') {
    try { normalizeCatalogServices(input.value); }
    catch(error) { throw new RequestError(400,error instanceof Error?error.message:'Invalid service pricing.'); }
  }
  return db.runTransaction(async (tx) => {
    await assertTransactionAdmin(db, tx, uid);
    const previous = await readAdminResource(db, key, tx);
    if (previous.version !== input.version)
      throw new RequestError(
        409,
        "This record changed in another session. Reload and review before saving.",
      );
    const publication=key==='services' ? await prepareServicePublication(db,tx,input.value) : null;
    if (key==='services' && canonical(previous.value)===canonical(input.value) && !publication?.publication)
      return previous;
    if (
      key === "reviews" &&
      input.value.some(
        (r: any) =>
          r.isApproved &&
          previous.value.some(
            (old: any) => old.id === r.id && old.hasMedicalClaims,
          ),
      )
    )
      throw new RequestError(
        400,
        "Reviews flagged for medical claims cannot be approved.",
      );
    if (key === "payouts") {
      if (
        previous.value.some(
          (old: any) =>
            !input.value.some(
              (row: any) =>
                row.id === old.id && canonical(row) === canonical(old),
            ),
        )
      )
        throw new RequestError(
          400,
          "Existing payout ledger entries are immutable.",
        );
      input.value = input.value.map((row: any) =>
        previous.value.some((old: any) => old.id === row.id)
          ? row
          : { ...row, processedBy: uid, createdAt: new Date().toISOString() },
      );
    }
    if (key === "users") {
      input.value.sort((a: any, b: any) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      );
      const changed = input.value.filter(
        (u: any) =>
          canonical(
            previous.value.find((old: any) => old.id === u.id) || null,
          ) !== canonical(u),
      );
      if (changed.length > 400)
        throw new RequestError(409, "Profile edits require smaller batches.");
      const before = new Map<string, any>(
        previous.value.map((u: any) => [u.id, u]),
      );
      // Never delete identities, create administrator membership, change a role or fabricate consent here.
      if (
        previous.value.some(
          (u: any) => !input.value.some((v: any) => v.id === u.id),
        )
      )
        throw new RequestError(
          400,
          "Deactivate profiles instead of deleting identities.",
        );
      for (const user of input.value) {
        const old = before.get(user.id);
        if (
          (!old && user.role !== "affiliate") ||
          (old &&
            (user.role !== old.role ||
              [
                "consentGiven",
                "consentWithdrawn",
                "consentUpdatedAt",
                "lastConsentWithdrawalAt",
                "consentVersion",
                "consentDate",
                "createdAt",
              ].some(
                (field) =>
                  canonical(user[field] ?? null) !==
                  canonical(old[field] ?? null),
              )))
        )
          throw new RequestError(
            400,
            "Role and client consent changes require their dedicated trusted workflow.",
          );
        if (
          user.assignedAffiliateId &&
          !input.value.some(
            (a: any) =>
              a.id === user.assignedAffiliateId &&
              a.role === "affiliate" &&
              isActiveStatus(a.activeStatus),
          )
        )
          throw new RequestError(
            400,
            "Assign clients to an active practitioner.",
          );
      }
      for (const user of input.value) {
        const old = before.get(user.id);
        if (!old) {
          user.createdAt = new Date().toISOString();
          tx.create(db.collection("users").doc(user.id), user);
          continue;
        }
        if (canonical(old) === canonical(user)) continue;
        // Patch changed fields only: preserve native Firestore consent timestamps and unrelated records.
        const patch: Record<string, unknown> = { id: user.id };
        for (const [field, value] of Object.entries(user))
          if (canonical(old[field] ?? null) !== canonical(value))
            patch[field] = value;
        for (const field of Object.keys(old))
          if (!(field in user)) patch[field] = FieldValue.delete();
        tx.update(db.collection("users").doc(user.id), patch);
      }
    } else {
      if (key === "services") {
        if (
          input.value.some(
            (s: any) =>
              !previous.value.some(
                (p: any) => p.id === s.id && p.code === s.code,
              ),
          )
        )
          throw new RequestError(
            400,
            "Preserve the six existing service identities.",
          );
        if (publication?.publication) tx.set(publication.ref,publication.publication);
      }
      if (key === "settings")
        tx.set(db.doc("publicSettings/contact"), {
          contactEmail: input.value.contactEmail || "",
          contactPhone: input.value.contactPhone || "",
          officeLocation: input.value.officeLocation || "",
        });
      tx.set(db.collection("administration").doc(key), {
        value: input.value,
        updatedBy: uid,
        updatedAt: new Date().toISOString(),
      });
    }
    tx.create(db.collection("administrationEvents").doc(), {
      resource: key,
      actorId: uid,
      at: new Date().toISOString(),
      previousVersion: previous.version,
      version: version(input.value),
    });
    signalChange(db, tx, 'administrationSignals/current', [key, 'audit_logs']);
    if (key === 'settings' || key === 'reviews')
      tx.set(db.doc('publicAdministration/' + key), { schemaVersion: 1, value: publicAdminProjection(key, input.value) });
    return { value: input.value, version: version(input.value) };
  });
}
/** Mounted AFTER the existing Studio Firebase membership middleware. */
export const adminResourcesRouter = Router();
adminResourcesRouter.get("/", async (req, res) => {
  try {
    const keys = req.query.resources === undefined ? [...ADMIN_RESOURCES] :
      typeof req.query.resources === 'string' ? req.query.resources.split(',') : [];
    if (!keys.length || keys.length > ADMIN_RESOURCES.length || keys.some(key => !isAdminResource(key)) || new Set(keys).size !== keys.length)
      throw new RequestError(400, 'Provide distinct known administration resources.');
    const { db } = getFirebaseAdminServices();
    if (req.query.userIds !== undefined) {
      if (keys.length !== 1 || keys[0] !== 'users' || typeof req.query.userIds !== 'string')
        throw new RequestError(400, 'User patches require the users resource.');
      let ids: unknown;
      try { ids = JSON.parse(req.query.userIds); } catch { throw new RequestError(400, 'Invalid user IDs.'); }
      if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)))
        throw new RequestError(400, 'Provide 1–50 distinct user IDs.');
      const records = await db.getAll(...ids.map(id => db.doc('users/' + id)));
      res.json({ userChanges: records.map(record => ({ id: record.id, value: record.exists ? cleanUser(record.data()!, record.id) : null })) });
      return;
    }
    const entries = await Promise.all(
      (keys as AdminResource[]).map(async (key) => [
        key,
        await readAdminResource(db, key),
      ]),
    );
    res.json(Object.fromEntries(entries));
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Administration data unavailable.",
    });
  }
});
adminResourcesRouter.put("/:key", async (req, res) => {
  if (!isAdminResource(req.params.key)) {
    res.status(404).json({ error: "Unknown administration resource." });
    return;
  }
  try {
    res.json(
      await writeAdminResource(
        getFirebaseAdminServices().db,
        res.locals.studioUid,
        req.params.key,
        req.body,
      ),
    );
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Central save failed. Reconnect and reload before retrying.",
    });
  }
});

adminResourcesRouter.post("/affiliates/:id/remove", async (req, res) => {
  try {
    res.json(
      await removeAdminAffiliate(
        getFirebaseAdminServices().db,
        res.locals.studioUid,
        req.params.id,
        req.body,
      ),
    );
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 503).json({
      error:
        error instanceof RequestError
          ? error.message
          : "Practitioner transfer failed.",
    });
  }
});

// Browser-reported view/export actions are distinguished from verified resource mutations.
adminResourcesRouter.post("/events", async (req, res) => {
  const body = req.body;
  if (
    !body ||
    Object.keys(body).some(
      (k) => !["action", "details", "isSensitive"].includes(k),
    ) ||
    ![
      "GENERATE_JHORA_CHART",
      "DATA_EXPORT",
      "VIEW_CLIENT_PROFILE",
      "PASSWORD_CHANGED",
    ].includes(body.action) ||
    typeof body.details !== "string" ||
    body.details.length > 2000 ||
    typeof body.isSensitive !== "boolean"
  ) {
    res.status(400).json({ error: "Invalid administrator-reported event." });
    return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    await db.runTransaction(async tx => {
      await assertTransactionAdmin(db, tx, res.locals.studioUid);
      tx.create(db.collection('administrationEvents').doc(), {
      action: body.action,
      resource: "administrator-reported activity",
      source: "administrator_reported",
      details: "Administrator-reported: " + body.details,
      actorId: res.locals.studioUid,
      at: new Date().toISOString(),
      isSensitive: body.isSensitive,
      });
      signalChange(db, tx, 'administrationSignals/current', ['audit_logs']);
    });
    res.json(await readAdminResource(db, "audit_logs"));
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 503).json({ error: error instanceof RequestError ? error.message : 'Audit event could not be recorded.' });
  }
});
