import test from "node:test";
import assert from "node:assert/strict";
import { proxyProductionApi, productionApiOrigin } from "../../deploy/production/apiProxy";
const env = { PRODUCTION_API_ORIGIN: "https://purvaphalguni-api-production.onrender.com" };
const request = (path = "/api/bookings", init: RequestInit = {}) => new Request("https://purvaphalguni-production.pages.dev" + path, init);

test("accepts only a bare HTTPS Render service origin", () => {
  assert.equal(productionApiOrigin(env.PRODUCTION_API_ORIGIN)?.origin, env.PRODUCTION_API_ORIGIN);
  for (const value of [undefined, "http://api.onrender.com", "https://api.onrender.com/path",
    "https://user:pass@api.onrender.com", "https://api.onrender.com.evil.test",
    "https://api.example.com", "https://api.onrender.com?x=1"]) assert.equal(productionApiOrigin(value), null);
});
test("fails closed when upstream configuration is absent or invalid", async () => {
  assert.equal((await proxyProductionApi(request(), {})).status, 503);
  assert.equal((await proxyProductionApi(request(), { PRODUCTION_API_ORIGIN: "http://localhost:3000" })).status, 503);
});
test("only API paths and supported methods are proxied", async () => {
  assert.equal((await proxyProductionApi(request("/private"), env)).status, 404);
  assert.equal((await proxyProductionApi(request("/api/bookings", { method: "CUSTOM" }), env)).status, 405);
});
test("forwards auth and origin while stripping cookies and spoofed forwarding headers", async () => {
  let capturedUrl = ""; let capturedInit: RequestInit | undefined;
  const fetcher: typeof fetch = async (input, init) => {
    capturedUrl = String(input); capturedInit = init;
    return new Response(JSON.stringify({ ok: true }), { status: 201, headers: { "Content-Type": "application/json" } });
  };
  const response = await proxyProductionApi(request("/api/bookings?source=client", {
    method: "POST", headers: { Authorization: "Bearer firebase-id-token", "Content-Type": "application/json",
      Cookie: "session_token=must-not-cross", "X-Forwarded-For": "127.0.0.1", Origin: "https://purvaphalguni-production.pages.dev" },
    body: JSON.stringify({ serviceCode: "A" }),
  }), env, fetcher);
  assert.equal(response.status, 201);
  assert.equal(capturedUrl, env.PRODUCTION_API_ORIGIN + "/api/bookings?source=client");
  const forwarded = new Headers(capturedInit?.headers);
  assert.equal(forwarded.get("authorization"), "Bearer firebase-id-token");
  assert.equal(forwarded.get("origin"), "https://purvaphalguni-production.pages.dev");
  assert.equal(forwarded.get("cookie"), null); assert.equal(forwarded.get("x-forwarded-for"), null);
  assert.equal(capturedInit?.redirect, "manual");
});
test("rejects redirects and non-JSON upstream responses", async () => {
  const redirect = await proxyProductionApi(request(), env, async () => new Response(null, { status: 302, headers: { Location: "https://attacker.example" } }));
  assert.equal(redirect.status, 502);
  const html = await proxyProductionApi(request(), env, async () => new Response("<html>login</html>", { status: 200, headers: { "Content-Type": "text/html" } }));
  assert.equal(html.status, 502);
});
test("bounds request and response sizes", async () => {
  const tooLargeRequest = await proxyProductionApi(request("/api/bookings", { method: "POST", body: "x".repeat(1024 * 1024 + 1) }), env);
  assert.equal(tooLargeRequest.status, 413);
  const tooLargeResponse = await proxyProductionApi(request(), env, async () => new Response("x".repeat(4 * 1024 * 1024 + 1), { headers: { "Content-Type": "application/json" } }));
  assert.equal(tooLargeResponse.status, 502);
});
test("HEAD responses do not expose upstream headers", async () => {
  const response = await proxyProductionApi(request("/api/health", { method: "HEAD" }), env, async () => new Response(null, { status: 200, headers: { "Set-Cookie": "secret=1" } }));
  assert.equal(response.status, 200); assert.equal(response.headers.get("set-cookie"), null); assert.equal(await response.text(), "");
});

test("passes only server-verified payment receipt PDF and HTML formats", async () => {
  const pdf = await proxyProductionApi(
    request("/api/bookings/booking-123/payment-receipt?format=pdf"),
    env,
    async () => new Response("%PDF-synthetic", {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "X-Purva-Receipt": "verified-v1",
      },
    }),
  );

  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("x-purva-receipt"), "verified-v1");
  assert.equal(
    pdf.headers.get("content-disposition"),
    'attachment; filename="PurvaPhalguni-payment-receipt.pdf"',
  );

  const html = await proxyProductionApi(
    request("/api/bookings/booking-123/payment-receipt?format=html"),
    env,
    async () => new Response("<!doctype html><p>Receipt</p>", {
      status: 200,
      headers: {
        "Content-Type": "text/html",
        "X-Purva-Receipt": "verified-v1",
      },
    }),
  );

  assert.equal(html.status, 200);
  assert.equal(html.headers.get("x-purva-receipt"), "verified-v1");

  const forged = await proxyProductionApi(
    request("/api/bookings/booking-123/payment-receipt?format=pdf"),
    env,
    async () => new Response("%PDF-synthetic", {
      status: 200,
      headers: { "Content-Type": "application/pdf" },
    }),
  );

  assert.equal(forged.status, 502);
});

test("passes signed acknowledgement PDFs only with the server issuance marker", async () => {
  const response = await proxyProductionApi(
    request("/api/bookings/booking-123/receipt/issuance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
    env,
    async () => new Response("%PDF-synthetic", {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "X-Purva-Acknowledgement": "issued-v1",
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-purva-acknowledgement"), "issued-v1");
});

test("preserves bounded retry guidance for rate-limited requests", async () => {
  const response = await proxyProductionApi(
    request(),
    env,
    async () => new Response(JSON.stringify({ error: "slow down" }), {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": "60",
      },
    }),
  );

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "60");
});


test("routes booking draft reads and saves through the production API origin", async () => {
  const forwarded: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    forwarded.push(String(input) + " " + String(init?.method || "GET"));
    return new Response(JSON.stringify({ draft: null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const read = await proxyProductionApi(request("/api/bookings/draft"), env, fetcher);
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), { draft: null });

  const save = await proxyProductionApi(request("/api/bookings/draft", {
    method: "PUT",
    headers: { Authorization: "Bearer firebase-id-token", "Content-Type": "application/json" },
    body: JSON.stringify({ publicReference: "PF26-ABCDEFGH", revision: 0, fields: {} }),
  }), env, fetcher);
  assert.equal(save.status, 200);
  assert.deepEqual(forwarded, [
    env.PRODUCTION_API_ORIGIN + "/api/bookings/draft GET",
    env.PRODUCTION_API_ORIGIN + "/api/bookings/draft PUT",
  ]);
});
