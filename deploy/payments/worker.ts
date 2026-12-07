/**
 * Cloudflare Worker entry for the payment gateway. It owns the complete
 * payment-critical execution path: authentication, ownership, provider
 * checkout, independent verification, signed webhooks and atomic settlement.
 * It never depends on the application server being awake.
 */
import { paymentGatewayConfig, type PaymentGatewayConfig } from "./config";
import { verifyFirebaseIdToken } from "./auth";
import {
  corsHeaders,
  errorResponse,
  jsonResponse,
  originAllowed,
  readJsonBody,
} from "./http";
import { PaymentGatewayError } from "./errors";
import { CashfreeAdapter } from "./provider/cashfree";
import type { PaymentProviderAdapter } from "./provider/types";
import { FirestoreRest } from "./firestore";
import { FirestorePaymentStore } from "./store/firestoreStore";
import { PaymentGatewayService } from "./service";
import type { PaymentStore } from "./store/types";
import { sha256Base64Url } from "./crypto";
import type { WorkerBindings } from "./types";

const SESSION_PATH = /^\/v1\/payment-sessions\/(pg_[A-Za-z0-9_-]{16,64})$/;

export interface PaymentWorkerOptions {
  config: PaymentGatewayConfig;
  store: PaymentStore;
  provider?: PaymentProviderAdapter;
  verifyToken?: (token: string | undefined) => Promise<string>;
  clock?: () => Date;
  fetchImpl?: typeof fetch;
}

function requestHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "referrer-policy": "no-referrer",
    ...extra,
  };
}

function bearerToken(request: Request): string | undefined {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9._~+/=-]{20,4096})$/.exec(header);
  return match?.[1];
}

async function clientKey(request: Request, secret: string): Promise<string> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ??
    "unknown";
  const digest = await sha256Base64Url(`${secret}\u0000${ip}`);
  return digest.slice(0, 24);
}

