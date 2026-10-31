import type { Firestore, Transaction } from "firebase-admin/firestore";
import {
  isActiveAdminMembership,
  isActiveStatus,
} from "../shared/accountStatus";
import { RequestError } from "./bookingValidation";

/** Read membership inside each mutation transaction, so revocation conflicts with commit. */
export async function assertTransactionAdmin(
  db: Firestore,
  tx: Transaction,
  uid: string,
): Promise<void> {
  const [membership, profile] = await Promise.all([
    tx.get(db.collection("admins").doc(uid)),
    tx.get(db.collection("users").doc(uid)),
  ]);
  if (
    !membership.exists ||
    !isActiveAdminMembership(membership.data()) ||
    (profile.exists && !isActiveStatus(profile.get("activeStatus")))
  ) {
    throw new RequestError(403, "Active administrator access required.");
  }
}
