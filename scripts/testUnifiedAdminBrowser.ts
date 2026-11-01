import { phase5BrowserChecks } from "./phase5BrowserChecks";
/** Optional functional browser integration: two loopback origins, one synthetic emulator account. */
import { configureStudioEmulators } from "./studioEmulatorGuard";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Server } from "node:http";

configureStudioEmulators();
process.env.GCLOUD_PROJECT = "demo-purvaphalguni";
const webPort = Number(process.env.AUDIT_WEB_PORT || 4191);
const studioPort = Number(process.env.AUDIT_STUDIO_PORT || 4192);
for (const port of [webPort, studioPort])
  assert.ok(Number.isInteger(port) && port > 1024 && port <= 65535);
const webOrigin = `http://127.0.0.1:${webPort}`,
  studioOrigin = `http://127.0.0.1:${studioPort}`;
process.env.ALLOWED_ORIGINS = `${webOrigin},${studioOrigin}`;
process.env.CF_PAGES = "1";
process.env.VITE_STUDIO_LOCAL_EMULATORS = "true";
process.env.VITE_STUDIO_AUTH_EMULATOR_HOST =
  process.env.FIREBASE_AUTH_EMULATOR_HOST;
process.env.VITE_STUDIO_FIRESTORE_EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST;
process.env.VITE_STUDIO_FIREBASE_CONFIG = JSON.stringify({
  apiKey: "demo-local-api-key",
  authDomain: "demo-purvaphalguni.firebaseapp.com",
  projectId: "demo-purvaphalguni",
  appId: "1:123:web:studio-local",
});

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const { createServer } = await import("vite");
const { createApp } = await import("../src/server/app");
const { getFirebaseAdminServices } = await import(
  "../src/server/firebaseAdmin"
);
const { DEMO_SERVICES, DEMO_SETTINGS } = await import(
  "../src/services/demoData"
);
const { auth, db, app: adminApp } = getFirebaseAdminServices();
const uid = "browser-audit-admin",
  email = "browser-audit-admin@example.test",
  password = "SyntheticBrowserAudit2026!";