export function createPaymentWorker(
  options: PaymentWorkerOptions,
): (request: Request) => Promise<Response> {
  const { config } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const provider =
    options.provider ??
    new CashfreeAdapter({
      mode: config.environment,
      apiOrigin: config.apiOrigin,
      checkoutOrigin: config.checkoutOrigin,
      clientId: config.keyId,
      clientSecret: config.keySecret,
      webhookSecret: config.webhookSecret,
      // Cashfree's classic Payments webhook signature uses the App Secret.
      // Keep the endpoint-specific secret as the primary key and accept the
      // App Secret as a compatibility key for dashboard/API delivery modes.
      webhookSecrets: [config.keySecret],
      apiVersion: config.apiVersion,
      fetch: fetchImpl,
      now: options.clock ? () => options.clock!().getTime() : undefined,
    });
  const service = new PaymentGatewayService({
    config,
    store: options.store,
    provider,
    now: options.clock,
  });
  const authenticate =
    options.verifyToken ??
    ((token: string | undefined) =>
      verifyFirebaseIdToken(token, {
        projectId: config.firebase.projectId,
        fetch: fetchImpl,
        clock: options.clock ? () => options.clock!().getTime() : undefined,
      }));

  return async function handle(request: Request): Promise<Response> {
    const now = options.clock?.() ?? new Date();
    const cors = corsHeaders(request, config.allowedOrigins);
    const headers = requestHeaders(cors);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      if (!originAllowed(request, config.allowedOrigins))
        return jsonResponse(403, { error: { code: "forbidden" } }, headers);
      return new Response(null, { status: 204, headers });
    }

    try {
      if (path === "/healthz") {
        if (request.method !== "GET")
          return jsonResponse(405, { error: { code: "method_not_allowed" } }, headers);
        return jsonResponse(
          200,
          {
            ok: true,
            environment: config.environment,
            protocol: provider.protocol,
          },
          headers,
        );
      }

      if (path === "/v1/payment-webhooks") {
        // Cashfree's dashboard endpoint test may probe reachability before
        // sending a signed event. GET/HEAD only prove the route is reachable;
        // they never process or mutate payment state.
        if (request.method === "GET" || request.method === "HEAD") {
          const body = request.method === "HEAD"
            ? null
            : JSON.stringify({ ok: true, endpoint: "payment-webhooks" });
          return new Response(body, {
            status: 200,
            headers: requestHeaders({
              ...cors,
              "content-type": "application/json; charset=utf-8",
            }),
          });
        }
        if (request.method !== "POST")
          return jsonResponse(405, { error: { code: "method_not_allowed" } }, headers);
        if (request.headers.get("origin"))
          return jsonResponse(403, { error: { code: "forbidden" } }, headers);
        const rawBody = await request.text();
        if (rawBody.length > 256 * 1024)
          throw new PaymentGatewayError(413, "payload_too_large", "Request too large.");
        const result = await service.webhook(rawBody, request.headers);
        return jsonResponse(200, result, headers);
      }

      if (!originAllowed(request, config.allowedOrigins))
        throw new PaymentGatewayError(403, "forbidden", "Origin not allowed.");

      if (path === "/v1/payment-sessions") {
        if (request.method !== "POST")
          return jsonResponse(405, { error: { code: "method_not_allowed" } }, headers);
        const body = (await readJsonBody(request)) as Record<string, unknown>;
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).some((key) => key !== "bookingId") ||
          typeof body.bookingId !== "string"
        )
          throw new PaymentGatewayError(400, "invalid_request", "Invalid request.");
        const uid = await authenticate(bearerToken(request));
        const view = await service.initiate({
          uid,
          bookingId: body.bookingId,
          idempotencyKey: request.headers.get("idempotency-key") ?? "",
          clientKey: await clientKey(request, config.webhookSecret),
        });
        return jsonResponse(201, view, headers);
      }

      const sessionMatch = SESSION_PATH.exec(path);
      if (sessionMatch) {
        const uid = await authenticate(bearerToken(request));
        if (request.method === "GET") {
          const view = await service.status(uid, sessionMatch[1]);
          return jsonResponse(200, view, headers);
        }
        if (path.endsWith("/verify")) {
          // Handled by the verify route below; keep the session matcher strict.
          return jsonResponse(404, { error: { code: "not_found" } }, headers);
        }
        return jsonResponse(405, { error: { code: "method_not_allowed" } }, headers);
      }

      const verifyMatch = /^\/v1\/payment-sessions\/(pg_[A-Za-z0-9_-]{16,64})\/verify$/.exec(
        path,
      );
      if (verifyMatch) {
        if (request.method !== "POST")
          return jsonResponse(405, { error: { code: "method_not_allowed" } }, headers);
        const uid = await authenticate(bearerToken(request));
        const body = await readJsonBody(request);
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).length > 0
        )
          throw new PaymentGatewayError(
            400,
            "invalid_request",
            "Verification accepts no client-supplied payment data.",
          );
        const view = await service.verify(uid, verifyMatch[1]);
        return jsonResponse(200, view, headers);
      }

      return jsonResponse(404, { error: { code: "not_found" } }, headers);
    } catch (error) {
      void now;
      return errorResponse(error, headers);
    }
  };
}

/**
 * One service per distinct environment configuration for the life of the
 * isolate: the Firestore REST client keeps its service-account token and
 * signing-key caches, so rebuilding it per request would redo that work.
 * Only immutable configuration is cached — never request, customer or
 * payment state, which stays isolated per request.
 *
 * The key is a SHA-256 fingerprint of the complete configuration, including
 * the Firebase private key, so rotated credentials can never reuse a
 * Firestore client built with an earlier key. No secret material is stored
 * or logged as a cache key.
 */
type PaymentHandler = (request: Request) => Promise<Response>;

const HANDLER_CACHE_LIMIT = 8;
const handlerCache = new Map<string, PaymentHandler>();

