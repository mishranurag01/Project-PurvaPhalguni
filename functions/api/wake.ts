/** Standard Pages Functions entry; prepared staging artifacts use _worker.js. */
import { migrationFetch, type MigrationEnvironment } from '../../deploy/migration/worker';
import type { WakeEnvironment } from '../../deploy/staging/wake';
export function onRequest(context: { request: Request; env: MigrationEnvironment & WakeEnvironment }) {
  return migrationFetch(context.request, context.env);
}