const results: string[] = [];
const passed = (name: string) => {
  results.push(name);
  console.log("PASS " + name);
};
async function eventually(
  check: () => Promise<boolean>,
  name: string,
  timeout = 30000,
) {
  const end = Date.now() + timeout;
  let last: unknown;
  while (Date.now() < end) {
    try {
      if (await check()) return;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(name + " timed out" + (last ? ": " + String(last) : ""));
}
let websiteServer: Server | undefined,
  webVite: any,
  studioVite: any,
  browser: any;
const errors: string[] = [];
try {
  try {
    await auth.createUser({
      uid,
      email,
      password,
      displayName: "Synthetic audit administrator",
    });
  } catch (error) {
    if ((error as any).code !== "auth/uid-already-exists") throw error;
    await auth.updateUser(uid, { password, disabled: false });
  }
  await db.doc("admins/" + uid).set({ activeStatus: "active", enabled: true });
  await db.doc("users/" + uid).set({
    id: uid,
    email,
    name: "Synthetic audit administrator",
    role: "admin",
    activeStatus: "active",
    consentGiven: false,
  });
  await db.doc("administration/settings").set({
    value: {
      ...DEMO_SETTINGS,
      contactEmail: "audit@example.test",
      contactPhone: "",
      officeLocation: "Emulator only",
    },
  });
  await db.doc("publicSettings/contact").set({
    contactEmail: "audit@example.test",
    contactPhone: "",
    officeLocation: "Emulator only",
  });
  await db.doc("administration/services").set({ value: DEMO_SERVICES });
  await db.doc("publicCatalog/vision").set({
    services: DEMO_SERVICES.map((s) => ({
      id: s.id,
      price: s.price,
      currency: s.currency,
      isActive: s.isActive,
      visionPricing: s.visionPricing,
    })),
  });
  await db.doc("studioTemplates/request_received").delete();
  await db.doc("bookings/browser-audit-request").set({
    id: "browser-audit-request",
    clientId: "browser-audit-client",
    clientName: "Synthetic browser client with a very long name ".repeat(3),
    clientEmail: "client@example.test",
    clientPhone: "",
    whatsappConsent: false,
    affiliateId: "unassigned",
    affiliateName: "Pending assignment",
    serviceId: "service-c",
    serviceCode: "C",
    serviceName: "Cartomancy",
    date: "2099-08-01",
    timeSlot: "14:00",
    appointmentTimezone: "Etc/UTC",
    status: "pending_verification",
    paymentStatus: "pending",
    amount: 99999999,
    currency: "INR",
    version: 1,
    createdAt: new Date().toISOString(),
  });
  await db.doc("adminNotifications/browser-audit-notice").set({
    kind: "booking_requested",
    title: "Audit synchronization notification",
    body: "Synthetic emulator notification",
    createdAt: new Date().toISOString(),
    readBy: [],
  });
  webVite = await createServer({
    configFile: "vite.config.ts",
    cacheDir: "/tmp/unified-admin-audit-vite-web",
    optimizeDeps: { include: ["firebase/messaging"] },
    base: "/",
    server: { middlewareMode: true, hmr: false },
    appType: "spa",
  });
  const app = createApp();
  app.use(webVite.middlewares);
  await new Promise<void>((resolve, reject) => {
    websiteServer = app.listen(webPort, "127.0.0.1", resolve);
    websiteServer.once("error", reject);
  });
  studioVite = await createServer({
    configFile: "studio/vite.config.ts",
    cacheDir: "/tmp/unified-admin-audit-vite-studio",
    optimizeDeps: { include: ["firebase/messaging"] },
    server: {
      host: "127.0.0.1",
      port: studioPort,
      strictPort: true,
      hmr: false,
      proxy: { "/api/studio": { target: webOrigin, changeOrigin: false } },
    },
  });
  await studioVite.listen();
  browser = await chromium.launch({
    headless: true,
    args: [
      "--disable-background-networking",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]",
    ],
  });
  const contexts = await Promise.all([
    browser.newContext({ reducedMotion: "reduce" }),
    browser.newContext({ reducedMotion: "reduce" }),
  ]);
  for (const context of contexts) {
    await context.route("**/*", async (route: any) => {
      const url = new URL(route.request().url());
      if (
        ["http:", "https:"].includes(url.protocol) &&
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ) {
        await route.abort();
        return;
      }
      await route.continue();
    });
  }
  const [website, studio] = await Promise.all(contexts.map((c) => c.newPage()));
  for (const page of [website, studio])
    page.on("pageerror", (error: Error) => errors.push(error.message));
  let websiteConsentHandled = false;
  async function login(page: any, url: string) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.keyboard.press("Escape");
    await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 60000 });
    if (new URL(url).origin === webOrigin && !websiteConsentHandled) {
      await page.getByRole("button", { name: "Necessary Only", exact: true }).click({ timeout: 60000 });
      await page.locator('[aria-labelledby="cookie-banner-title"]').waitFor({ state: "hidden" });
      websiteConsentHandled = true;
    }
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    let verifiedUid: string | undefined;
    const recordSession = async (response: any) => {
      if (
        response.url().endsWith("/api/studio/session") &&
        response.status() === 200
      )
        verifiedUid = (await response.json()).uid;
    };
    page.on("response", recordSession);
    try {
      await page
        .getByRole("button", { name: "Sign in to administration", exact: true })
        .click();
      await page
        .locator("#admin-navigation")
        .waitFor({ state: "visible", timeout: 60000 });
      await eventually(
        async () => verifiedUid === uid,
        "verified administrator UID",
      );
    } finally {
      page.off("response", recordSession);
    }
  }
  await login(website, webOrigin + "/admin");
  await login(studio, studioOrigin + "/#/admin");
  passed(
    "both actual frontends sign in with the same synthetic Firebase administrator UID",
  );
  await studio.evaluate(() => {
    (window as any).__draftSurvivesUpdate = "unsaved-local-canary";
    window.dispatchEvent(new Event("studio-update-ready"));
  });
  await studio.getByText("Studio update ready. Save your drafts, then close all Studio windows and reopen to update.", { exact: true }).waitFor();
  assert.equal(await studio.evaluate(() => (window as any).__draftSurvivesUpdate), "unsaved-local-canary");
  passed("Studio update notification is visible in the active workspace without a reload");
  await phase5BrowserChecks(website, studio, [webOrigin, studioOrigin], passed);
  // The held-write case intentionally changes the shared version. Start the
  // independent synchronization scenarios from freshly verified snapshots.
  for (const page of [website, studio]) {
    await page.reload();
    await page.locator("#admin-navigation").waitFor();
  }
  for (const page of [website, studio])
    await page
      .getByRole("button", { name: "Services & Pricing", exact: true })
      .click();
  const card = (page: any) =>
    page
      .locator("div.space-y-3")
      .filter({
        has: page.getByRole("heading", { name: "Astrology", exact: true }),
      })
      .first();
  // Hold a Studio draft while the other origin commits, then prove optimistic conflict rejection.
  await studio
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("602");
  await website
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("601");
  await card(website).getByRole("checkbox").first().check();
  await card(website)
    .getByRole("button", { name: "Save Changes", exact: true })
    .click();
  await eventually(
    async () =>
      (await db.doc("publicCatalog/vision").get())
        .get("services")
        .find((s: any) => s.id === "service-a").price === 601,
    "website price save",
  );
  await card(studio)
    .getByRole("button", { name: "Save Changes", exact: true })
    .click();
  await studio
    .getByText(/This record changed in another session/)
    .first()
    .waitFor({ timeout: 25000 });
  assert.equal(
    (await db.doc("publicCatalog/vision").get())
      .get("services")
      .find((s: any) => s.id === "service-a").price,
    601,
  );
  passed(
    "a stale Studio price draft receives 409 without overwriting the website edit",
  );
  await studio.reload();
  await studio.locator("#admin-navigation").waitFor();
  await studio
    .getByRole("button", { name: "Services & Pricing", exact: true })
    .click();
  assert.equal(
    await studio
      .getByLabel("discounted price for Astrology", { exact: true })
      .inputValue(),
    "601",
  );
  assert.equal(
    await card(studio).getByRole("checkbox").first().isChecked(),
    true,
  );
  passed(
    "website pricing and strike-through settings synchronize to Studio without duplicate data",
  );
  await website
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("603");
  await card(website)
    .getByRole("button", { name: "Save Changes", exact: true })
    .click();
  await eventually(
    async () =>
      (await studio
        .getByLabel("discounted price for Astrology", { exact: true })
        .inputValue()) === "603",
    "automatic website price to clean Studio editor",
  );
  passed(
    "website price updates appear automatically in an already-open clean Studio editor",
  );
  await studio
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("604");
  await card(studio).getByRole("checkbox").last().uncheck();
  await card(studio).getByLabel("Booking button text").fill("Audit locked");
  await card(studio)
    .getByRole("button", { name: "Save Changes", exact: true })
    .click();
  await eventually(
    async () =>
      !(await card(website).getByRole("checkbox").last().isChecked()) &&
      (await card(website).getByLabel("Booking button text").inputValue()) ===
        "Audit locked" &&
      (await website
        .getByLabel("discounted price for Astrology", { exact: true })
        .inputValue()) === "604",
    "Studio lock to website",
  );
  passed(
    "Studio pricing, service locks and button text synchronize back to the website automatically",
  );
  await website
    .getByRole("button", { name: "Messages & Notifications", exact: true })
    .click();
  await studio.goto(studioOrigin + "/#/messages");
  await eventually(
    async () =>
      (await website
        .getByRole("button", { name: "Save template", exact: true })
        .isEnabled()) &&
      (await studio
        .getByRole("button", { name: "Save template", exact: true })
        .isEnabled()),
    "template load",
  );
  await website
    .getByLabel("Edit message", { exact: false })
    .fill("Website audit template {{name}}");
  await website
    .getByRole("button", { name: "Save template", exact: true })
    .click();
  await eventually(
    async () =>
      (await studio
        .getByLabel("Edit message", { exact: false })
        .inputValue()) === "Website audit template {{name}}",
    "template to Studio",
  );
  await studio
    .getByLabel("Edit message", { exact: false })
    .fill("Studio audit template {{name}}");
  await studio
    .getByRole("button", { name: "Save template", exact: true })
    .click();
  await eventually(
    async () =>
      (await website
        .getByLabel("Edit message", { exact: false })
        .inputValue()) === "Studio audit template {{name}}",
    "template to website",
  );
  passed(
    "saved templates synchronize in both directions through the actual shared panel",
  );
  await website
    .getByLabel("Edit message", { exact: false })
    .fill("Stale website template {{name}}");
  await studio
    .getByLabel("Edit message", { exact: false })
    .fill("Latest Studio template {{name}}");
  await studio
    .getByRole("button", { name: "Save template", exact: true })
    .click();
  await eventually(
    async () =>
      (await db.doc("studioTemplates/request_received").get()).get("body") ===
      "Latest Studio template {{name}}",
    "newer template commit",
  );
  await website
    .getByRole("button", { name: "Save template", exact: true })
    .click();
  await website
    .getByText("Template changed. Reload before saving.", { exact: true })
    .waitFor();
  assert.equal(
    (await db.doc("studioTemplates/request_received").get()).get("body"),
    "Latest Studio template {{name}}",
  );
  await website
    .getByRole("button", { name: "Reload saved templates", exact: true })
    .click();
  await eventually(
    async () =>
      (await website
        .getByLabel("Edit message", { exact: false })
        .inputValue()) === "Latest Studio template {{name}}",
    "template conflict review",
  );
  passed(
    "stale template drafts are rejected and explicit reload restores the newer shared template",
  );
  await website
    .getByLabel("Select booking", { exact: false })
    .selectOption("browser-audit-request");
  await studio.goto(studioOrigin + "/#/bookings");
  await studio
    .getByLabel("Select booking", { exact: false })
    .selectOption("browser-audit-request");
  await website
    .getByLabel("Review / cancellation reason")
    .fill("Synthetic local audit cancellation");
  await website
    .getByRole("button", { name: "Cancel pending request", exact: true })
    .click();
  await eventually(
    async () =>
      (await studio.getByText("Status: cancelled", { exact: true }).count()) >
      0,
    "booking cancellation to Studio",
  );
  assert.equal(
    (await db.doc("bookings/browser-audit-request").get()).get("paymentStatus"),
    "pending",
  );
  passed(
    "booking updates stream across origins without altering payment verification",
  );
  await studio.goto(studioOrigin + "/#/notifications");
  const notice = (page: any) =>
    page.locator("li").filter({
      has: page.getByRole("button", {
        name: "Audit synchronization notification",
        exact: true,
      }),
    });
  await notice(website)
    .getByRole("button", { name: "Toggle read status", exact: true })
    .click();
  await eventually(
    async () => (await notice(studio).innerText()).includes("— Read"),
    "notification receipt to Studio",
  );
  passed(
    "notification receipts synchronize for the shared administrator identity",
  );
  await contexts[1].setOffline(true);
  await eventually(
    async () =>
      (await studio
        .getByText(/Reconnect to verify administrator access/)
        .count()) > 0,
    "offline lock",
  );
  await contexts[1].setOffline(false);
  await eventually(
    async () =>
      (await studio
        .getByRole("heading", { name: "Notification inbox", exact: true })
        .count()) > 0,
    "online reauthorization",
  );
  passed(
    "offline Studio locks private UI and verifies authorization again when reconnected",
  );
  await website.route("**/api/studio/session", async (route: any) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "Synthetic expired token" }),
    }),
  );
  await website.evaluate(() => window.dispatchEvent(new Event("focus")));
  await eventually(
    async () => (await website.locator("#admin-navigation").count()) === 0,
    "expired website session lock",
  );
  assert.equal(
    await studio
      .getByRole("heading", { name: "Notification inbox", exact: true })
      .count(),
    1,
  );
  passed(
    "a simulated expired-token response locks the website without granting or copying a Studio session",
  );
  await eventually(
    async () => new URL(website.url()).pathname === "/",
    "expired-session sign-out redirect",
  );
  await website.unroute("**/api/studio/session");
  await login(website, webOrigin + "/admin");
  await studio
    .getByRole("button", { name: "Account menu", exact: true })
    .click();
  await studio
    .getByRole("region", { name: "Account menu", exact: true })
    .getByRole("button", { name: "Sign out", exact: true })
    .click();
  await studio
    .getByRole("button", { name: "Sign in to administration", exact: true })
    .waitFor();
  assert.equal(
    await studio
      .getByRole("button", { name: "Account menu", exact: true })
      .count(),
    0,
  );
  await studio.goto(studioOrigin + "/#/admin");
  await studio
    .getByRole("button", { name: "Sign in to administration", exact: true })
    .waitFor();
  assert.equal(await studio.locator("#admin-navigation").count(), 0);
  passed(
    "Phase 5: profile sign-out removes private UI and direct navigation cannot restore it",
  );
  await login(studio, studioOrigin + "/#/admin");
  await studio.goto(studioOrigin + "/#/notifications");
  await studio
    .getByRole("heading", { name: "Notification inbox", exact: true })
    .waitFor();
  await db.doc("admins/" + uid).update({ activeStatus: "deactivated" });
  await eventually(
    async () =>
      (await website.locator("#admin-navigation").count()) === 0 &&
      (await studio
        .getByRole("heading", { name: "Notification inbox", exact: true })
        .count()) === 0,
    "both origin revocation",
  );
  passed(
    "administrator deactivation removes private workspaces in both running frontends",
  );
  assert.deepEqual(errors, [], "Unexpected browser JavaScript errors");
  console.log(
    JSON.stringify({
      passed: results.length,
      checks: results,
      mode: "headless Chromium, actual development frontends, loopback emulators only",
      android: "pending",
      production: "not accessed",
    }),
  );
  if (process.env.AUDIT_BROWSER_RESULT)
    writeFileSync(
      process.env.AUDIT_BROWSER_RESULT,
      JSON.stringify(
        { passed: results.length, checks: results, android: "pending" },
        null,
        2,
      ),
    );
} catch (error) {
  console.error("Browser errors:", JSON.stringify(errors));
  if (browser)
    for (const [index, context] of browser.contexts().entries()) {
      const page = context.pages()[0];
      if (page) {
        console.error(
          "Browser body " + index + ":",
          (
            await page
              .locator("body")
              .innerText()
              .catch(() => "")
          ).slice(0, 2000),
        );
        await page
          .screenshot({ path: `/tmp/unified-admin-audit-failure-${index}.png` })
          .catch(() => {});
      }
    }
  throw error;
} finally {
  await browser?.close();
  await studioVite?.close();
  await webVite?.close();
  if (websiteServer)
    await new Promise<void>((resolve) => websiteServer!.close(() => resolve()));
  await (await import("firebase-admin/app")).deleteApp(adminApp);
}
