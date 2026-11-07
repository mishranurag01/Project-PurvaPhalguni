import type { RequestHandler } from 'express';
import { RequestError } from './bookingValidation';

/** Express routes are case-insensitive and accept one trailing slash by default. */
const routes = [
  { name: 'clientRoute', pattern: /^\/clients\/([^/]{1,128})(?:\/(notes|consent)(\/withdraw)?)?\/?$/i },
  { name: 'alias', pattern: /^\/client\/(profile|bookings)\/?$/i },
  { name: 'bookingRoute', pattern: /^\/bookings(?:\/([^/]{1,128})(\/status)?)?\/?$/i },
  { name: 'chartRoute', pattern: /^\/charts\/generate\/?$/i },
  { name: 'affiliateRoute', pattern: /^\/affiliate\/(clients|bookings)\/?$/i },
] as const;

type RouteName = typeof routes[number]['name'];
export type LegacyRoute = Partial<Record<RouteName, RegExpExecArray>> & {
  methods: readonly string[];
  delegateCheckout: boolean;
};
export function authoritativeLegacyEnabled() {
  return process.env.NODE_ENV === 'production' || process.env.STUDIO_BACKEND_ENABLED === 'true';
}

/** Decode once in the shared dispatcher, never in individual authorization handlers. */
export function matchLegacyRoute(rawPath: string): LegacyRoute | undefined {
  let path: string;
  try { path = decodeURIComponent(rawPath); }
  catch { throw Object.assign(new RequestError(400, 'Invalid request path.'), { code: 'VALIDATION_ERROR' }); }
  for (const { name, pattern } of routes) {
    const match = pattern.exec(path);
    if (!match) continue;
    let methods: readonly string[];
    if (name === 'clientRoute') {
      if (match[2]) match[2] = match[2].toLowerCase();
      if (match[3] && match[2] !== 'consent') return;
      methods = match[3] ? ['POST'] : match[2] ? ['GET', 'POST'] : ['GET', 'PATCH'];
    } else if (name === 'alias') {
      match[1] = match[1].toLowerCase();
      methods = match[1] === 'profile' ? ['GET', 'PATCH'] : ['GET'];
    } else if (name === 'affiliateRoute') {
      match[1] = match[1].toLowerCase(); methods = ['GET'];
    } else if (name === 'chartRoute') methods = ['POST'];
    else methods = match[2] ? ['GET', 'PATCH'] : ['GET'];
    return { [name]: match, methods, delegateCheckout: name === 'bookingRoute' && !match[1] };
  }
}

/** Defence in depth: a migrated live route must never reach a prototype handler. */
export const denyLegacyAuthorityFallback: RequestHandler = (req, res, next) => {
  if (!authoritativeLegacyEnabled()) { next(); return; }
  try {
    const route = matchLegacyRoute(req.path);
    // The existing live checkout gate returns 503; unpaid intake is mounted first.
    if (!route || (route.delegateCheckout && req.method === 'POST')) { next(); return; }
    res.status(503).json({ success: false, error: {
      code: 'AUTHORITATIVE_ROUTE_REQUIRED', message: 'Authoritative route unavailable.'
    }, timestamp: Date.now() });
  } catch (error) { next(error); }
};