export async function handlerCacheKey(
  config: PaymentGatewayConfig,
): Promise<string> {
  return sha256Base64Url(
    JSON.stringify({
      environment: config.environment,
      apiOrigin: config.apiOrigin,
      apiVersion: config.apiVersion,
      keyId: config.keyId,
      keySecret: config.keySecret,
      webhookSecret: config.webhookSecret,
      checkoutReturnUrl: config.checkoutReturnUrl,
      checkoutOrigin: config.checkoutOrigin,
      allowedOrigins: config.allowedOrigins,
      limits: config.limits,
      firebase: config.firebase,
    }),
  );
}

/** Diagnostics only: the number of cached handlers in this isolate. */
export function handlerCacheSize(): number {
  return handlerCache.size;
}

async function buildFromEnvironment(
  config: PaymentGatewayConfig,
): Promise<PaymentHandler> {
  const cacheKey = await handlerCacheKey(config);
  const cached = handlerCache.get(cacheKey);
  if (cached) return cached;
  const firestore = new FirestoreRest({
    projectId: config.firebase.projectId,
    clientEmail: config.firebase.clientEmail,
    privateKey: config.firebase.privateKey,
    fetch,
  });
  const handler = createPaymentWorker({
    config,
    store: new FirestorePaymentStore(firestore),
  });
  if (handlerCache.size >= HANDLER_CACHE_LIMIT) {
    const oldest = handlerCache.keys().next().value;
    if (oldest !== undefined) handlerCache.delete(oldest);
  }
  handlerCache.set(cacheKey, handler);
  return handler;
}

/**
 * Hand-off page for Cashfree hosted checkout. Cashfree's web integration opens
 * its checkout from the payment session with their JavaScript SDK, so the
 * Worker serves that page itself: no application server (Render) is involved,
 * and the session id travels in the URL fragment, which browsers never send to
 * a server or in a Referer header.
 */
const CHECKOUT_PATH = /^\/v1\/checkout\/(pg_[A-Za-z0-9_-]{16,64})$/;

function checkoutHandoff(
  request: Request,
  config: PaymentGatewayConfig,
): Response | null {
  const url = new URL(request.url);
  if (!CHECKOUT_PATH.test(url.pathname)) return null;
  const headers = requestHeaders({
    "content-type": "text/html; charset=utf-8",
    "x-frame-options": "DENY",
  });
  if (request.method !== "GET")
    return jsonResponse(
      405,
      { error: { code: "method_not_allowed" } },
      headers,
    );
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const mode = config.environment === "production" ? "production" : "sandbox";
  headers["content-security-policy"] = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' https://sdk.cashfree.com`,
    "connect-src https://*.cashfree.com",
    "img-src https://*.cashfree.com data:",
    "style-src 'unsafe-inline'",
    "frame-src https://*.cashfree.com",
    "form-action https://*.cashfree.com",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Secure payment</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#20303c;background:#faf7f2}p{font-size:1rem}</style>
</head>
<body>
<p id="status" role="status">Opening secure payment…</p>
<script src="https://sdk.cashfree.com/js/v3/cashfree.js"></script>
<script nonce="${nonce}">
(function () {
  var status = document.getElementById("status");
  var params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  var sessionId = params.get("session");
  window.history.replaceState(null, "", window.location.pathname);
  if (!sessionId) { status.textContent = "This payment link is incomplete."; return; }
  if (typeof window.Cashfree !== "function") { status.textContent = "Secure payment could not load. Please try again."; return; }
  try {
    var cashfree = window.Cashfree({ mode: "${mode}" });
    cashfree.checkout({ paymentSessionId: sessionId, redirectTarget: "_self" });
  } catch (error) {
    status.textContent = "Secure payment could not start. Please try again.";
  }
})();
</script>
</body>
</html>`;
  return new Response(html, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: WorkerBindings): Promise<Response> {
    const config = paymentGatewayConfig(env);
    if (!config)
      return jsonResponse(
        503,
        {
          error: {
            code: "payment_gateway_unconfigured",
            message: "Payment is temporarily unavailable.",
          },
        },
        requestHeaders({ "retry-after": "30" }),
      );
    const handoff = checkoutHandoff(request, config);
    if (handoff) return handoff;
    const handler = await buildFromEnvironment(config);
    return handler(request);
  },
};
