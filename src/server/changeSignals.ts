import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
/** Invalidation only: no identities, private records or authorization decisions. */
export function signalChange(db: Firestore, tx: Transaction, path: string, keys = ["revision"]) {
  tx.set(db.doc(path), Object.fromEntries(keys.map(key => [key, FieldValue.increment(1)])), { merge: true });
}
