import { proxyFirebaseAuthRequest } from '../../../deploy/production/firebaseAuthProxy';

interface PagesContext { request: Request; }

export function onRequest(context: PagesContext): Promise<Response> {
  return proxyFirebaseAuthRequest(context.request);
}
