/** Local public-product audit. External providers are mocked unavailable; no real API/payments. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import { DEMO_SETTINGS, DEMO_SERVICES } from "../src/services/demoData";
import { publicAdminProjection } from "../src/server/adminPublicProjection";
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const axePath =
  process.env.AXE_CORE_PATH || require.resolve("axe-core/axe.min.js");
const root = path.resolve("dist");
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
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, heading] of [
      ["/", "The sky is a map."],
      ["/ayurveda/kapha", "Kapha Constitution"],
      ["/ayurveda/pitta", "Pitta Constitution"],
      ["/ayurveda/vata", "Vata Constitution"],
      ["/ram-shalaka", "श्री राम शलाका प्रश्नावली"],
    ]) {
      await page.goto(origin + base.replace(/\/$/, "") + route, {
        waitUntil: "domcontentloaded",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1800);
      const consent = page.getByRole("button", {
        name: "Necessary Only",
        exact: true,
      });
      if (await consent.count()) await consent.click();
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
      await page.addScriptTag({ path: axePath });
      const audit = await page.evaluate(async () =>
        (window as any).axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          },
        }),
      );
      findings.push(
        ...audit.violations.map((v: any) => ({
          severity: v.impact,
          check: v.id,
          route,
          width,
          description: v.description,
          helpUrl: v.helpUrl,
          targets: v.nodes.slice(0, 5).map((n: any) => n.target),
          examples: v.nodes.slice(0, 3).map((n: any) => ({
            target: n.target,
            failureSummary: n.failureSummary,
          })),
          count: v.nodes.length,
        })),
      );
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
          'section[aria-label="Explore six PurvaPhalguni services"] button[aria-label^="Book "], section[aria-label="Explore six PurvaPhalguni services"] button[aria-label^="Focus "]',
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
      `Public accessibility quality gate failed: ${serious.length} serious/critical groups require owner review; no visual fixes were applied.`,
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
