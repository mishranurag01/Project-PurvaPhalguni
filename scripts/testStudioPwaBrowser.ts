/** Built-PWA acceptance on loopback, with no Firebase identity or external requests. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const output = path.resolve(process.env.STUDIO_PWA_OUTPUT || "dist-studio");
const app = express();
let revision = 1;
app.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.get("/sw.js", (_req, res) =>
  res
    .type("application/javascript")
    .send(
      readFileSync(path.join(output, "sw.js"), "utf8") +
        `\n// local acceptance revision ${revision}\n`,
    ),
);
app.get("/api/private-fixture", (_req, res) =>
  res.json({ private: "SYNTHETIC_BANK_EVIDENCE_CANARY" }),
);
app.use(
  express.static(output, {
    setHeaders: (res, file) => {
      if (!file.endsWith("index.html"))
        res.setHeader("Cache-Control", "public, max-age=0");
    },
  }),
);
app.get("*", (_req, res) => res.sendFile(path.join(output, "index.html")));
const server = await new Promise<any>((resolve) => {
  const server = app.listen(4193, "127.0.0.1", () => resolve(server));
});
let browser: any;
const checks: string[] = [];
const passed = (name: string) => {
  checks.push(name);
  console.log("PASS " + name);
};
try {
  browser = await chromium.launch({
    headless: true,
    args: [
      "--disable-background-networking",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    ],
  });
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 375, height: 760 },
  });
  // No external traffic or existing emulator access. This runner tests the built public shell.
  await context.route("**/*", (route: any) =>
    new URL(route.request().url()).origin === "http://127.0.0.1:4193"
      ? route.continue()
      : route.abort(),
  );
  let page = await context.newPage();
  await page.goto("http://127.0.0.1:4193/#/settings");
  // App registers after authorization; exercise the same public worker options explicitly
  // without connecting this built-shell test to any Firebase service.
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      type: "module",
      updateViaCache: "none",
    });
  });
  // The first uncontrolled document is not retroactively claimed by a newly
  // installed worker. Reload once to exercise the built app under control.
  await page.reload();
  await page.waitForFunction(
    () => !!navigator.serviceWorker.controller,
    undefined,
    { timeout: 45000 },
  );
  const displayAttempts = await page.evaluate(async () => {
    const modulePath = "/push-policy.js";
    const { displayPushOnce, pushReceipts } = await import(modulePath);
    await pushReceipts.setEnabled(true);
    let count = 0;
    await Promise.all([
      displayPushOnce("synthetic-browser-receipt", async () => {
        count++;
      }),
      displayPushOnce("synthetic-browser-receipt", async () => {
        count++;
      }),
    ]);
    return count;
  });
  assert.equal(displayAttempts, 1);
  passed(
    "actual IndexedDB prevents concurrent duplicate displays without calling a real notification provider",
  );
  const manifest = await (
    await page.request.get("http://127.0.0.1:4193/manifest.webmanifest")
  ).json();
  assert.equal(manifest.name, "PurvaPhalguni Studio");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons) {
    const bytes = await (
      await page.request.get("http://127.0.0.1:4193" + icon.src)
    ).body();
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    assert.equal(
      `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`,
      icon.sizes,
    );
  }
  assert.ok(
    manifest.icons.some(
      (i: any) => i.purpose === "maskable" && i.sizes === "512x512",
    ),
  );
  passed(
    "built manifest, standalone scope/start URL and actual PNG/maskable dimensions",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Account menu", exact: true })
      .count(),
    0,
  );
  await page.evaluate(async () => {
    await fetch("/api/private-fixture", {
      headers: { Authorization: "Bearer synthetic-canary" },
    });
    await fetch("/index.html");
    await fetch("/assets/private-fixture?token=synthetic-canary");
    sessionStorage.setItem("synthetic-test-only", "SYNTHETIC_TOKEN_CANARY");
  });
  await page.reload();
  const entries = await page.evaluate(async () => {
    const entries: { cache: string; url: string; body: string }[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys())
        entries.push({
          cache: name,
          url: request.url,
          body: await (await cache.match(request))!.text(),
        });
    }
    return entries;
  });
  assert.ok(entries.length > 5);
  for (const entry of entries) {
    const url = new URL(entry.url);
    assert.ok(
      !url.search &&
        !["/", "/index.html"].includes(url.pathname) &&
        !url.pathname.startsWith("/api/") &&
        !url.pathname.startsWith("/__/"),
    );
    assert.doesNotMatch(
      entry.body,
      /SYNTHETIC_BANK_EVIDENCE_CANARY|SYNTHETIC_TOKEN_CANARY/,
    );
  }
  passed(
    "CacheStorage contains only build public assets; no navigation HTML, API response, bank-evidence or token canaries",
  );
  await context.setOffline(true);
  await page.goto("http://127.0.0.1:4193/offline-acceptance#/admin");
  await page.getByRole("heading", { name: "Reconnect to Studio" }).waitFor();
  assert.equal(await page.locator("#admin-navigation").count(), 0);
  await context.setOffline(false);
  await page.getByRole("link", { name: "Retry connection" }).click();
  await page
    .getByRole("button", { name: "Sign in to administration" })
    .waitFor();
  passed(
    "offline navigation shows public reconnect page and online return requires authorization",
  );
  revision = 2;
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration!.update();
  });
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.waiting,
  );
  assert.equal(
    await page.evaluate(() => navigator.serviceWorker.controller?.state),
    "activated",
  );
  passed(
    "service-worker update waits while an app window is open; no forced activation during edits",
  );
  await page.evaluate(() => caches.open("pp-studio-shell-obsolete-test"));
  await page.close();
  page = await context.newPage();
  // This assertion is about worker takeover/cache cleanup, not every app module reaching window.load.
  // A newly activated worker can keep a navigation response open while it claims the new client;
  // wait for the response commit, then assert control and cache cleanup explicitly below.
  await page.goto("http://127.0.0.1:4193/", { waitUntil: "commit" });
  await page.waitForFunction(
    async () =>
      !(await navigator.serviceWorker.getRegistration())?.waiting &&
      !!navigator.serviceWorker.controller &&
      !(await caches.keys()).includes("pp-studio-shell-obsolete-test"),
  );
  passed(
    "new worker activates after old window closes and removes obsolete shell caches",
  );
  assert.equal(
    await page.evaluate(async () => {
      const modulePath = "/push-policy.js";
      const { displayPushOnce } = await import(modulePath);
      return displayPushOnce("synthetic-browser-receipt", async () => {
        throw new Error("duplicate must stay suppressed");
      });
    }),
    false,
  );
  await page.evaluate(() =>
    navigator.serviceWorker.controller!.postMessage({
      type: "studio-push-state",
      enabled: false,
    }),
  );
  await page.waitForFunction(async () => {
    const modulePath = "/push-policy.js";
    const { pushReceipts } = await import(modulePath);
    return !(await pushReceipts.enabled());
  });
  assert.equal(
    await page.evaluate(async () => {
      const modulePath = "/push-policy.js";
      const { displayPushOnce } = await import(modulePath);
      return displayPushOnce("synthetic-disabled-receipt", async () => {
        throw new Error("disabled worker must not display");
      });
    }),
    false,
  );
  passed(
    "push receipts survive worker updates and local sign-out suppression prevents display",
  );
  const dir = process.env.PHASE5_ARTIFACT_DIR || "/tmp/studio-phase5-artifacts";
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, "pwa-results.json"),
    JSON.stringify(
      { passed: checks.length, checks, android: "pending" },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ passed: checks.length, checks, android: "pending" }),
  );
} finally {
  await browser?.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
