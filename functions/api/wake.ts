/** Uses the same approved Studio hostnames/config as the existing Studio API Function. */
import { wakeRequest, type WakeEnvironment } from '../../deploy/staging/wake';
export function onRequest(context: { request: Request; env: WakeEnvironment }) {
  return wakeRequest(context.request, context.env, fetch, { studio: true });
}
