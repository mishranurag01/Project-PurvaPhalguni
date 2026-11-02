/** Actual local stack acceptance; run inside Auth/Firestore emulators:exec. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { requireStudioEmulators } from "./studioEmulatorGuard";

requireStudioEmulators({
  ...process.env,
  FIREBASE_PROJECT_ID: "demo-purvaphalguni",
});
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const stack = spawn(
  process.execPath,
  ["--import", "tsx", "scripts/studioLocalStack.ts", "--android"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      STUDIO_LOCAL_DEV_PORT: "3110",
      STUDIO_LOCAL_PREVIEW_PORT: "3111",
    },
  },
);
let exited = false;
stack.once("exit", () => {
  exited = true;
});
let browser: any;
async function ready(port: number) {
  for (let attempt = 0; attempt < 600; attempt++) {
    if (exited) throw new Error("Local stack exited before readiness");
    try {
      if (
        (
          await fetch(`http://127.0.0.1:${port}/`, {
            signal: AbortSignal.timeout(1000),
          })
        ).ok
      )
        return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Studio port ${port} did not start`);
}
try {
  await Promise.all([ready(3110), ready(3111)]);
  browser = await chromium.launch({
    headless: true,
    args: ["--no-proxy-server"],
  });
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  for (const port of [3111, 3110]) {
    await page.goto(`http://127.0.0.1:${port}/#/admin`);
    assert.equal(await page.evaluate(() => window.isSecureContext), true);
    await page
      .getByLabel("Email", { exact: true })
      .fill("admin@studio.example.test");
    await page.getByLabel("Password", { exact: true }).fill("StudioDemo2026!");
    const session = page.waitForResponse(
      (response: any) =>
        response.url().endsWith("/api/studio/session") &&
        response.status() === 200,
    );
    await page
      .getByRole("button", { name: "Sign in to administration", exact: true })
      .click();
    await session;
    await page.locator("#admin-navigation").waitFor({ timeout: 60000 });
    console.log(`PASS actual Studio login and same-origin API proxy :${port}`);
  }
  await page.goto("http://127.0.0.1:3111/#/settings");
  await page.waitForFunction(
    () => !!navigator.serviceWorker.controller,
    undefined,
    { timeout: 30000 },
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await context.setOffline(true);
  await page.goto("http://127.0.0.1:3111/offline-acceptance");
  assert.match(await page.locator("body").innerText(), /reconnect/i);
  assert.equal(await page.locator("#admin-navigation").count(), 0);
  await context.setOffline(false);
  const reverified = page.waitForResponse(
    (response: any) =>
      response.url().endsWith("/api/studio/session") &&
      response.status() === 200,
  );
  await page.goto("http://127.0.0.1:3111/#/admin");
  await reverified;
  await page.locator("#admin-navigation").waitFor({ timeout: 60000 });
  assert.deepEqual(errors, []);
  console.log(
    "PASS built mobile shell, worker, offline fallback and reconnection authorization",
  );
} finally {
  await browser?.close();
  if (!exited) {
    const stopped = new Promise((resolve) => stack.once("exit", resolve));
    stack.kill("SIGTERM");
    await stopped;
  }
}
