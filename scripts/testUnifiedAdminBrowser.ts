import { openAdminFeature, waitForAdminWorkspace } from "./adminBrowserNavigation";
import { phase5BrowserChecks } from "./phase5BrowserChecks";
import { browserTraffic } from './browserTraffic';
/** Optional functional browser integration: two loopback origins, one synthetic emulator account. */
import { configureStudioEmulators } from "./studioEmulatorGuard";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Server } from "node:http";

configureStudioEmulators();
// This browser suite builds only against disposable Firebase emulators. Supply a
// synthetic public key to satisfy the production-build guard; never use a live key.
process.env.VITE_FIREBASE_API_KEY = "demo-local-api-key";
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
// Compile in child processes before starting SDKs or request deadlines.
// The acceptance process owns only API services and browser orchestration.
const buildRoot = mkdtempSync(path.join(tmpdir(), 'phase6-admin-browser-'));
const webOutput = path.join(buildRoot, 'website');
const studioOutput = path.join(buildRoot, 'studio');
const runBuild = promisify(execFile);
for (const [config, output] of [['vite.config.ts', webOutput], ['studio/vite.config.ts', studioOutput]]) {
  const result = await runBuild(process.execPath, [path.resolve('node_modules/vite/bin/vite.js'), 'build', '--config', config, '--base', '/', '--outDir', output, '--emptyOutDir'], { encoding: 'utf8', env: process.env, maxBuffer: 16 * 1024 * 1024 });
  console.log(result.stdout);
  if (result.stderr) console.error(result.stderr);
}
const { createApp } = await import("../src/server/app");
const { getFirebaseAdminServices } = await import(
  "../src/server/firebaseAdmin"
);
const { DEMO_SERVICES, DEMO_SETTINGS, DEMO_USERS } = await import(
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
  studioServer: Server | undefined,
  browser: any;
const errors: string[] = [];
try {
  // configureStudioEmulators has already enforced a credential-free demo project
  // and loopback hosts. Reset disposable fixtures before starting either client.
  console.log('Resetting isolated synthetic browser fixtures.');
  const reset = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-purvaphalguni/databases/(default)/documents`, { method: 'DELETE', signal: AbortSignal.timeout(180000) });
  assert.ok(reset.ok, 'disposable Firestore fixture reset');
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
  for (const role of ['client', 'affiliate'] as const) {
    const id = role === 'client' ? 'browser-audit-client' : 'browser-audit-practitioner';
    const profile = { ...DEMO_USERS.find(user => user.role === role)!, id,
      name: role === 'client' ? 'Synthetic integration client' : 'Synthetic integration practitioner',
      email: `${id}@example.test`, consentGiven: true, activeStatus: 'active' as const };
    delete profile.assignedAffiliateId;
    // These are newly-created demo fixtures, never a migration of existing profiles.
    delete profile.passwordHash;
    delete profile.passwordSalt;
    delete profile.passwordAlgorithm;
    delete profile.passwordLastChanged;
    await db.doc('users/' + id).set(profile);
  }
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
  await (await import("../src/server/publicReadModels")).publishPublicReadModels(db);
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
  const sharedApi = createApp();
  for (const [port, output] of [[webPort, webOutput], [studioPort, studioOutput]] as const) {
    const app = express();
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        const start = Date.now();
        console.log(`Local API started: ${req.method} ${req.path}`);
        res.on('finish', () => console.log(`Local API ${req.method} ${req.path}: ${res.statusCode} in ${Date.now() - start}ms`));
      }
      next();
    });
    // Serve frontend routes/assets before the API app. The API app's
    // catch-all 404 must not shadow the Studio SPA entry point on either origin.
    app.use(express.static(output));
    app.use(sharedApi);
    app.get('*', (_req, res) => res.sendFile(path.join(output, 'index.html')));
    const server = await new Promise<Server>((resolve, reject) => {
      const listener = app.listen(port, '127.0.0.1', () => resolve(listener));
      listener.once('error', reject);
    });
    if (port === webPort) websiteServer = server;
    else studioServer = server;
  }
  const preflight = await fetch(webOrigin + '/api/administration-public', { signal: AbortSignal.timeout(15000) });
  assert.equal(preflight.status, 200, 'local public API readiness');
  assert.ok(Array.isArray((await preflight.json()).services), 'public API JSON readiness');
  console.log('Both compiled frontends and API listeners are ready.');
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
  const traffic = contexts.map(context => browserTraffic(context));
  // Deny browser geolocation so the visitor lands on the manual-selection path
  // that users who refuse the permission actually see.
  const publicContext = await browser.newContext({ reducedMotion: 'reduce' });
  await publicContext.route((url: URL) => ['http:', 'https:'].includes(url.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), (route: any) => {
    // Functional consent is rejected, so the IP fallback must stay unused even
    // though the fixture can answer it.
    if (new URL(route.request().url()).hostname === 'ipinfo.io') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ loc: '28.61,77.21', country: 'IN', region: 'Delhi', city: 'Delhi', timezone: 'Asia/Kolkata' }) });
    return route.abort();
  });
  let ipinfoAttempts = 0;
  publicContext.on('request', (request: any) => {
    if (new URL(request.url()).hostname === 'ipinfo.io') ipinfoAttempts++;
  });
  const publicTraffic = browserTraffic(publicContext);
  const publicPage = await publicContext.newPage();
  publicPage.on('pageerror', (error: Error) => errors.push(error.message));
  await publicPage.goto(webOrigin + '/');
  // The first-visit notice starts only after the intro completes. Wait for
  // its visible, dismissed, or already-seen state before touching app controls.
  await publicPage.waitForFunction(() => {
    const classes = document.documentElement.classList;
    return classes.contains("pf-testing-first") ||
      classes.contains("pf-testing-dismissed") ||
      classes.contains("pf-testing-seen");
  }, undefined, { timeout: 60000 });
  const testingNoticeDismiss = publicPage.locator("#testing-phase-dismiss");
  if (await testingNoticeDismiss.isVisible()) {
    await testingNoticeDismiss.click();
    await publicPage.waitForFunction(() =>
      !document.querySelector("#root")?.hasAttribute("inert")
    );
  }
  await publicPage.getByRole('button', { name: 'Reject all', exact: true }).click();
  await publicPage.getByText('audit@example.test', { exact: true }).first().waitFor({ state: 'attached', timeout: 60000 });
  const startupRequests = publicTraffic.apiRequests;
  assert.ok(startupRequests <= 1, 'cold SDK startup may use only the single bounded fallback');
  // Covers a former polling interval using actual wall time and native Firebase transport.
  await publicPage.waitForTimeout(6100);
  assert.equal(publicTraffic.apiRequests, startupRequests, 'ordinary browsing must not poll /api after initial data arrives');
  assert.equal(ipinfoAttempts, 0, 'Necessary Only must block the optional IPinfo fallback');
  // Browser geolocation is denied in this fixture, so the Observatory offers the
  // manual city selector; that path must work without optional IP-based location.
  await publicPage.getByRole('button', { name: 'Select location', exact: true }).click();
  await publicPage.getByRole('button', { name: 'New Delhi, India', exact: true }).click();
  await eventually(async () => publicTraffic.externalJHoraAttempts >= 1,
    'Observatory attempts its direct external integration after manual city selection');
  assert.equal(ipinfoAttempts, 0, 'manual Observatory location must not call IPinfo');
  await publicContext.close();
  passed('public browsing has bounded startup, no polling or rejected-consent IPinfo, and manual-city JHora loading (external provider blocked)');
  for (const context of contexts) {
    // Keep loopback WebChannel streams on the browser's native network path.
    // Intercept only external providers, which remain blocked in this fixture.
    await context.route(
      (url: URL) => ['http:', 'https:'].includes(url.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
      (route: any) => route.abort(),
    );
  }
  const [website, studio] = await Promise.all(contexts.map((c) => c.newPage()));
  // The public /admin URL was retired (a533a34): the administrator portal now
  // renders only inside Studio. "website" is therefore a second independent
  // Studio session exercising the same shared administrator identity; the
  // variable name is kept because it is referenced throughout the scenarios.
  for (const page of [website, studio]) {
    await page.addInitScript('window.__name = value => value;');
    page.on("pageerror", (error: Error) => errors.push(error.message));
    page.on("console", (message: any) => {
      if (['warning', 'error'].includes(message.type())) console.error('Browser console:', message.text());
    });
    page.on("requestfailed", (request: any) => {
      if (['localhost', '127.0.0.1'].includes(new URL(request.url()).hostname))
        console.error('Loopback request failed:', request.url().split('?')[0], request.failure()?.errorText);
    });
  }
  async function login(page: any, url: string) {
    let verifiedUid: string | undefined;
    const recordSession = async (response: any) => {
      if (
        response.url().endsWith("/api/studio/session") &&
        response.status() === 200
      ) {
        try {
          verifiedUid = (await response.json()).uid;
        } catch {
          // Ignore non-JSON or unrelated successful responses; the UID check below fails closed.
        }
      }
    };
    // Observe session checks before reload/navigation: an existing Firebase
    // identity may restore the backend session without showing the login form.
    page.on("response", recordSession);
    try {
      // A hash-only goto keeps the previous document, whose pending drafts make
      // the Studio shell revert navigation (StudioWorkspace.tsx guard), so reset first.
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.keyboard.press("Escape");

      const entryState = await Promise.race([
        page.getByLabel("Email", { exact: true })
          .waitFor({ state: "visible", timeout: 60000 })
          .then(() => "login" as const),
        page.locator(".pp-admin-workspace")
          .waitFor({ state: "visible", timeout: 60000 })
          .then(() => "workspace" as const),
      ]).catch(async (error: Error) => {
        const body = await page.locator("body").innerText().catch(() => "<unreadable>");
        console.error(
          `DIAGNOSTIC login(${url}) url=${page.url()} body=${JSON.stringify(body.slice(0, 400))} buttons=${JSON.stringify(await page.getByRole("button").allInnerTexts().catch(() => []))}`,
        );
        throw error;
      });

      if (entryState === "workspace") {
        // A prior Firebase identity can transparently re-establish its backend
        // session after a transient/expired-session response. Accept this path
        // only when the server confirms the exact synthetic administrator UID.
        await waitForAdminWorkspace(page);
        await eventually(
          async () => verifiedUid === uid,
          "server-verified administrator UID after session recovery",
        );
        return;
      }

      if (new URL(url).origin === studioOrigin) {
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page.getByLabel("Password", { exact: true }).fill("SyntheticWrongPassword2026!");
        await page.getByRole("button", { name: "Sign in to administration", exact: true }).click();
        await page.getByRole("alert").filter({ hasText: "Email or password was not accepted." }).waitFor();
        assert.equal(
          await page.locator(".pp-admin-workspace").count(),
          0,
          "invalid Firebase credentials never open the protected workspace",
        );
        await page.getByLabel("Password", { exact: true }).fill(password);
      }
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in to administration", exact: true }).click();
      await waitForAdminWorkspace(page);
      await eventually(
        async () => verifiedUid === uid,
        "verified administrator UID",
      );
    } finally {
      page.off("response", recordSession);
    }
  }
  await login(website, studioOrigin + "/#/admin");
  await login(studio, studioOrigin + "/#/admin");
  passed(
    "both independent Studio sessions sign in with the same synthetic Firebase administrator UID",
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
    await waitForAdminWorkspace(page);
  }
  await openAdminFeature(studio, 'clients');
  await studio.getByLabel('Assigned practitioner for Synthetic integration client', {exact:true}).selectOption('browser-audit-practitioner');
  await eventually(async () => (await db.doc('users/browser-audit-client').get()).get('assignedAffiliateId') === 'browser-audit-practitioner', 'client assignment saved by authorized administrator');
  await openAdminFeature(website, 'clients');
  await eventually(async () => await website.getByLabel('Assigned practitioner for Synthetic integration client', {exact:true}).inputValue() === 'browser-audit-practitioner', 'client assignment synchronized across sessions');
  passed('administrator client assignment persists and synchronizes to the website without changing practitioner roles');
  for (const page of [website, studio]) await openAdminFeature(page, 'services');
  const card = (page: any) =>
    page
      .locator("div.space-y-3")
      .filter({
        has: page.getByRole("heading", { name: "Astrology (A)", exact: true }),
      })
      .first();
  // Hold a Studio draft while the other origin commits, then prove optimistic conflict rejection.
  await studio
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("602");
  await website
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("601");
  await card(website).getByRole("switch", { name: "Show original price with strikethrough", exact: true }).click();
  website.once("dialog", (dialog: any) => void dialog.accept());
  await card(website)
    .getByRole("button", { name: "Save & Apply Now", exact: true })
    .click();
  await eventually(
    async () =>
      (await db.doc("publicCatalog/vision").get())
        .get("services")
        .find((s: any) => s.id === "service-a").price === 601,
    "website price save",
  );
  studio.once("dialog", (dialog: any) => void dialog.accept());
  await card(studio)
    .getByRole("button", { name: "Save & Apply Now", exact: true })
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
  await waitForAdminWorkspace(studio);
  await openAdminFeature(studio, 'services');
  assert.equal(
    await studio
      .getByLabel("discounted price for Astrology", { exact: true })
      .inputValue(),
    "601",
  );
  assert.equal(
    (await card(studio).getByRole("switch", { name: "Show original price with strikethrough", exact: true }).getAttribute("aria-checked")) === "true",
    true,
  );
  passed(
    "website pricing and strike-through settings synchronize to Studio without duplicate data",
  );
  await website
    .getByLabel("discounted price for Astrology", { exact: true })
    .fill("603");
  website.once("dialog", (dialog: any) => void dialog.accept());
  await card(website)
    .getByRole("button", { name: "Save & Apply Now", exact: true })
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
  const discountedStrike = card(studio).getByRole("switch", { name: "Show discounted price with strikethrough", exact: true });
  if (await discountedStrike.getAttribute("aria-checked") === "true") await discountedStrike.click();
  await card(studio).getByLabel("Booking button text").fill("Audit locked");
  studio.once("dialog", (dialog: any) => void dialog.accept());
  await card(studio)
    .getByRole("button", { name: "Save & Apply Now", exact: true })
    .click();
  await eventually(
    async () =>
      (await card(website).getByRole("switch", { name: "Show discounted price with strikethrough", exact: true }).getAttribute("aria-checked")) === "false" &&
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
  await website.goto(studioOrigin + "/#/messages");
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
  await website.goto(studioOrigin + "/#/bookings");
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
    "booking updates stream across sessions without altering payment verification",
  );
  await studio.goto(studioOrigin + "/#/notifications");
  await website.goto(studioOrigin + "/#/notifications");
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
    async () => (await website.locator(".pp-admin-workspace").count()) === 0,
    "expired session locks the second Studio session",
  );
  assert.equal(
    await studio
      .getByRole("heading", { name: "Notification inbox", exact: true })
      .count(),
    1,
  );
  passed(
    "a simulated expired-token response locks the second Studio session without affecting the primary administrator session",
  );
  await eventually(
    async () => new URL(website.url()).pathname === "/",
    "expired-session sign-out redirect",
  );
  await website.unroute("**/api/studio/session");
  await login(website, studioOrigin + "/#/admin");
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
  assert.equal(await studio.locator(".studio-app").count(), 0);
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
      (await website.locator(".pp-admin-workspace").count()) === 0 &&
      (await studio
        .getByRole("heading", { name: "Notification inbox", exact: true })
        .count()) === 0,
    "both session revocation",
  );
  passed(
    "administrator deactivation removes private workspaces in both running Studio sessions",
  );
  assert.deepEqual(errors, [], "Unexpected browser JavaScript errors");
  console.log(
    JSON.stringify({
      passed: results.length,
      checks: results,
      mode: "headless Chromium, actual compiled frontends, loopback emulators only",
      android: "pending",
      production: "not accessed",
      traffic: { website: traffic[0], studio: traffic[1], public: publicTraffic },
    }),
  );
  if (process.env.AUDIT_BROWSER_RESULT)
    writeFileSync(
      process.env.AUDIT_BROWSER_RESULT,
      JSON.stringify(
        { passed: results.length, checks: results, android: "pending", traffic: { website: traffic[0], studio: traffic[1], public: publicTraffic } },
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
          "Browser body character count " + index + ":",
          (
            await page
              .locator("body")
              .innerText()
              .catch(() => "")
          ).length,
        );
        await page
          .screenshot({ path: `/tmp/unified-admin-audit-failure-${index}.png` })
          .catch(() => {});
      }
    }
  throw error;
} finally {
  await browser?.close();
  if (studioServer)
    await new Promise<void>((resolve) => studioServer!.close(() => resolve()));
  if (websiteServer)
    await new Promise<void>((resolve) => websiteServer!.close(() => resolve()));
  await (await import("firebase-admin/app")).deleteApp(adminApp);
}
