/**
 * Fixed-origin Pages-to-Render API bridge for production.
 * Only /api routes are forwarded. Cookies and caller forwarding headers are stripped.
 */
export interface ProductionApiEnvironment { PRODUCTION_API_ORIGIN?: string; }
type Fetcher = typeof fetch;
const MAX_REQUEST_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const PAYMENT_RECEIPT = /^\/api\/bookings\/[a-zA-Z0-9_-]{1,128}\/payment-receipt$/;
const SIGNED_ACKNOWLEDGEMENT = /^\/api\/bookings\/[a-zA-Z0-9_-]{1,128}\/receipt\/issuance$/;

function json(status: number, code: string): Response {
  return new Response(JSON.stringify({ success: false, error: { code } }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function readBounded(stream: ReadableStream<Uint8Array> | null, limit: number): Promise<ArrayBuffer | null> {
  if (!stream) return new ArrayBuffer(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes.buffer;
}

export function productionApiOrigin(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.origin !== value || parsed.username || parsed.password ||
        parsed.pathname !== "/" || parsed.search || parsed.hash ||
        !/^[a-z0-9-]+\.onrender\.com$/i.test(parsed.hostname)) return null;
    return parsed;
  } catch { return null; }
}

export async function proxyProductionApi(request: Request, env: ProductionApiEnvironment, fetcher: Fetcher = fetch): Promise<Response> {
  const incoming = new URL(request.url);
  if (incoming.pathname !== "/api" && !incoming.pathname.startsWith("/api/")) return json(404, "ENDPOINT_NOT_FOUND");
  if (!ALLOWED_METHODS.has(request.method)) return json(405, "METHOD_NOT_ALLOWED");
  const upstream = productionApiOrigin(env.PRODUCTION_API_ORIGIN);
  if (!upstream) return json(503, "PRODUCTION_API_NOT_CONFIGURED");

  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) return json(413, "REQUEST_TOO_LARGE");
  let body: ArrayBuffer | undefined;
  if (!["GET", "HEAD"].includes(request.method)) {
    body = await readBounded(request.body, MAX_REQUEST_BYTES) ?? undefined;
    if (!body) return json(413, "REQUEST_TOO_LARGE");
  }

  const headers = new Headers();
  for (const name of ["authorization", "content-type", "idempotency-key", "accept"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const origin = request.headers.get("origin");
  if (origin) headers.set("origin", origin);

  try {
    const response = await fetcher(new URL(incoming.pathname + incoming.search, upstream), {
      method: request.method, headers, body, redirect: "manual", cache: "no-store",
      signal: AbortSignal.timeout(65000),
    });
    if (response.status >= 300 && response.status < 400) return json(502, "UPSTREAM_REDIRECT_REJECTED");
    if (request.method === "HEAD" || response.status === 204 || response.status === 304) {
      return new Response(null, { status: response.status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }

    const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const isPaymentReceipt = request.method === "GET" && PAYMENT_RECEIPT.test(incoming.pathname) &&
      response.ok && response.headers.get("x-purva-receipt") === "verified-v1";
    const isAcknowledgement = request.method === "POST" && SIGNED_ACKNOWLEDGEMENT.test(incoming.pathname) &&
      response.ok && response.headers.get("x-purva-acknowledgement") === "issued-v1";
    const expectedReceiptType = incoming.searchParams.get("format") === "html" ? "text/html" : "application/pdf";
    const trustedReceipt = isPaymentReceipt && contentType === expectedReceiptType;
    const trustedAcknowledgement = isAcknowledgement && contentType === "application/pdf";
    if (contentType !== "application/json" && !trustedReceipt && !trustedAcknowledgement) {
      return json(502, "UPSTREAM_RESPONSE_INVALID");
    }

    const payload = await readBounded(response.body, MAX_RESPONSE_BYTES);
    if (payload === null) return json(502, "UPSTREAM_RESPONSE_TOO_LARGE");
    const output = new Headers({
      "Content-Type": response.headers.get("content-type") || "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (trustedReceipt) {
      output.set("X-Purva-Receipt", "verified-v1");
      if (contentType === "application/pdf") output.set("Content-Disposition", 'attachment; filename="PurvaPhalguni-payment-receipt.pdf"');
    }
    if (trustedAcknowledgement) {
      output.set("X-Purva-Acknowledgement", "issued-v1");
      output.set("Content-Disposition", 'attachment; filename="PurvaPhalguni-service-acknowledgement.pdf"');
    }
    const retry = response.headers.get("retry-after");
    if (retry && /^\d{1,6}$/.test(retry)) output.set("Retry-After", retry);
    return new Response(payload, { status: response.status, headers: output });
  } catch { return json(503, "PRODUCTION_API_UNAVAILABLE"); }
}
