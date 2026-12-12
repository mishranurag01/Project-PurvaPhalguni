/** Local public-product audit. External providers are mocked unavailable; no real API/payments. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import { DEMO_SETTINGS, DEMO_SERVICES } from "../src/services/demoData";
import { publicAdminProjection } from "../src/server/adminPublicProjection";
const browserRequire = createRequire(new URL('../tools/browser/package.json', import.meta.url));
const { chromium } = browserRequire(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const axePath = process.env.AXE_CORE_PATH || browserRequire.resolve("axe-core/axe.min.js");
const root = path.resolve(process.env.PUBLIC_WEBSITE_OUTPUT || "dist");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const base = /(?:src|href)="([^" ]*\/)assets\//.exec(html)?.[1] || "/";
const origin = "http://127.0.0.1:4194";
const app = express();
app.get("/api/administration-public", (_req, res) =>
  res.json({
    settings: publicAdminProjection("settings", DEMO_SETTINGS),
    services: publicAdminProjection("services", DEMO_SERVICES),
    reviews: [],
  }),
);
app.use("/api", (_req, res) =>
  res.status(503).json({ error: "Synthetic unavailable backend" }),
);
app.use(base, express.static(root));
app.use(express.static(root));
app.get("*", (_req, res) => res.sendFile(path.join(root, "index.html")));
const server = await new Promise<any>((resolve) => {
  const server = app.listen(4194, "127.0.0.1", () => resolve(server));
});
const checks: string[] = [],
  findings: any[] = [],
  functionalErrors: string[] = [],
  measurements: any[] = [];
async function auditPublic(page: any, route: string, width: number, selector?: string) {
  if (!await page.evaluate(() => !!(window as any).axe)) await page.addScriptTag({ path: axePath });
      const audit = await page.evaluate(async (selector: string | undefined) =>
        (window as any).axe.run(selector ? document.querySelector(selector) : document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        }), selector,
      );
      findings.push(
        ...audit.violations.map((v: any) => ({
          severity: v.impact,
          check: v.id,
          route,
          width,
          description: v.description,
          helpUrl: v.helpUrl,
          targets: v.nodes.map((n: any) => n.target),
          examples: v.nodes.map((n: any) => ({
            target: n.target,
            failureSummary: n.failureSummary,
          })),
          count: v.nodes.length,
        })),
      );
  console.log(`Axe ${route} at ${width}px: ${audit.violations.length} groups`);
}
let browser: any;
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
    hasTouch: true,
    viewport: { width: 375, height: 900 },
  });
  await context.route("**/*", (route: any) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.fulfill({
          status: 503,
          contentType: "application/json",
          body: '{"error":"synthetic external provider unavailable"}',
        }),
  );
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e: Error) => errors.push(e.message));
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, heading] of [
      ["/", "The sky is a map."],
      ["/ayurveda/kapha", "Kapha Constitution"],
      ["/ayurveda/pitta", "Pitta Constitution"],
      ["/ayurveda/vata", "Vata Constitution"],
      ["/ram-shalaka", "श्री राम शलाका प्रश्नावली"],
    ]) {
      if (width === 320 && route !== "/ram-shalaka") continue;
      // This fixture deliberately blocks Firebase. Wait for the one-time public
      // API fallback instead of auditing transient demo reviews during startup.
      const publicReady = route === '/' ? page.waitForResponse((response: any) => new URL(response.url()).pathname === '/api/administration-public' && response.status() === 200) : undefined;
      await page.goto(origin + base.replace(/\/$/, "") + route, {
        waitUntil: "domcontentloaded",
      });
      if (publicReady) {
        await publicReady;
        await page.waitForFunction(() => !document.querySelector('#reviews .group'));
      }
      await page.keyboard.press("Escape");
      // Audit the loaded route, rather than racing lazy chunks on a fixed delay.
      await page.locator("h1").filter({ hasText: heading }).waitFor({ state: "visible" });
      if (route === "/") {
        // The product intentionally defers this chunk; audit its rendered state.
        await page.getByRole("region", { name: "Explore six PurvaPhalguni services" }).waitFor({ state: "visible" });
      }
      // Dismiss the first-visit testing notice before auditing the app's
      // cookie-consent dialog. The notice intentionally makes #root inert.
      const testingNoticeDismiss = page.locator("#testing-phase-dismiss");
      if (await testingNoticeDismiss.isVisible()) {
        await testingNoticeDismiss.click();
        await page.waitForFunction(() =>
          !document.querySelector("#root")?.hasAttribute("inert")
        );
      }
      // Consent is mounted after the first render. Wait for a decision or the
      // dialog before deciding whether an interaction needs to be audited.
      await page.waitForFunction(() => !!localStorage.getItem('purva_cookie_consent') || !!document.querySelector('[data-cookie-consent-banner]'));
      const consentBanner = page.getByRole("region", { name: "Cookie preferences", exact: true });
      if (await consentBanner.count()) {
        const reject = page.getByRole("button", { name: "Reject all", exact: true });
        const accept = page.getByRole("button", { name: "Accept all", exact: true });
        const customize = page.getByRole("button", { name: "Customise cookies", exact: true });

        const placement = await consentBanner.evaluate((node: Element) => {
          const rect = node.getBoundingClientRect();
          return { top: rect.top, bottom: rect.bottom, height: rect.height, viewportHeight: innerHeight };
        });
        assert.ok(placement.height > 0 && placement.bottom >= placement.viewportHeight - 2,
          `Cookie consent strip is not anchored to the viewport bottom: ${JSON.stringify(placement)}`);
        assert.ok(placement.top > placement.viewportHeight / 2,
          `Cookie consent strip is not a compact bottom sheet: ${JSON.stringify(placement)}`);

        await reject.focus();
        await page.keyboard.press("Tab");
        assert.equal(await accept.evaluate((node: Element) => document.activeElement === node), true);
        await page.keyboard.press("Shift+Tab");
        assert.equal(await reject.evaluate((node: Element) => document.activeElement === node), true);
        await auditPublic(page, route + '#cookie-consent', width, '[data-cookie-consent-banner]');

        await customize.click();
        const settingsDialog = page.getByRole("dialog", { name: "Customise your preferences", exact: true });
        await settingsDialog.waitFor({ state: "visible" });
        await auditPublic(page, route + '#cookie-settings', width, '[aria-labelledby="cookie-settings-title"]');
        await page.keyboard.press("Escape");
        await settingsDialog.waitFor({ state: "hidden" });
        await page.waitForFunction(() => document.querySelector('[data-cookie-consent-banner]')?.contains(document.activeElement));
        checks.push("cookie preferences sheet supports Escape and restores focus to customisation");

        await reject.click();
        await page.waitForFunction(() =>
          !!localStorage.getItem('purva_cookie_consent') &&
          !document.querySelector('[data-cookie-consent-banner]')
        );
        checks.push("non-blocking bottom cookie strip offers clear accept/reject choices and optional customisation");
      }
      if (route === "/ram-shalaka") {
        const cells = page.locator('button[aria-label^="Select cell "]');
        assert.equal(await cells.count(), 225);
        assert.equal(await cells.evaluateAll((nodes: Element[]) => nodes.every(node => {
          const box = node.getBoundingClientRect(); return box.width >= 24 && box.height >= 24;
        })), true);
        await cells.first().tap();
        assert.equal(await cells.first().getAttribute("aria-pressed"), "true");
        await cells.last().scrollIntoViewIfNeeded();
        await cells.last().focus();
        await page.keyboard.press("Enter");
        assert.equal(await cells.last().getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator('button[aria-label^="Select cell "][aria-pressed="true"]').count(), 1);
        await page.getByRole("button", { name: "Enlarge cells", exact: true }).click();
        await page.getByRole("button", { name: "Use standard cells", exact: true }).waitFor();
        const enlargedWidth = await cells.first().evaluate((node: Element) => node.getBoundingClientRect().width);
        assert.ok(enlargedWidth >= 44, `Enlarged cell width: ${enlargedWidth}px`);
        if (width === 375) await page.screenshot({ path: '/tmp/phase6-ram-mobile.png', fullPage: true });
        await page.getByRole("button", { name: "Use standard cells", exact: true }).click();
        checks.push(`${width}: all 225 mapped cells have minimum targets, enlargement and keyboard selection`);
      }
      const h1 = await page.locator("h1").allTextContents();
      if (!h1.some((h: string) => h.includes(heading)))
        functionalErrors.push(
          `${width} ${route}: expected ${heading}; found ${h1.join(" / ")}`,
        );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      );
      if (overflow)
        findings.push({
          severity: "moderate",
          check: "responsive-overflow",
          route,
          width,
          reproduction:
            "Open route at this viewport; compare scrollWidth with innerWidth.",
        });
      await auditPublic(page, route, width);
      measurements.push(
        await page.evaluate(() => {
          const n = performance.getEntriesByType(
            "navigation",
          )[0] as PerformanceNavigationTiming;
          return {
            url: location.pathname,
            width: innerWidth,
            domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
            resourceBytes: performance
              .getEntriesByType("resource")
              .reduce(
                (sum, e) =>
                  sum + (e as PerformanceResourceTiming).encodedBodySize,
                0,
              ),
          };
        }),
      );
      if (route === "/") {
        const carousel = page.getByRole("region", {
          name: "Explore six PurvaPhalguni services",
        });
        // Section has an explicit accessible name; six original service-card controls stay present.
        const cards = page.locator(
          'section[aria-label="Explore six PurvaPhalguni services"] button[data-service-action]',
        );
        assert.equal(await cards.count(), 6);
        checks.push(
          `${width}: celestial hero and six original service cards present`,
        );
        await page.keyboard.press("Tab");
        if (await page.evaluate(() => document.activeElement === document.body))
          findings.push({
            severity: "moderate",
            check: "keyboard-focus-review",
            route,
            width,
            reproduction:
              "First Tab after initial render left focus on body; manually verify focus order with assistive technology.",
          });
      }
    }
  }
  for (const route of ["/admin", "/client", "/affiliate"]) {
    await page.goto(origin + base.replace(/\/$/, "") + route);
    await page.waitForTimeout(500);
    assert.equal(await page.locator("#admin-navigation").count(), 0);
    checks.push(
      `${route}: unauthenticated visitor cannot see private administration`,
    );
  }
  assert.deepEqual(errors, []);
  checks.push("no uncaught browser exceptions during public route audit");
  const dir = process.env.PHASE6_ARTIFACT_DIR || "/tmp/phase6-artifacts";
  mkdirSync(dir, { recursive: true });
  const result = {
    checks,
    functionalErrors,
    findings,
    measurements,
    limitations: [
      "Synthetic unavailable external providers",
      "Local timings are not field Core Web Vitals",
      "Automated axe findings require owner review; not a WCAG certification",
      "No actual production or device delivery tested",
    ],
  };
  writeFileSync(
    path.join(dir, "public-audit.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(
    JSON.stringify({
      passed: checks.length,
      functionalFailures: functionalErrors.length,
      accessibilityAndLayoutFindings: findings.length,
      evidence: path.join(dir, "public-audit.json"),
    }),
  );
  const serious = findings.filter((item) =>
    ["serious", "critical"].includes(item.severity),
  );
  if (serious.length) {
    console.error(
      `Public accessibility quality gate failed: ${serious.length} serious/critical groups remain unresolved; review the saved evidence.`,
    );
    process.exitCode = 1;
  }
  if (functionalErrors.length) {
    console.error(functionalErrors.join("\n"));
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
