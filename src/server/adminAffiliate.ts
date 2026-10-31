import { canonicalInstant } from "./bookingConfirmation";
import type { Firestore } from "firebase-admin/firestore";
import { RequestError } from "./bookingValidation";
/** Transfer existing appointments without changing their times, payment or confirmation evidence. */
export async function removeAdminAffiliate(
  db: Firestore,
  uid: string,
  id: string,
  input: any,
) {
  if (
    !/^[a-zA-Z0-9_-]{1,128}$/.test(id) ||
    !input ||
    Object.keys(input).some((k) => !["reason", "targetId"].includes(k)) ||
    typeof input.reason !== "string" ||
    !input.reason.trim() ||
    input.reason.length > 500 ||
    (input.targetId && !/^[a-zA-Z0-9_-]{1,128}$/.test(input.targetId)) ||
    input.targetId === id
  )
    throw new RequestError(
      400,
      "Provide a reason and a different active target practitioner.",
    );
  return db.runTransaction(async (tx) => {
    const sourceRef = db.doc("users/" + id);
    const [
      source,
      users,
      bookings,
      target,
      targetBookings,
      targetLock,
      sourceLock,
    ] = await Promise.all([
      tx.get(sourceRef),
      tx.get(
        db
          .collection("users")
          .where("assignedAffiliateId", "==", id)
          .limit(401),
      ),
      tx.get(
        db.collection("bookings").where("affiliateId", "==", id).limit(401),
      ),
      input.targetId
        ? tx.get(db.doc("users/" + input.targetId))
        : Promise.resolve(null),
      input.targetId
        ? tx.get(
            db
              .collection("bookings")
              .where("affiliateId", "==", input.targetId)
              .limit(501),
          )
        : Promise.resolve(null),
      input.targetId
        ? tx.get(db.doc("practitionerScheduleLocks/" + input.targetId))
        : Promise.resolve(null),
      tx.get(db.doc("practitionerScheduleLocks/" + id)),
    ]);
    if (!source.exists || source.get("role") !== "affiliate")
      throw new RequestError(404, "Practitioner not found.");
    if (
      users.size > 400 ||
      bookings.size > 400 ||
      (targetBookings?.size || 0) > 500
    )
      throw new RequestError(
        409,
        "Roster requires a reviewed batch migration.",
      );
    if (
      target &&
      (!target.exists ||
        target.get("role") !== "affiliate" ||
        ["pending", "suspended", "deactivated"].includes(
          target.get("activeStatus"),
        ))
    )
      throw new RequestError(409, "Target practitioner is unavailable.");
    const appointments = bookings.docs.filter((b) =>
      ["confirmed", "rescheduled"].includes(b.get("status")),
    );
    if (appointments.length && !target)
      throw new RequestError(
        409,
        "Select a target practitioner for the existing appointments.",
      );
    const slots = await Promise.all(
      appointments.map((b) =>
        b.get("slotId")
          ? tx.get(db.doc("bookingSlots/" + b.get("slotId")))
          : Promise.resolve(null),
      ),
    );
    for (const booking of appointments) {
      const start = booking.get("appointmentStartAt"),
        end = booking.get("appointmentEndAt");
      if (!canonicalInstant(start) || !canonicalInstant(end) || end <= start)
        throw new RequestError(
          409,
          "Legacy appointment needs reviewed schedule migration.",
        );
      if (
        targetBookings?.docs.some(
          (b) =>
            ["confirmed", "rescheduled"].includes(b.get("status")) &&
            (!b.get("appointmentStartAt") || !b.get("appointmentEndAt")),
        )
      )
        throw new RequestError(
          409,
          "Target schedule contains legacy appointments requiring review.",
        );
      if (
        targetBookings?.docs.some(
          (b) =>
            ["confirmed", "rescheduled"].includes(b.get("status")) &&
            b.get("appointmentStartAt") < end &&
            start < b.get("appointmentEndAt"),
        )
      )
        throw new RequestError(
          409,
          "Target practitioner has an overlapping appointment.",
        );
    }
    if (users.size + appointments.length * 2 > 450)
      throw new RequestError(
        409,
        "Transfer requires a reviewed batch migration.",
      );
    tx.update(sourceRef, {
      activeStatus: "deactivated",
      deactivationReason: input.reason.trim(),
      deactivatedAt: new Date().toISOString(),
    });
    for (const user of users.docs)
      tx.update(user.ref, { assignedAffiliateId: input.targetId || "" });
    appointments.forEach((booking, i) => {
      tx.update(booking.ref, {
        affiliateId: input.targetId,
        affiliateName: target!.get("name") || "Practitioner",
        version: (booking.get("version") || 0) + 1,
      });
      if (slots[i]?.exists)
        tx.update(slots[i]!.ref, { practitionerId: input.targetId });
    });
    if (input.targetId)
      tx.set(db.doc("practitionerScheduleLocks/" + input.targetId), {
        revision: (targetLock?.get("revision") || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
    tx.set(db.doc("practitionerScheduleLocks/" + id), {
      revision: (sourceLock.get("revision") || 0) + 1,
      updatedAt: new Date().toISOString(),
    });
    tx.create(db.collection("administrationEvents").doc(), {
      resource: "affiliate removal and appointment transfer",
      actorId: uid,
      at: new Date().toISOString(),
      affiliateId: id,
      targetId: input.targetId || null,
      reason: input.reason,
    });
    return { success: true, reassignedCount: users.size };
  });
}
