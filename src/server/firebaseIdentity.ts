import type { Auth } from 'firebase-admin/auth';
import type { FirebaseIdentityAccess } from '../domain/firebaseAccess';
/** Node implementation only. Never bundle firebase-admin into an edge entry. */
export function nodeFirebaseIdentity(auth: Pick<Auth, 'verifyIdToken'>): FirebaseIdentityAccess {
  return {
    async verifyFreshIdentity(token) {
      const identity = await auth.verifyIdToken(token, true);
      return { uid: identity.uid, ...(identity.email ? { email: identity.email } : {}) };
    },
  };
}
