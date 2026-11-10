import { onRequest as __api_studio___path___ts_onRequest } from "/home/anurag/Project-PurvaPhalguni/functions/api/studio/[[path]].ts"
import { onRequest as __api_wake_ts_onRequest } from "/home/anurag/Project-PurvaPhalguni/functions/api/wake.ts"
import { onRequest as ___middleware_js_onRequest } from "/home/anurag/Project-PurvaPhalguni/functions/_middleware.js"

export const routes = [
    {
      routePath: "/api/studio/:path*",
      mountPath: "/api/studio",
      method: "",
      middlewares: [],
      modules: [__api_studio___path___ts_onRequest],
    },
  {
      routePath: "/api/wake",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_wake_ts_onRequest],
    },
  {
      routePath: "/",
      mountPath: "/",
      method: "",
      middlewares: [___middleware_js_onRequest],
      modules: [],
    },
  ]