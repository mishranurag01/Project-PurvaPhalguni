import { stagingOrigins, stagingRoute } from "../../../deploy/staging/policy";

interface Env {
  STAGING_PROXY_TOKEN?: string;
  STAGING_API_ORIGIN?: string;
  STAGING_FRONTEND_ORIGINS?: string;
}

interface Context {
  request: Request;
  env: Env;
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Public booking API proxy for the isolated test website.
 * The browser never receives the staging ingress secret and cannot choose
 * the upstream. Only routes explicitly allowed by stagingRoute are forwarded.
 */
export async function onRequest({ request, env }: Context): Promise<Response> {
  const incoming = new URL(request.url);
  const api = env.STAGING_API_ORIGIN;
  const secret = env.STAGING_PROXY_TOKEN;

  if (!api || !secret || !env.STAGING_FRONTEND_ORIGINS)
    return jsonError(503, "Booking proxy is not configured.");

  let upstream: URL;
  try {
    upstream = new URL(api);
    const origins = stagingOrigins(env.STAGING_FRONTEND_ORIGINS, true);
    if (
      upstream.protocol !== "https:" ||
      upstream.origin !== api ||
      upstream.username ||
      upstream.password ||
      upstream.hostname === incoming.hostname ||
      !/^[a-zA-Z0-9_-]{32,256}$/.test(secret) ||
      !origins.includes(incoming.origin) ||
      incoming.origin !== "https://test.purvaphalguni.com"
    ) return jsonError(503, "Booking proxy configuration is invalid.");
  } catch {
    return jsonError(503, "Booking proxy configuration is invalid.");
  }

  if (
    !incoming.pathname.startsWith("/api/bookings") ||
    !stagingRoute(incoming.pathname, request.method)
  ) return jsonError(404, "Endpoint unavailable.");

  if (request.headers.get("origin") && request.headers.get("origin") !== incoming.origin)
    return jsonError(403, "Origin denied.");

  const headers = new Headers({
    "X-Staging-Proxy-Token": secret,
    "Origin": incoming.origin,
  });
  const authorization = request.headers.get("Authorization");
  if (authorization) headers.set("Authorization", authorization);

  let body: ArrayBuffer | undefined;
  if (!["GET", "HEAD"].includes(request.method)) {
    if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json"))
      return jsonError(415, "JSON required.");
    body = await request.arrayBuffer();
    if (body.byteLength > 1024 * 1024)
      return jsonError(413, "Request too large.");
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await fetch(new URL(incoming.pathname + incoming.search, upstream), {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status >= 300 && response.status < 400)
      return jsonError(502, "Booking backend redirect rejected.");
    const contentType = response.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json"))
      return jsonError(502, "Booking backend returned a non-JSON response.");
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return jsonError(503, "Booking backend is temporarily unavailable.");
  }
}
