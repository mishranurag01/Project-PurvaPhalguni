import type { RequestHandler } from "express";

import { ApiRequestBudget } from "../domain/requestBudget";
export { ApiRequestBudget, DEFAULT_API_LIMITS } from "../domain/requestBudget";
export type { ApiLimits } from "../domain/requestBudget";
import type { ApiLimits } from "../domain/requestBudget";
export function apiBudget(
  kind: keyof ApiLimits,
  identify: (
    req: Parameters<RequestHandler>[0],
    res: Parameters<RequestHandler>[1],
  ) => string,
): RequestHandler {
  return (req, res, next) => {
    const budget: ApiRequestBudget = req.app.locals.apiRequestBudget;
    const wait = budget.consume(kind, identify(req, res));
    if (!wait) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Retry-After", wait);
    res
      .status(429)
      .json({ error: "Too many requests. Retry after the indicated delay." });
  };
}
