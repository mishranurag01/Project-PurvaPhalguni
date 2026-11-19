import { wakeRequest, type WakeEnvironment } from "./wake";
import { API_SECURITY_HEADERS } from "../../src/shared/browserSecurity";
import {
  BODY_LIMIT,
  httpsOrigin,
  stagingOrigins,
  stagingRoute,
  productionOrigin,
} from "./policy";

export interface ProxyEnvironment {
  STAGING_API_ORIGIN: string;
  STAGING_FRONTEND_ORIGINS: string;
  STAGING_PROXY_TOKEN: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
}
function originsForHealthOnly(raw: string) {
  return stagingOrigins(raw, true)[0];
}
function response(
  body: BodyInit | null,
  status: number,
  headers = new Headers(),
) {
  for (const [key, value] of Object.entries(API_SECURITY_HEADERS))
    headers.set(key, value);
  headers.set("Strict-Transport-Security", "max-age=86400");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(body, { status, headers });
}
export async function stagingProxy(
  request: Request,
  env: ProxyEnvironment,
  upstreamFetch: typeof fetch = fetch,
  options: { healthOnly?: boolean; testingOrigin?: string } = {},
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/wake")
    return wakeRequest(request, env as WakeEnvironment, upstreamFetch);
  if (url.pathname !== "/api" && !url.pathname.startsWith("/api/"))
    return env.ASSETS.fetch(request);
  let backend: string;
  try {
    backend = httpsOrigin(env.STAGING_API_ORIGIN);
    const origins = stagingOrigins(
      env.STAGING_FRONTEND_ORIGINS,
      options.healthOnly === true,
    );
    if (
      origins.includes(backend) ||
      productionOrigin(backend) ||
      !(
        origins.includes(url.origin) ||
        (options.healthOnly === true && url.origin === options.testingOrigin)
      ) ||
      !/^[a-zA-Z0-9_-]{32,256}$/.test(env.STAGING_PROXY_TOKEN || "")
    )
      throw new Error("Invalid proxy configuration");
  } catch {
    return response("Staging proxy unavailable", 503);
  }
  if (
    request.headers.get("origin") &&
    request.headers.get("origin") !== url.origin
  )
    return response("Origin denied", 403);
  const health =
    options.healthOnly === true && url.pathname === "/api/staging/health";
  const allowed = options.healthOnly
    ? ["GET", "HEAD"].includes(request.method) &&
      (health || url.pathname === "/api/studio/session")
    : stagingRoute(url.pathname, request.method);
  if (!allowed) return response("Endpoint unavailable", 404);
  const headers = new Headers({
    "X-Staging-Proxy-Token": env.STAGING_PROXY_TOKEN,
    Origin:
      options.healthOnly === true && url.origin === options.testingOrigin
        ? originsForHealthOnly(env.STAGING_FRONTEND_ORIGINS)
        : url.origin,
  });
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("Authorization", authorization);
  const controller = new AbortController();
  // Only the public liveness mapping may wait for a sleeping Render Free service.
  // All existing API deadlines and no-retry mutation semantics remain unchanged.
  const timer = setTimeout(() => controller.abort(), health ? 60000 : 15000);
  try {
    let body: Uint8Array | undefined;
    if (!["GET", "HEAD"].includes(request.method)) {
      if (
        !/^application\/json(?:\s*;|$)/i.test(
          request.headers.get("content-type") || "",
        )
      )
        return response("JSON required", 415);
      if (Number(request.headers.get("content-length")) > BODY_LIMIT)
        return response("Request too large", 413);
      const reader = request.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      if (reader) {
        // Bound chunked uploads too; Content-Length alone is untrusted.
        const abort = () => {
          void reader.cancel().catch(() => {});
        };
        controller.signal.addEventListener("abort", abort, { once: true });
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            size += part.value.byteLength;
            if (size > BODY_LIMIT) {
              await reader.cancel();
              return response("Request too large", 413);
            }
            chunks.push(part.value);
          }
        } finally {
          controller.signal.removeEventListener("abort", abort);
        }
      }
      body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
      }
      headers.set("Content-Type", "application/json");
    }
    if (controller.signal.aborted) return response("Upstream timeout", 504);
    const upstream = await upstreamFetch(
      backend + (health ? "/healthz" : url.pathname + url.search),
      {
        method: request.method,
        headers,
        body: body as BodyInit | undefined,
        redirect: "manual",
        signal: controller.signal,
        cache: "no-store",
      },
    );
    // Never relay Location, cookies, arbitrary CORS headers or a static SPA fallback.
    if (upstream.status >= 300 && upstream.status < 400)
      return response("Unexpected upstream redirect", 502);
    const type = (upstream.headers.get("content-type") || "")
      .split(";")[0]
      .toLowerCase();
    const receipt =
      request.method === "GET" &&
      /^\/api\/bookings\/[a-zA-Z0-9_-]{1,128}\/payment-receipt$/.test(
        url.pathname,
      ) &&
      upstream.ok &&
      upstream.headers.get("x-purva-receipt") === "verified-v1";
    const receiptType =
      url.searchParams.get("format") === "html"
        ? "text/html"
        : "application/pdf";
    if (type !== "application/json" && !(receipt && type === receiptType))
      return response("Unexpected upstream response", 502);
    const output = new Headers({ "Content-Type": type });
    if (receipt) output.set("X-Purva-Receipt", "verified-v1");
    if (type === "application/pdf")
      output.set(
        "Content-Disposition",
        'attachment; filename="PurvaPhalguni-payment-receipt.pdf"',
      );
    const retry = upstream.headers.get("retry-after");
    if (retry && /^\d{1,6}$/.test(retry)) output.set("Retry-After", retry);
    let payload: ArrayBuffer | null = null;
    if (request.method !== "HEAD") {
      const reader = upstream.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      if (reader)
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 4 * BODY_LIMIT) {
            await reader.cancel();
            return response("Upstream response too large", 502);
          }
          chunks.push(part.value);
        }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      payload = bytes.buffer;
    }
    return response(payload, upstream.status, output);
  } catch {
    return response(
      "Staging upstream unavailable",
      controller.signal.aborted ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }
}
export default {
  fetch: (request: Request, env: ProxyEnvironment) =>
    stagingProxy(request, env),
};
