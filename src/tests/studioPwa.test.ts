import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { StudioSession, type AccessState } from "../../studio/src/session";
import { studioRoute, bookingLink } from "../../studio/src/routes";
import { publicFirebaseConfig } from "../../studio/config";
import { requireStudioEmulators } from "../../scripts/studioEmulatorGuard";
import { connectStudioAndroid } from "../../scripts/studioAndroidConnect";
import { firebaseSignInFailure, sessionVerificationFailure } from "../services/studio/signInDiagnostics";
import {
  publicAssetRequest,
  cacheableResponse,
} from "../../studio/public/cache-policy.js";
test("Android USB forwards only Studio frontends and demo SDK ports to one device", () => {
  const calls: string[][] = [];
  connectStudioAndroid("", (args) => {
    calls.push(args);
  });
  assert.deepEqual(calls, [
    ["-d", "get-state"],
    ...[3100, 3101, 9099, 8080].map((port) => [
      "-d",
      "reverse",
      `tcp:${port}`,
      `tcp:${port}`,
    ]),
  ]);
  const selected: string[][] = [];
  connectStudioAndroid("usb-fixture", (args) => {
    selected.push(args);
  });
  assert.ok(
    selected.every((args) => args[0] === "-s" && args[1] === "usb-fixture"),
  );
});
test("Android setup stops before forwarding on unavailable or unauthorized device", () => {
  let calls = 0;
  assert.throws(
    () =>
      connectStudioAndroid("", () => {
        calls++;
        throw new Error("unauthorized");
      }),
    /unauthorized/,
  );
  assert.equal(calls, 1);
});
const identity = { uid: "admin", email: "admin@example.test", name: "Admin" };
const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(
  verify = async () => ({ uid: "admin", authorized: true }),
  online = true,
  failLogout = false,
) {
  const states: AccessState[] = [];
  let logouts = 0;
  const session = new StudioSession({
    verify,
    online: () => online,
    emit: (s) => states.push(s),
    signOut: async () => {
      logouts++;
      if (failLogout) throw Error("SDK unavailable");
    },
  });
  return { session, states, logouts: () => logouts };
}
test("overlapping focus and visibility checks cannot cancel an in-flight sign-in verification", async () => {
  const states: AccessState[] = [];
  let finish!: (value: { uid: string; authorized: boolean }) => void;
  let calls = 0;
  const session = new StudioSession({
    verify: () => {
      calls += 1;
      return new Promise(resolve => { finish = resolve; });
    },
    online: () => true,
    emit: state => states.push(state),
    signOut: async () => {},
  });
  session.identityChanged(identity);
  await tick();
  assert.equal(calls, 1);
  void session.recheck();
  void session.recheck();
  assert.equal(calls, 1, "concurrent rechecks should share one pending request");
  finish({ uid: identity.uid, authorized: true });
  await tick();
  assert.equal(states.at(-1)?.phase, "authorized");
});

