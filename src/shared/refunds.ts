/**
 * Refund lifecycle shared by the client view, the administrator console and the
 * payment gateway. Money moves only through these states; nothing in the browser
 * can name a status. Pure functions so the rules can be tested without Firestore.
 */

export type RefundStatus =
  | "requested"
  | "approved"
  | "processing"
  | "completed"
  | "rejected"
  | "failed"
  | "cancelled";

export const REFUND_STATUSES: readonly RefundStatus[] = [
  "requested",
  "approved",
  "processing",
  "completed",
  "rejected",
  "failed",
  "cancelled",
] as const;

/** Statuses that still reserve part of the captured amount. */
export const OPEN_REFUND_STATUSES: readonly RefundStatus[] = [
  "requested",
  "approved",
  "processing",
] as const;

/** Every status a client may see; terminal states release their reservation. */
export const TERMINAL_REFUND_STATUSES: readonly RefundStatus[] = [
  "completed",
  "rejected",
  "failed",
  "cancelled",
] as const;

const TRANSITIONS: Record<RefundStatus, readonly RefundStatus[]> = {
  requested: ["approved", "rejected", "cancelled"],
  approved: ["processing", "completed", "rejected", "cancelled"],
  processing: ["completed", "failed"],
  completed: [],
  rejected: [],
  failed: [],
  cancelled: [],
};

export function isRefundStatus(value: unknown): value is RefundStatus {
  return typeof value === "string" && REFUND_STATUSES.includes(value as RefundStatus);
}

export function canTransition(from: RefundStatus, to: RefundStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function refundHoldsFunds(status: RefundStatus): boolean {
  return OPEN_REFUND_STATUSES.includes(status);
}

export function isTerminalRefund(status: RefundStatus): boolean {
  return TERMINAL_REFUND_STATUSES.includes(status);
}

export interface RefundLedgerEntry {
  amountPaise: number;
  status: RefundStatus;
}

/** Captured money that is neither refunded nor reserved by an open request. */
export function refundablePaise(
  capturedPaise: number,
  entries: readonly RefundLedgerEntry[],
): number {
  if (!Number.isSafeInteger(capturedPaise) || capturedPaise < 0) return 0;
  const used = entries.reduce(
    (total, entry) =>
      refundHoldsFunds(entry.status) || entry.status === "completed"
        ? total + Math.max(0, Math.trunc(entry.amountPaise) || 0)
        : total,
    0,
  );
  return Math.max(0, capturedPaise - used);
}

/**
 * Cancellation bands from the published refund policy: more than 48 hours
 * before the appointment 90% is refundable, between 24 and 48 hours inclusive
 * 80%, less than 24 hours 70%. At or after the start time the appointment is
 * treated as missed and carries no self-service refund.
 */
export type CancellationBand = "more_than_48_hours" | "24_to_48_hours" | "under_24_hours" | "missed";

export function cancellationBand(msBeforeStart: number): {
  band: CancellationBand;
  refundBps: number;
} {
  // More than 48 hours: 90%. Between 24 and 48 hours inclusive: 80%.
  // Less than 24 hours: 70%. At or after the start time: no self-service refund.
  if (msBeforeStart > 48 * 60 * 60 * 1000) return { band: "more_than_48_hours", refundBps: 9000 };
  if (msBeforeStart >= 24 * 60 * 60 * 1000) return { band: "24_to_48_hours", refundBps: 8000 };
  if (msBeforeStart > 0) return { band: "under_24_hours", refundBps: 7000 };
  return { band: "missed", refundBps: 0 };
}

export function policyRefundPaise(paidPaise: number, msBeforeStart: number): number {
  if (!Number.isSafeInteger(paidPaise) || paidPaise <= 0) return 0;
  const { refundBps } = cancellationBand(msBeforeStart);
  return Math.floor((paidPaise * refundBps) / 10000);
}

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  requested: "Refund requested — awaiting administrator review",
  approved: "Refund approved — awaiting processing",
  processing: "Refund processing with the payment provider",
  completed: "Refund completed",
  rejected: "Refund declined",
  failed: "Refund failed at the payment provider",
  cancelled: "Refund request withdrawn",
};

export const REFUND_STATUS_DETAIL: Record<RefundStatus, string> = {
  requested: "An administrator reviews every request against the refund policy before any money moves.",
  approved: "The refund is approved and will be sent to the original payment method.",
  processing: "The payment provider is processing the refund; posting time depends on your bank.",
  completed: "The money has been refunded to the original payment method.",
  rejected: "This request was declined. The reason is recorded on the request.",
  failed: "The payment provider did not complete the refund. An administrator will follow up.",
  cancelled: "You withdrew this request; no refund was issued.",
};

/** Summary attached to the client payment view. */
export interface RefundSummary {
  id: string;
  amountPaise: number;
  status: RefundStatus;
  requestedAt: string;
  updatedAt: string;
  decisionReason: string | null;
  providerRefundId: string | null;
  policyBand: CancellationBand | null;
}

export interface RefundEligibility {
  refundablePaise: number;
  policyRefundPaise: number;
  policyBand: CancellationBand | null;
  /** A new request is only accepted while nothing is already open. */
  canRequest: boolean;
  message: string;
}

export function formatPaise(amountPaise: number): string {
  return "₹" + ((Math.max(0, Math.trunc(amountPaise)) || 0) / 100).toFixed(2);
}
