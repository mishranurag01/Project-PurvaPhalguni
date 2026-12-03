import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import example from "../../deploy/staging/config.example.json";
import production from "../../firebase-applet-config.json";
import {
  stagingConfig,
  requireStagingRuntime,
} from "../../deploy/staging/config";
import worker, {
  stagingProxy,
  type ProxyEnvironment,
} from "../../deploy/staging/proxy";
import { BODY_LIMIT, stagingRoute } from "../../deploy/staging/policy";
import { createStagingApp } from "../server/stagingApp";

const token = "a".repeat(48); // Synthetic test canary only.
const origin = example.studioOrigin;
const proxyEnv: ProxyEnvironment = {
  STAGING_API_ORIGIN: example.apiOrigin,
  STAGING_FRONTEND_ORIGINS: `${example.websiteOrigin},${origin}`,
  STAGING_PROXY_TOKEN: token,
  ASSETS: { fetch: async () => new Response("static") },
};
const runtime = {
  NODE_ENV: "production",
  FIREBASE_PROJECT_ID: example.firebase.projectId,
  STAGING_FIREBASE_PROJECT_ID: example.firebase.projectId,
  STAGING_PROXY_TOKEN: token,
  STAGING_FRONTEND_ORIGINS: proxyEnv.STAGING_FRONTEND_ORIGINS,
  STUDIO_BACKEND_ENABLED: "false",
  NOTIFICATION_DELIVERY_ENABLED: "false",
  NOTIFICATION_RECOVERY_ENABLED: "false",
};
test("staging configuration rejects production, emulator, origin and private-key mistakes", () => {
  assert.equal(
    stagingConfig(example).firebase.projectId,
    example.firebase.projectId,
  );
  for (const change of [
    { firebase: { ...example.firebase, projectId: production.projectId } },
    { firebase: { ...example.firebase, projectId: "demo-purvaphalguni" } },
    { firebase: { ...example.firebase, private_key: "secret" } },
    { websiteOrigin: "https://purvaphalguni-test.pages.dev" },
    { websiteOrigin: "https://purvaphalguni.com" },
    { websiteOrigin: "https://127.0.0.1" },
    { studioOrigin: "http://studio.example.com" },
    { apiOrigin: origin },
    { apiOrigin: "https://user:password@api.example.com" },
    { apiOrigin: "https://api.example.com/path" },
    { secret: "not-public" },
  ])
    assert.throws(() => stagingConfig({ ...example, ...change }));
  assert.equal(requireStagingRuntime(runtime).length, 2);
  for (const change of [
    { NODE_ENV: "development" },
    { FIREBASE_PROJECT_ID: production.projectId },
    { FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099" },
    { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" },
    { GOOGLE_APPLICATION_CREDENTIALS: "/secret.json" },
    { FIREBASE_SERVICE_ACCOUNT_JSON: "{}" },
    { GOOGLE_CLOUD_PROJECT: production.projectId },
    { STAGING_PROXY_TOKEN: "short" },
    { NOTIFICATION_DELIVERY_ENABLED: "true" },
    { NOTIFICATION_RECOVERY_ENABLED: "true" },
    { STUDIO_UPI_ACCOUNT_IDS: "live-account" },
    { STUDIO_BACKEND_ENABLED: undefined },
  ])
    assert.throws(() => requireStagingRuntime({ ...runtime, ...change }));
});
test("staging route surface excludes prototype auth, payment providers, workers and unknown paths", () => {
  for (const path of [
    "/api/auth/login",
    "/api/admin/settings",
    "/api/clients/client",
    "/api/razorpay",
    "/api/studio/send",
    "/api/notifications/dispatch",
    "/api/studio/session/extra",
    "/api/studio/%2fsecret",
  ])
    for (const method of ["GET", "POST", "PUT", "DELETE"])
      assert.equal(stagingRoute(path, method), false);
  assert.equal(stagingRoute("/api/studio/session", "POST"), false);
  assert.equal(
    stagingRoute("/api/studio/administration/settings", "PUT"),
    true,
  );
  assert.equal(stagingRoute("/api/bookings", "POST"), true);
});
test("edge proxy forwards only the fixed target, bearer identity and JSON; strips cookies and untrusted headers", async () => {
  let captured: Request | undefined;
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    captured = new Request(input, init);
    return new Response(JSON.stringify({ error: "conflict" }), {
      status: 409,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": "private=canary",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public",
        "Retry-After": "60",
      },
    });
  };
  const result = await stagingProxy(
    new Request(
      origin +
        "/api/studio/administration/settings?upstream=https://evil.example",
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer fixture",
          Cookie: "private=fixture",
          "X-Staging-Proxy-Token": "forged",
          "X-Forwarded-For": "forged",
        },
        body: '{"value":"fixture"}',
      },
    ),
    proxyEnv,
    fetcher,
  );
  assert.equal(new URL(captured!.url).origin, example.apiOrigin);
  assert.equal(captured!.headers.get("authorization"), "Bearer fixture");
  assert.equal(captured!.headers.get("x-staging-proxy-token"), token);
  assert.equal(captured!.headers.get("origin"), origin);
  for (const header of ["cookie", "x-forwarded-for"])
    assert.equal(captured!.headers.get(header), null);
  assert.equal(await captured!.text(), '{"value":"fixture"}');
  assert.equal(result.status, 409);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.headers.get("retry-after"), "60");
  assert.equal(result.headers.get("set-cookie"), null);
  assert.equal(result.headers.get("access-control-allow-origin"), null);
  assert.equal(await result.text(), '{"error":"conflict"}');
});
test("proxy fails closed before fetch for origin, route, configuration, type and chunked size errors", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    throw new Error("Must not fetch");
  };
  const cases: [Request, ProxyEnvironment, number][] = [
    [new Request(origin + "/api/auth/login"), proxyEnv, 404],
    [
      new Request(origin + "/api/studio/session", {
        headers: { Origin: "https://evil.example" },
      }),
      proxyEnv,
      403,
    ],
    [new Request("https://evil.example/api/studio/session"), proxyEnv, 503],
    [
      new Request(origin + "/api/studio/session"),
      { ...proxyEnv, STAGING_API_ORIGIN: "http://127.0.0.1:8080" },
      503,
    ],
    [
      new Request(origin + "/api/studio/session"),
      { ...proxyEnv, STAGING_PROXY_TOKEN: "" },
      503,
    ],
    [
      new Request(origin + "/api/bookings", { method: "POST", body: "text" }),
      proxyEnv,
      415,
    ],
    [
      new Request(origin + "/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "a".repeat(BODY_LIMIT + 1),
      }),
      proxyEnv,
      413,
    ],
  ];
  for (const [request, env, status] of cases)
    assert.equal((await stagingProxy(request, env, fetcher)).status, status);
  assert.equal(calls, 0);
  assert.equal(
    await (await worker.fetch(new Request(origin + "/"), proxyEnv)).text(),
    "static",
  );
});
test("proxy never follows redirects or returns SPA HTML and hides upstream errors", async () => {
  for (const [upstream, expected] of [
    [
      new Response(null, {
        status: 302,
        headers: { Location: "https://evil.example" },
      }),
      502,
    ],
    [
      new Response("<html>SPA</html>", {
        headers: { "Content-Type": "text/html" },
      }),
      502,
    ],
    [
      new Response('{"error":"denied"}', {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
      401,
    ],
  ] as const) {
    const result = await stagingProxy(
      new Request(origin + "/api/studio/session"),
      proxyEnv,
      async (_url, init) => {
        assert.equal(init!.redirect, "manual");
        return upstream;
      },
    );
    assert.equal(result.status, expected);
    assert.equal(result.headers.get("location"), null);
  }
  const failed = await stagingProxy(
    new Request(origin + "/api/studio/session"),
    proxyEnv,
    async () => {
      throw new Error("PRIVATE_CREDENTIAL_CANARY");
    },
  );
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /PRIVATE_CREDENTIAL_CANARY/);
});
test("dedicated Node app blocks direct ingress and legacy routes; shared gate and Firebase identity remain required", async () => {
  const previous = process.env.STUDIO_BACKEND_ENABLED;
  process.env.STUDIO_BACKEND_ENABLED = "false";
  let server: Server | undefined;
  try {
    const app = createStagingApp(token, [origin, example.websiteOrigin]);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
    });
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const headers = { "X-Staging-Proxy-Token": token, Origin: origin };
    const health = await fetch(base + "/healthz");
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "process-ready" });
    assert.equal((await fetch(base + "/api/studio/session")).status, 403);
    assert.equal(
      (
        await fetch(base + "/api/studio/session", {
          headers: { ...headers, Origin: "https://evil.example" },
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(base + "/api/auth/login", { headers, method: "POST" }))
        .status,
      404,
    );
    const disabled = await fetch(base + "/api/studio/session", { headers });
    assert.equal(disabled.status, 503);
    assert.equal(disabled.headers.get("cache-control"), "no-store");
    process.env.STUDIO_BACKEND_ENABLED = "true";
    assert.equal(
      (await fetch(base + "/api/studio/session", { headers })).status,
      401,
    );
  } finally {
    if (previous === undefined) delete process.env.STUDIO_BACKEND_ENABLED;
    else process.env.STUDIO_BACKEND_ENABLED = previous;
    await new Promise<void>((resolve, reject) =>
      server
        ? server.close((error) => (error ? reject(error) : resolve()))
        : resolve(),
    );
  }
});

