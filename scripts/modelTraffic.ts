/** High-side projections, not daily visitor measurements or a billing promise. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { DEFAULT_STUDIO_TEMPLATES } from '../src/services/studio/messageTemplates';
export function trafficProjections() {
  const t = DEFAULT_STUDIO_TEMPLATES.length;
  const assumptions = {
    visitVisibleMinutes: 5, bookingAndRegistrationRate: 0.10, operators: 2,
    simultaneousViews: 4, visibleMinutesAcrossViews: 960, administrativeEdits: 384,
    serviceEdits: 192, preferenceEdits: 192, auditViewRefreshAllowance: 20,
    startingProfiles: 10, auditHistoryRows: 150, paymentHistoryRowsPerBooking: 20,
    expiredSlotsInBaseline: 180, futureSlots: 10,
    bookingApiRequestsIncludingRetriesAndReviewRefreshes: 20,
    publicFallbackRate: 0.10, retryReserve: 0.25,
    publicServiceChangesPerVisit: 4,
    committedWriteAllowancePerBooking: 24,
    foregroundRefreshAllowance: 392, foregroundReadsPerRequest: 25,
    serviceChangeConsumers: 4, preferenceChangeConsumersPerOperator: 2,
    notes: 'Four busy views each open four hours; both APIs retain auth checks. Public fallback allowance is ten percent of visits. Booking allowance includes idempotent retries and sixteen financial/availability reads. Notification dispatch, abusive traffic, index-entry billing and growing unbounded histories are excluded. Figures include estimated listener/security-rule dependent reads and conservative two-client booking refreshes.',
  };
  const rows = [100, 500, 1000, 2000, 5000].map(visits => {
    const bookings = Math.ceil(visits * .1), averageUsers = 10 + bookings / 2;
    const beforeRequests = 60 * visits + 55104 + 392 + 20 * bookings;
    // 960 session probes + 384 writes + 768 service/384 preference invalidations
    // + 20 audit views + 16 cold loads + 392 foreground refreshes.
    const afterRequests = .1 * visits + 2924 + 24 * bookings;
    // Before: full-resource/template/preferences/review polling across all busy views,
    // plus the redundant website-admin public poll and the same business mutations.
    const oldOperatorReads = 11520 * (163 + averageUsers) + 11520 * (t + 2) + 1920 * 3 +
      11520 * 23 + 11520 * 192 + 960 * 2 + 5760 * 5 + 1920;
    // After: initial loads, session probes, changes only, and visible audit demand.
    const newOperatorReads = 4 * (173 + 12 + t + 2 + 3) + 10 * (23 + 12) + 960 * 2 +
      1920 + 4224 + 3456 + 96 + 20 * 152;
    const commonInitialListenerReads = 824;
    // Put visits inside the busy four-hour editing window: 192 service edits /
    // 240 minutes * five visible minutes = four delivered changes per visitor.
    // Both cohorts already have a live public catalog, so include both deliveries.
    const foregroundReads = assumptions.foregroundRefreshAllowance * assumptions.foregroundReadsPerRequest;
    const beforeReads = Math.ceil(308 * visits + oldOperatorReads + foregroundReads + commonInitialListenerReads + bookings * 1802);
    // Two additional service-change consumers: 384 GETs * four document reads.
    const afterReads = Math.ceil(9.5 * visits + newOperatorReads + 1536 + foregroundReads + commonInitialListenerReads + bookings * (362 + 24));
    // Includes manual payment/scheduling transitions, not just intake. This is
    // an assumed allowance; the replay measures its narrower workflow separately.
    const beforeWrites = 768 + assumptions.committedWriteAllowancePerBooking * bookings;
    const afterWrites = 1344 + assumptions.committedWriteAllowancePerBooking * bookings;
    return { visits, bookings, beforeRequests, afterRequests: Math.ceil(afterRequests),
      requestReductionPercent: +(100 * (1 - afterRequests / beforeRequests)).toFixed(2),
      beforeDocumentReads: beforeReads, afterDocumentReads: afterReads,
      readReductionPercent: +(100 * (1 - afterReads / beforeReads)).toFixed(2),
      beforeWrites, afterWrites,
      requestsWithRetryReserve: Math.ceil(afterRequests * 1.25),
      readsWithRetryReserve: Math.ceil(afterReads * 1.25),
      writesWithRetryReserve: Math.ceil(afterWrites * 1.25),
      workerFreeUtilizationPercent: +(afterRequests * 1.25 / 1000).toFixed(2),
      firestoreFreeReadUtilizationPercent: +(afterReads * 1.25 / 500).toFixed(2),
      firestoreFreeWriteUtilizationPercent: +(afterWrites * 1.25 / 200).toFixed(2),
      // Sensitivity case: every visit needs the one-time fallback, rather than 10%.
      requestsAtFullFallback: Math.ceil(afterRequests + .9 * visits),
      readsAtFullFallback: Math.ceil(afterReads + 4.5 * visits),
    };
  });
  return { classification: 'CODE-DERIVED HIGH-SIDE MODEL, NOT MEASURED DAILY TRAFFIC', assumptions, rows };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const report = trafficProjections();
  const output = process.env.TRAFFIC_ARTIFACT_DIR || '/tmp/purva-traffic-artifacts';
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'model.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
