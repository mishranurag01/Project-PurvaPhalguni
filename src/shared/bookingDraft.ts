/**
 * One lifetime rule for booking drafts, shared by the draft API, booking conversion
 * and the client. A draft expires at the earlier of the deadline the client was shown
 * and the immutable TTL counted from creation, so repeated saves, a legacy 24-hour
 * deadline or a client clock can never extend it.
 */
export const BOOKING_DRAFT_TTL_MS = 24 * 60 * 60_000;

export interface BookingDraftTiming {
  createdAt?: unknown;
  expiresAt?: unknown;
}

function instant(value: unknown): number {
  if (typeof value === "string") return Date.parse(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  const stamp = value as { toMillis?: () => number } | null | undefined;
  return typeof stamp?.toMillis === "function" ? stamp.toMillis() : NaN;
}

export function bookingDraftDeadline(
  draft: BookingDraftTiming | null | undefined,
): number {
  const created = instant(draft?.createdAt);
  // Without a readable creation time the draft's age cannot be proven, so it is expired.
  if (!Number.isFinite(created)) return Number.NEGATIVE_INFINITY;
  const ttlDeadline = created + BOOKING_DRAFT_TTL_MS;
  const stored = instant(draft?.expiresAt);
  return Number.isFinite(stored) ? Math.min(stored, ttlDeadline) : ttlDeadline;
}

export function bookingDraftExpired(
  draft: BookingDraftTiming | null | undefined,
  now = Date.now(),
): boolean {
  return bookingDraftDeadline(draft) <= now;
}