test("PWA access requires matching server identity and current membership", async () => {
  for (const result of [
    { uid: "other", authorized: true },
    { uid: "admin", authorized: false },
  ]) {
    const h = harness(async () => result);
    h.session.identityChanged(identity);
    await tick();
    assert.equal(h.states.at(-1)?.phase, "denied");
    assert.equal(h.logouts(), 1);
  }
});
test("PWA offline and backend failures fail closed", async () => {
  const h = harness(undefined, false);
  h.session.identityChanged(identity);
  await tick();
  assert.equal(h.states.at(-1)?.phase, "offline");
  const e = harness(async () => {
    throw Object.assign(Error("unavailable"), { status: 503 });
  });
  e.session.identityChanged(identity);
  await tick();
  const backendFailure = e.states.at(-1);
  assert.equal(backendFailure?.phase, "error");
  if (backendFailure?.phase === 'error') assert.match(backendFailure.message || '', /HTTP 503/);
});
test('login diagnostics distinguish Firebase credential/config errors from API route failures', () => {
  assert.match(firebaseSignInFailure({ code: 'auth/invalid-credential' }), /Firebase rejected the supplied sign-in credentials/);
  assert.match(firebaseSignInFailure({ code: 'auth/network-request-failed' }), /Firebase Authentication could not be reached/);
  assert.match(firebaseSignInFailure({ code: 'auth/unauthorized-domain' }), /authorized domains/);
  assert.match(firebaseSignInFailure({ code: 'auth/invalid-api-key' }), /STUDIO_FIREBASE_CONFIG_JSON/);
  assert.match(sessionVerificationFailure({ status: 0 }), /network\/CORS errors/);
  assert.match(sessionVerificationFailure({ status: 404 }), /not routed/);
  assert.match(sessionVerificationFailure(Object.assign(new Error('Studio backend is not enabled.'), { status: 503 })), /HTTP 503.*not enabled/);
  assert.match(sessionVerificationFailure({ status: 504 }), /60-second session window/);
  assert.match(sessionVerificationFailure({ status: 502 }), /invalid upstream response/);
  assert.match(sessionVerificationFailure({ status: 403 }), /administrator membership/);
});
test('the documented Studio dev command starts Auth, Firestore, and the local API with the UI', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(packageJson.scripts['dev:studio'], 'npm run studio:local');
  assert.match(packageJson.scripts['studio:local'], /emulators:exec.*studioLocalStack/);
});
test('initial signed-out session never displays a connection failure', async () => {
  const h = harness();
  h.session.identityChanged(null);
  await tick();
  assert.deepEqual(h.states.map(state => state.phase), ['signed_out']);
  assert.ok(!h.states.some(state => state.phase === 'error' || state.phase === 'offline'));
});
test("PWA authorization denial signs out and ignores stale SDK identity", async () => {
  const h = harness(async () => {
    throw Object.assign(Error("denied"), { status: 403 });
  });
  h.session.identityChanged(identity);
  await tick();
  h.session.identityChanged(identity);
  await tick();
  assert.equal(h.states.at(-1)?.phase, "denied");
  assert.equal(h.logouts(), 1);
});
test("PWA sign-out invalidates pending verification even when SDK logout fails", async () => {
  let resolve!: (value: { uid: string; authorized: boolean }) => void;
  const h = harness(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
    true,
    true,
  );
  h.session.identityChanged(identity);
  await h.session.signOut();
  resolve({ uid: "admin", authorized: true });
  await tick();
  assert.equal(h.states.at(-1)?.phase, "signed_out");
  assert.ok(!h.states.some((s) => s.phase === "authorized"));
  h.session.identityChanged(identity);
  await tick();
  assert.equal(h.states.at(-1)?.phase, "signed_out");
});
test("PWA successful background verification preserves mounted editor; invalidation locks it", async () => {
  const h = harness();
  h.session.identityChanged(identity);
  await tick();
  h.states.length = 0;
  await h.session.recheck();
  assert.deepEqual(
    h.states.map((s) => s.phase),
    ["authorized"],
  );
  h.session.invalidate();
  assert.equal(h.states.at(-1)?.phase, "checking");
  await tick();
  h.session.stop();
  h.states.length = 0;
  await h.session.recheck();
  assert.equal(h.states.length, 0);
});
test("Studio routes accept only internal screens and valid booking references", () => {
  assert.deepEqual(studioRoute("#/bookings/abc-123"), {
    screen: "bookings",
    bookingId: "abc-123",
  });
  for (const route of [
    "https://evil.test",
    "#/bookings/../../secret",
    "#/bookings/%2F",
  ])
    assert.equal(studioRoute(route).screen, "home");
  assert.equal(studioRoute("#/admin").screen, "admin");
  assert.equal(bookingLink("abc"), "#/bookings/abc");
  assert.throws(() => bookingLink("../secret"));
});
test("release config refuses service credentials and unknown fields", () => {
  const safe = {
    projectId: "demo-purvaphalguni",
    appId: "demo",
    apiKey: "public-demo",
  };
  assert.deepEqual(publicFirebaseConfig(safe), safe);
  for (const value of [
    { ...safe, private_key: "synthetic" },
    { ...safe, type: "service_account" },
    { ...safe, apiKey: "BEGIN PRIVATE KEY" },
    null,
  ])
    assert.throws(() => publicFirebaseConfig(value));
});
test("local tooling rejects production projects and non-loopback emulators", () => {
  const safe = {
    FIREBASE_PROJECT_ID: "demo-purvaphalguni",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    FIRESTORE_EMULATOR_HOST: "localhost:8080",
  };
  requireStudioEmulators(safe);
  assert.throws(() =>
    requireStudioEmulators({
      ...safe,
      FIREBASE_PROJECT_ID: "production-project",
    }),
  );
  assert.throws(() =>
    requireStudioEmulators({
      ...safe,
      FIRESTORE_EMULATOR_HOST: "remote.example:8080",
    }),
  );
});
test("cache policy excludes navigation, APIs, credentials, queries and foreign assets", () => {
  const origin = "https://studio.purvaphalguni.com",
    assets = [
      "/assets/app.js",
      "/index.html",
      "/api/studio/bookings",
      "/__/auth",
    ];
  assert.equal(
    publicAssetRequest(new Request(origin + "/assets/app.js"), origin, assets),
    true,
  );
  for (const path of [
    "/",
    "/index.html",
    "/api/studio/bookings",
    "/__/auth",
    "/assets/app.js?token=private",
    "/booking/123",
  ])
    assert.equal(
      publicAssetRequest(new Request(origin + path), origin, assets),
      false,
    );
  for (const request of [
    new Request(origin + "/assets/app.js", {
      headers: { Authorization: "Bearer synthetic" },
    }),
    new Request(origin + "/assets/app.js", { method: "POST" }),
    new Request("https://elsewhere.test/assets/app.js"),
  ])
    assert.equal(publicAssetRequest(request, origin, assets), false);
  for (const control of ["no-store", "private, max-age=60"])
    assert.equal(
      cacheableResponse(
        new Response("private", { headers: { "cache-control": control } }),
      ),
      false,
    );
  assert.equal(cacheableResponse(new Response("public")), true);
  assert.equal(cacheableResponse(new Response("", { status: 403 })), false);
});
test("worker stores only build allowlist at install and never navigation or runtime data", () => {
  const source = readFileSync(
    new URL("../../studio/public/sw.js", import.meta.url),
    "utf8",
  );
  assert.equal((source.match(/await cache\.put\(/g) || []).length, 1);
  assert.ok(source.includes("ASSETS.map"));
  assert.match(source, /credentials:\s*["']omit["']/);
  assert.match(source, /request.mode\s*===\s*["']navigate["']/);
  assert.ok(!source.includes("skipWaiting("));
  const manifest = JSON.parse(
    readFileSync(
      new URL("../../studio/public/manifest.webmanifest", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.ok(
    manifest.icons.some((icon: { sizes: string }) => icon.sizes === "512x512"),
  );
});

test("dashboard summary uses persisted booking/payment and individual read state", async () => {
  const { dashboardSummary } = await import("../../studio/src/dashboard");
  const feed = {
    bookings: [
      { status: "pending_verification", paymentStatus: "pending", amount: 100 },
      { status: "pending_verification", paymentStatus: "pending", amount: 0 },
      { status: "confirmed", date: "2026-10-31" },
    ],
    notifications: [{ readBy: ["other"] }, { readBy: ["admin"] }],
  } as unknown as Parameters<typeof dashboardSummary>[0];
  assert.deepEqual(dashboardSummary(feed, "admin", "2026-10-31"), {
    requests: 2,
    today: 1,
    paymentReview: 1,
    unread: 1,
  });
});

test("worker runtime bypasses private requests and never stores navigation responses", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = readFileSync(
    new URL("../../studio/public/sw.js", import.meta.url),
    "utf8",
  ).replace(/^import .*;\n/gm, "");
  const handlers: Record<string, (event: any) => void> = {};
  const stored: string[] = [];
  let networkFails = false;
  const cache = {
    put: async (path: string) => {
      stored.push(path);
    },
    match: async () => new Response("Reconnect only"),
  };
  const origin = "https://studio.purvaphalguni.com";
  runInNewContext(source, {
    ASSETS: ["/assets/app.js"],
    CACHE_NAME: "pp-studio-shell-test",
    publicAssetRequest,
    cacheableResponse,
    URL,
    Request: class extends Request {
      constructor(input: string, options?: RequestInit) {
        super(new URL(input, origin), options);
      }
    },
    Response,
    caches: {
      open: async () => cache,
      keys: async () => [],
      delete: async () => {},
    },
    fetch: async () => {
      if (networkFails) throw Error("offline");
      return new Response("network");
    },
    self: {
      location: { origin },
      clients: { claim: async () => {} },
      addEventListener: (type: string, handler: (event: any) => void) => {
        handlers[type] = handler;
      },
    },
  });
  let pending: Promise<unknown> | undefined;
  handlers.install({
    waitUntil: (p: Promise<unknown>) => {
      pending = p;
    },
  });
  await pending;
  assert.deepEqual(stored, ["/assets/app.js"]);
  stored.length = 0;
  for (const request of [
    new Request(origin + "/api/studio/session"),
    new Request(origin + "/assets/app.js", {
      headers: { Authorization: "Bearer synthetic" },
    }),
    new Request(origin + "/anything", { method: "POST" }),
  ]) {
    let intercepted = false;
    handlers.fetch({
      request,
      respondWith: () => {
        intercepted = true;
      },
    });
    assert.equal(intercepted, false);
  }
  for (const offline of [false, true]) {
    networkFails = offline;
    let response: Promise<Response> | undefined;
    handlers.fetch({
      request: {
        url: origin + "/",
        method: "GET",
        mode: "navigate",
        headers: new Headers(),
      },
      respondWith: (p: Promise<Response>) => {
        response = p;
      },
    });
    assert.equal(
      await (await response!).text(),
      offline ? "Reconnect only" : "network",
    );
  }
  assert.deepEqual(stored, []);
});

test("dashboard renders loading, empty, cached and permission failure states explicitly", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Dashboard } = await import("../../studio/src/App");
  const base = {
    bookings: [],
    notifications: [],
    bookingsLoading: false,
    notificationsLoading: false,
    bookingsError: "",
    notificationsError: "",
    cached: false,
  };
  const render = (change: Partial<typeof base>) =>
    renderToStaticMarkup(
      React.createElement(Dashboard, {
        user: identity,
        feed: { ...base, ...change },
      }),
    );
  assert.match(render({ bookingsLoading: true }), /Loading bookings/);
  assert.match(render({}), /No persistent bookings/);
  assert.match(render({ cached: true }), /Cached or synchronizing/);
  assert.match(
    render({ bookingsError: "Permission denied" }),
    /role="alert"[^>]*>Permission denied/,
  );
});

test("access screen never renders management UI for denied or offline sessions", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AccessScreen } = await import("../../studio/src/AuthGate");
  for (const phase of ["denied", "offline", "checking"] as const) {
    const html = renderToStaticMarkup(
      React.createElement(AccessScreen, {
        state: { phase, message: "Reconnect" },
        onSignIn: async () => {},
        onRetry: () => {},
        onSignOut: async () => {},
      }),
    );
    assert.match(html, /Administrator sign-in/);
    assert.doesNotMatch(html, /Practice overview|Manual UPI|Payment review/);
  }
});

test("new sign-in waits for pending SDK sign-out cleanup", async () => {
  const states: AccessState[] = [];
  let finish!: () => void;
  const session = new StudioSession({
    verify: async () => ({ uid: identity.uid, authorized: true }),
    online: () => true, emit: state => states.push(state),
    signOut: () => new Promise<void>(resolve => { finish = resolve; }),
  });
  session.identityChanged(identity);
  await tick();
  assert.equal(states.at(-1)?.phase, "authorized");
  const pending = session.signOut();
  assert.equal(states.at(-1)?.phase, "signing_out");
  assert.equal(session.allowSignIn(), false);
  session.identityChanged(identity);
  await tick();
  assert.equal(states.at(-1)?.phase, "signing_out");
  finish(); await pending;
  assert.equal(states.at(-1)?.phase, "signed_out");
  assert.equal(session.allowSignIn(), true);
  session.identityChanged(identity);
  await tick();
  assert.equal(states.at(-1)?.phase, "authorized");
});

test("revocation cleanup cannot race a new sign-in", async () => {
  const states: AccessState[] = [];
  let finish!: () => void;
  const session = new StudioSession({
    verify: async () => { throw Object.assign(new Error("revoked"), { status: 403 }); },
    online: () => true, emit: state => states.push(state),
    signOut: () => new Promise<void>(resolve => { finish = resolve; }),
  });
  session.identityChanged(identity);
  await tick();
  assert.equal(states.at(-1)?.phase, "signing_out");
  assert.equal(session.allowSignIn(), false);
  await session.recheck(); // Focus/visibility events cannot strand cleanup in a stale generation.
  finish(); await tick();
  assert.equal(states.at(-1)?.phase, "denied");
  assert.equal(session.allowSignIn(), true);
});