test('receipt ingress permits bounded verified PDF/print responses only on the owner-authorized receipt route', async()=>{
  const path='/api/bookings/synthetic/payment-receipt';
  assert.equal(stagingRoute(path,'GET'),true);assert.equal(stagingRoute(path,'POST'),false);
  for(const [format,type,body] of [['pdf','application/pdf','%PDF-synthetic'],['html','text/html','<!doctype html><title>Receipt</title>']]) {
    const request=new Request(origin+path+'?format='+format,{headers:{Authorization:'Bearer synthetic'}});
    const result=await stagingProxy(request,proxyEnv,async()=>new Response(body,{headers:{'Content-Type':type,'X-Purva-Receipt':'verified-v1'}}));
    assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),type);assert.equal(result.headers.get('cache-control'),'no-store');assert.equal(await result.text(),body);
    const fallback=await stagingProxy(request,proxyEnv,async()=>new Response(body,{headers:{'Content-Type':type}}));
    assert.equal(fallback.status,502);
  }
  const foreign=await stagingProxy(new Request(origin+'/api/client-profile'),proxyEnv,async()=>new Response('%PDF-synthetic',{headers:{'Content-Type':'application/pdf','X-Purva-Receipt':'verified-v1'}}));
  assert.equal(foreign.status,502);
});

 test("draft ingress forwards only exact GET/PUT with owner authentication and no cookies",async()=>{
  for(const method of ["GET","PUT"]) {
    assert.equal(stagingRoute("/api/bookings/draft",method),true);
    let calls=0;
    const result=await stagingProxy(new Request(origin+"/api/bookings/draft",{method,headers:{Authorization:"Bearer synthetic-owner",Cookie:"untrusted=cookie","Content-Type":"application/json"},...(method==="PUT"?{body:JSON.stringify({revision:0})}:{})}),proxyEnv,async(input,init)=>{
      calls++;
      assert.equal(String(input),example.apiOrigin+"/api/bookings/draft");
      assert.equal(new Headers(init?.headers).get("authorization"),"Bearer synthetic-owner");
      assert.equal(new Headers(init?.headers).get("cookie"),null);
      return new Response('{}',{headers:{"Content-Type":"application/json"}});
    });
    assert.equal(result.status,200);assert.equal(calls,1);
    assert.equal(result.headers.get("Cache-Control"),"no-store");
  }
  for(const path of ["/api/bookings/draft/other","/api/bookings/draft/","/api/bookings/%64raft"])
    assert.equal(stagingRoute(path,"PUT"),false);
  for(const method of ["POST","PATCH","DELETE"])assert.equal(stagingRoute("/api/bookings/draft",method),false);
});

test("Firebase web configuration keeps its API key out of version control", () => {
  assert.equal(Object.hasOwn(production, "apiKey"), false);
  const clientSource = readFileSync(new URL("../services/firebase.ts", import.meta.url), "utf8");
  assert.match(clientSource, /VITE_FIREBASE_API_KEY/);
  assert.doesNotMatch(clientSource, /AIza[0-9A-Za-z_-]{35}/);
});
