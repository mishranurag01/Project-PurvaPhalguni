import type { PractitionerPermissions } from '../types/practice';
/** Authorization never inherits tier defaults. Only explicit booleans grant privileges. */
export function effectivePractitionerPermissions(value: unknown): PractitionerPermissions {
  const p = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    canAccessJHoraEngine: p.canAccessJHoraEngine === true,
    canSuggestRemedies: p.canSuggestRemedies === true,
    canDirectMessageClients: p.canDirectMessageClients === true,
    canExportClientCharts: p.canExportClientCharts === true,
    canPublishToSanctuaryNotes: p.canPublishToSanctuaryNotes === true,
    canViewUnassignedQueue: p.canViewUnassignedQueue === true,
    canModifyConsultationFees: p.canModifyConsultationFees === true,
    requireAdminSummaryReview: p.requireAdminSummaryReview !== false,
  };
}
