import type { Request, Response, RequestHandler } from "express";

import { ApiRequestBudget } from "../domain/requestBudget";
export { ApiRequestBudget, DEFAULT_API_LIMITS } from "../domain/requestBudget";
export type { ApiLimits } from "../domain/requestBudget";
import type { ApiLimits } from "../domain/requestBudget";
// One request may traverse ingress and router guards, or authenticate twice.
// Private response state prevents double charging without caching authorization.
const consumed = Symbol('apiBudgetsConsumed');
type BudgetResponse = Response & { [consumed]?: Set<string> };

function consumeBudget(req: Request, res: BudgetResponse, kind: keyof ApiLimits, identity: string): boolean {
  const key = kind + ':' + identity;
  if (res[consumed]?.has(key)) return true;
  const budget: ApiRequestBudget = req.app.locals.apiRequestBudget;
  const wait = budget.consume(kind, identity);
  if (!wait) {
    (res[consumed] ||= new Set()).add(key);
    return true;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Retry-After', wait);
  res.status(429).json({ error: 'Too many requests. Retry after the indicated delay.' });
  return false;
}

/** Call only with a provider-verified UID or a validated development session. */
export function authenticatedApiBudget(req: Request, res: Response, uid: string): boolean {
  // Opted in by createApp; standalone middleware and staging keep their policy.
  if (!req.app?.locals.apiAuthenticatedBudgets) return true;
  return consumeBudget(req, res, ['GET', 'HEAD'].includes(req.method) ? 'read' : 'write', uid);
}

export function apiBudget(
  kind: keyof ApiLimits,
  identify: (
    req: Parameters<RequestHandler>[0],
    res: Parameters<RequestHandler>[1],
  ) => string,
): RequestHandler {
  return (req, res, next) => {
    if (consumeBudget(req, res, kind, identify(req, res))) next();
  };
}
