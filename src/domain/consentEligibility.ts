import { PUBLISHED_CONSENT_VERSION } from '../shared/consentPolicy';
/** A withdrawal invalidates older per-request consent, even after account regrant. */
export function consentEvidenceCurrent(
  profile: Record<string, any>,
  snapshot: Record<string, any> | undefined
): boolean {
  if (
    profile.consentGiven !== true ||
    profile.consentWithdrawn === true ||
    snapshot?.version !== PUBLISHED_CONSENT_VERSION ||
    snapshot?.disclaimerAcknowledged !== true ||
    typeof snapshot?.agreedAt !== 'string'
  )
    return false;
  const agreedAt = Date.parse(snapshot.agreedAt);
  if (!Number.isFinite(agreedAt)) return false;
  const created = profile.createdAt;
  if (created !== undefined) {
    const createdAt = typeof created === 'string' ? Date.parse(created) : created?.toMillis?.();
    if (!Number.isFinite(createdAt) || agreedAt < createdAt) return false;
  }
  const withdrawal = profile.lastConsentWithdrawalAt;
  if (withdrawal === undefined) return true;
  const withdrawnAt =
    typeof withdrawal === 'string' ? Date.parse(withdrawal) : withdrawal?.toMillis?.();
  return Number.isFinite(withdrawnAt) && agreedAt > withdrawnAt;
}
