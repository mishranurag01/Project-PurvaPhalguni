/** Runtime boundary. JWT signature verification alone does not satisfy this port. */
export interface FreshFirebaseIdentity { uid: string; email?: string }
export interface FirebaseIdentityAccess {
  /** Must check expiration, issuer/audience, disabled user and token revocation on every call. */
  verifyFreshIdentity(token: string): Promise<FreshFirebaseIdentity>;
}
/** Future transports must implement the existing atomic operation, not a sequence
 * of REST writes. No direct Worker Firestore adapter is approved or implemented. */
export const FIREBASE_TRANSACTION_REQUIREMENTS = [
  'transactional-membership-and-profile', 'schedule-lock-conflicts',
  'idempotency-and-ledger-uniqueness', 'atomic-audit-projections-and-signals',
  'bounded-retry-without-external-side-effects',
] as const;
