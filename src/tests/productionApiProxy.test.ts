/**
 * Fixed-origin Pages-to-Render API bridge for production.
 * Only /api routes are forwarded. Cookies and caller forwarding headers are stripped.
 */
export interface ProductionApiEnvironment { PRODUCTION_API_ORIGIN?: string; }
type Fetcher = typeof fetch;
const MAX_REQUEST_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

function json(status: number, code: string): Response {
  return new Response(JSON.stringify({ success: false, error: { code } }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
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
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_REQUEST_BYTES) return json(413, "REQUEST_TOO_LARGE");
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
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) return json(502, "UPSTREAM_RESPONSE_INVALID");
    const payload = await response.arrayBuffer();
    if (payload.byteLength > MAX_RESPONSE_BYTES) return json(502, "UPSTREAM_RESPONSE_TOO_LARGE");
    return new Response(payload, { status: response.status, headers: {
      "Content-Type": contentType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return json(503, "PRODUCTION_API_UNAVAILABLE"); }
}


test("passes only server-verified payment receipt PDF and HTML formats", async () => {
  const pdf = await proxyProductionApi(request("/api/bookings/booking-123/payment-receipt?format=pdf"), env, async () =>
    new Response("%PDF-synthetic", { status: 200, headers: { "Content-Type": "application/pdf", "X-Purva-Receipt": "verified-v1" } }));
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("x-purva-receipt"), "verified-v1");
  assert.equal(pdf.headers.get("content-disposition"), 'attachment; filename="PurvaPhalguni-payment-receipt.pdf"');

  const html = await proxyProductionApi(request("/api/bookings/booking-123/payment-receipt?format=html"), env, async () =>
    new Response("<!doctype html><p>Receipt</p>", { status: 200, headers: { "Content-Type": "text/html", "X-Purva-Receipt": "verified-v1" } }));
  assert.equal(html.status, 200);
  assert.equal(html.headers.get("x-purva-receipt"), "verified-v1");

  const forged = await proxyProductionApi(request("/api/bookings/booking-123/payment-receipt?format=pdf"), env, async () =>
    new Response("%PDF-synthetic", { status: 200, headers: { "Content-Type": "application/pdf" } }));
  assert.equal(forged.status, 502);
});

test("passes signed acknowledgement PDFs only with the server issuance marker", async () => {
  const response = await proxyProductionApi(request("/api/bookings/booking-123/receipt/issuance", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), env, async () =>
    new Response("%PDF-synthetic", { status: 200, headers: { "Content-Type": "application/pdf", "X-Purva-Acknowledgement": "issued-v1" } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-purva-acknowledgement"), "issued-v1");
});

test("preserves bounded retry guidance for rate-limited requests", async () => {
  const response = await proxyProductionApi(request(), env, async () =>
    new Response(JSON.stringify({ error: "slow down" }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60" } }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "60");
});
