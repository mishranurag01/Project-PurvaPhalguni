import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
export function subscribeClientConsent(
  uid: string,
  onData: (active: boolean, cached: boolean) => void,
  onError: (error: Error) => void
) {
  if (auth.currentUser?.uid !== uid) throw new Error('Client sign-in required.');
  return onSnapshot(
    doc(db, 'users', uid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) {
        onError(new Error('Client profile unavailable.'));
        return;
      }
      if (!snapshot.metadata.hasPendingWrites)
        onData(
          snapshot.get('consentGiven') === true && snapshot.get('consentWithdrawn') !== true,
          snapshot.metadata.fromCache
        );
    },
    onError
  );
}
export async function saveClientConsent(uid: string, active: boolean) {
  if (auth.currentUser?.uid !== uid) throw new Error('Client sign-in required.');
  await updateDoc(doc(db, 'users', uid), {
    consentGiven: active,
    consentWithdrawn: !active,
    consentUpdatedAt: serverTimestamp(),
    ...(active ? {} : { lastConsentWithdrawalAt: serverTimestamp() }),
  });
}
