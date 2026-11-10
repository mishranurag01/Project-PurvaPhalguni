import { stagingRoute } from "../../../deploy/staging/policy";

interface Env {
  STAGING_PROXY_TOKEN?: string;
  STAGING_API_ORIGIN?: string;
  STAGING_STUDIO_ORIGIN?: string;
}

interface Context {
  request: Request;
  env: Env;
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/**
 * Cloudflare Pages server-side proxy. Never send the staging ingress secret
 * to the browser or allow the browser to select the upstream.
 */
export async function onRequest({ request, env }: Context): Promise<Response> {
  const incoming = new URL(request.url);
  const api = env.STAGING_API_ORIGIN;
  const studio = env.STAGING_STUDIO_ORIGIN;
  const secret = env.STAGING_PROXY_TOKEN;
  if (!api || !studio || !secret) return jsonError(503, "Studio proxy is not configured.");
  let upstream: URL;
  try {
    upstream = new URL(api);
    if (upstream.protocol !== "https:" || upstream.origin !== api ||
        upstream.username || upstream.password || upstream.hostname === incoming.hostname ||
        !/^[a-z0-9_-]{32,256}$/i.test(secret) ||
        studio !== "https://studio-purvaphalguni.pages.dev" ||
        !["https://studio-purvaphalguni.pages.dev", "https://studio.purvaphalguni.com"].includes(incoming.origin))
      return jsonError(503, "Studio proxy configuration is invalid.");
  } catch {
    return jsonError(503, "Studio proxy configuration is invalid.");
  }
  if (!stagingRoute(incoming.pathname, request.method) ||
      !incoming.pathname.startsWith("/api/studio/"))
    return jsonError(404, "Endpoint unavailable.");

  // No browser-provided cookies, proxy headers or Origin are trusted.
  const headers = new Headers();
  const authorization = request.headers.get("Authorization");
  if (authorization) headers.set("Authorization", authorization);
  if (request.headers.get("Content-Type") === "application/json")
    headers.set("Content-Type", "application/json");
  headers.set("X-Staging-Proxy-Token", secret);
  headers.set("Origin", incoming.origin);
  const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
  if (body && body.byteLength > 1024 * 1024) return jsonError(413, "Request too large.");
  try {
    const response = await fetch(new URL(incoming.pathname + incoming.search, upstream), {
      method: request.method, headers, body, redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    // No redirects or non-JSON upstream responses can become authenticated API data.
    if (response.status >= 300 && response.status < 400)
      return jsonError(502, "Studio backend redirect rejected.");
    const type = response.headers.get("Content-Type") || "";
    if (!type.toLowerCase().includes("application/json"))
      return jsonError(502, "Studio backend returned a non-JSON response.");
    return new Response(response.body, {
      status: response.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return jsonError(503, "Studio backend is temporarily unavailable.");
  }
}
