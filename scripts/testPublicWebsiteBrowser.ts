/** Local public-product audit. External providers are mocked unavailable; no real API/payments. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import { DEMO_SETTINGS, DEMO_SERVICES } from "../src/services/demoData";
import { publicAdminProjection } from "../src/server/adminPublicProjection";
import { browserSecurityHeaders } from "../src/shared/browserSecurity";
const browserRequire = createRequire(new URL('../tools/browser/package.json', import.meta.url));
const { chromium } = browserRequire(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const axePath = process.env.AXE_CORE_PATH || browserRequire.resolve("axe-core/axe.min.js");
const root = path.resolve(process.env.PUBLIC_WEBSITE_OUTPUT || "dist");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const base = /(?:src|href)="([^" ]*\/)assets\//.exec(html)?.[1] || "/";
const origin = "http://127.0.0.1:4194";
const app = express();
const localCsp = browserSecurityHeaders()["Content-Security-Policy"].replaceAll("https://purvaphalguni.com", origin);
app.use((_req, res, next) => { res.setHeader("Content-Security-Policy", localCsp); next(); });
app.get("/__test/axe.min.js", (_req, res) =>
  res.type("application/javascript").send(readFileSync(axePath, "utf8")),
);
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
  if (!await page.evaluate(() => !!(window as any).axe)) await page.addScriptTag({ url: origin + "/__test/axe.min.js" });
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
  const engineConsoleErrors: string[] = [];
  const engineAssetFailures: string[] = [];
  page.on("pageerror", (e: Error) => errors.push(e.message));
  page.on("requestfailed", (request: any) => {
    if (/CelestialQueryEngine\.js|public-fonts\.css|\/fonts\/.*\.woff2/i.test(request.url())) engineAssetFailures.push(request.url());
  });
  page.on("response", (response: any) => {
    if (/CelestialQueryEngine\.js|public-fonts\.css|\/fonts\/.*\.woff2/i.test(response.url()) && !response.ok()) engineAssetFailures.push(response.status() + " " + response.url());
  });
  page.on("console", (message: any) => {
    if (["error", "warning"].includes(message.type()) && /Celestial Query Engine|CelestialQueryEngine\.js|Refused to (?:execute|load)|Content Security Policy/i.test(message.text())) engineConsoleErrors.push(message.text());
  });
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
      }
      await page.waitForFunction(() =>
        !document.querySelector("#root")?.hasAttribute("inert")
      );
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

        await reject.waitFor({ state: "visible" });
        await accept.waitFor({ state: "visible" });
        await reject.focus();
        await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Reject all");
        await page.keyboard.press("Tab");
        await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Accept all");
        assert.equal(await accept.evaluate((node: Element) => document.activeElement === node), true);
        await page.keyboard.press("Shift+Tab");
        await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Reject all");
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
  // The Celestial Query Engine must execute under the same strict CSP used by production.
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin + base.replace(/\/$/, "") + "/astrologers-corner", { waitUntil: "domcontentloaded" });
    const testingNoticeDismiss = page.locator("#testing-phase-dismiss");
    if (await testingNoticeDismiss.isVisible()) await testingNoticeDismiss.click();
    await page.waitForFunction(() => !document.querySelector("#root")?.hasAttribute("inert"));
    const engine = page.frameLocator('iframe[title="PurvaPhalguni Celestial Query Engine"]');
    await engine.locator("h1.brand-title").waitFor({ state: "visible", timeout: 30000 });
    assert.equal(await engine.locator("h1.brand-title").textContent(), "Astrologer's Corner");
    assert.equal(await engine.locator(".brand-mark, .brand-divider").count(), 0, "duplicated brand label is removed");
    await engine.locator("#chartSvg").waitFor({ state: "attached", timeout: 30000 });
    assert.equal(await page.locator('iframe[title="PurvaPhalguni Astrologer\'s Corner"]').count(), 1);
    await page.waitForFunction(() => {
      const frame = document.querySelector('iframe[title="PurvaPhalguni Astrologer\'s Corner"]') as HTMLIFrameElement | null;
      return !!frame && Number.parseFloat(frame.style.height) > 1200;
    }, { timeout: 30000 });
    assert.ok(await engine.locator("#chartSvg rect").count() >= 1, "chart square renders");
    assert.ok(await engine.locator("#chartSvg line").count() >= 2, "chart diagonals render");
    assert.equal(await engine.locator("#chartSvg .planet-node").count(), 9, "nine planet placements render in the chart");
    assert.equal(await engine.locator("#lagnaSelect option").count(), 12, "all 12 Lagna options render");
    assert.equal(await engine.locator("#chartHeading").textContent(), "North Indian");
    assert.equal(await engine.locator("#resultsMeta").textContent(), "Showing today's live transit above", "initial results metadata is not a stale-change message");
    assert.equal(await engine.locator("#planetTableBody .pos-row").count(), 9, "nine traditional Grahas are the default");
    assert.equal(await engine.locator("#panchangStrip .panchang-item").count(), 5, "all five Panchang limbs render");
    await engine.locator("#transitsList .transit-row").first().waitFor({ state: "visible", timeout: 60000 });
    const initialSkyText = (await engine.locator("#planetTableBody").innerText()) + (await engine.locator("#panchangStrip").innerText()) + (await engine.locator("#transitsList").innerText());
    assert.doesNotMatch(initialSkyText, /\b(?:NaN|undefined|Infinity)\b/, "initial engine values must be finite");
    checks.push(`${width}: strict-CSP engine boots, populates Lagna/chart/positions/Panchang/transits`);

    const chartBeforeRotation = await engine.locator("#chartSvg").innerHTML();
    await engine.locator("#lagnaSelect").selectOption("4");
    assert.equal(await engine.locator("#lagnaSelect").inputValue(), "4");
    assert.notEqual(await engine.locator("#chartSvg").innerHTML(), chartBeforeRotation, "Lagna selection rotates the chart");
    await engine.locator('#vargaTabs [data-varga="d9"]').click();
    assert.match(await engine.locator("#posTableTitle").textContent() || "", /D9/);
    await engine.locator('#vargaTabs [data-varga="d1"]').click();
    await engine.locator('#styleTabs [data-style="south"]').click();
    await engine.locator('#styleTabs [data-style="western"]').click();
    await engine.locator('#styleTabs [data-style="north"]').click();
    await engine.locator('#directionTabs [data-dir="past"]').click();
    assert.equal(await engine.locator("#searchBtn").textContent(), "Find Past Dates");
    await engine.locator('#directionTabs [data-dir="future"]').click();
    assert.equal(await engine.locator("#searchBtn").textContent(), "Find Future Dates");
    await engine.locator("#themeToggleBtn").click();
    assert.equal(await engine.locator("html").getAttribute("data-theme"), "night");
    await engine.locator("#themeToggleBtn").click();
    assert.equal(await engine.locator("html").getAttribute("data-theme"), "linen");
    await engine.locator("#timezoneSelect").selectOption("America/New_York");
    await engine.locator("#ayanamshaChips button").filter({ hasText: "KP" }).click();
    assert.match(await engine.locator("#headerAyanamshaReadout").innerText(), /KP/);
    assert.equal(await engine.locator("#transitsAyanamshaLabel").textContent(), "KP");
    await engine.locator("#ayanamshaChips button").filter({ hasText: "Raman" }).click();
    assert.match(await engine.locator("#headerAyanamshaReadout").innerText(), /Raman/);
    await engine.locator("#ayanamshaChips button").filter({ hasText: "Tropical" }).click();
    assert.match(await engine.locator("#headerAyanamshaReadout").innerText(), /Tropical/);
    await engine.locator("#ayanamshaChips button").filter({ hasText: "Lahiri" }).click();

    await engine.locator("#addPlacementBtn").click();
    const sign = engine.locator('#placementsContainer [data-field="signIndex"]');
    const nak = engine.locator('#placementsContainer [data-field="nakshatra"]');
    await sign.selectOption("0");
    await nak.selectOption("Ashwini");
    await engine.locator('#placementsContainer [data-pada="2"]').click();
    assert.equal(await engine.locator('#placementsContainer [data-pada="2"]').getAttribute("class").then((v: string | null) => v?.includes("active")), true);
    await sign.selectOption("1");
    assert.equal(await nak.inputValue(), "", "changing Rashi clears an incompatible Nakshatra");
    assert.match(await engine.locator("#resultsMeta").textContent() || "", /parameters changed/i, "filter changes clear stale results");
    checks.push(`${width}: Lagna, D1/D9, chart styles, Future/Past, theme, timezone and Rashi/Nakshatra/Pada controls work`);

    // A preset exercises the actual search loop in both directions.
    const preset = engine.locator("#presetBar button").filter({ hasText: "Budhaditya Yoga" });
    await preset.click();
    await engine.locator("#resultsMeta").filter({ hasText: /upcoming|future/i }).waitFor({ state: "visible", timeout: 60000 });
    assert.equal(await engine.locator("#searchBtn").isDisabled(), false, "Future search returns control to the search button");
    const futureMeta = await engine.locator("#resultsMeta").textContent() || "";
    assert.match(futureMeta, /upcoming|future/i);
    await engine.locator('#directionTabs [data-dir="past"]').click();
    await preset.click();
    await engine.locator("#resultsMeta").filter({ hasText: /past/i }).waitFor({ state: "visible", timeout: 60000 });
    assert.equal(await engine.locator("#searchBtn").isDisabled(), false, "Past search returns control to the search button");
    assert.match(await engine.locator("#resultsMeta").textContent() || "", /past/i);
    checks.push(`${width}: Future and Past search complete and return control to the interface`);

    // Planet details retain the mobile bottom-sheet / desktop right-drawer transition.
    await engine.locator('#transitsList .transit-row').filter({ hasText: "Jupiter" }).first().click();
    await engine.locator("#planetModalBackdrop.open").waitFor({ state: "visible" });
    const drawer = engine.locator(".planet-modal");
    const transition = await drawer.evaluate((node: Element) => getComputedStyle(node).transition);
    assert.match(transition, /transform/);
    await page.waitForTimeout(450);
    assert.match(await drawer.evaluate((node: Element) => getComputedStyle(node).transform), /matrix\(1, 0, 0, 1, 0, 0\)/, "drawer completes its responsive slide-in transition");
    await engine.locator("#pmCloseBtn").click();
    await engine.locator("#planetModalBackdrop.open").waitFor({ state: "hidden" });

    await engine.locator("[data-outer-toggle]").first().click();
    await engine.locator("#planetTableBody .pos-row").nth(11).waitFor({ state: "attached" });
    assert.equal(await engine.locator("#planetTableBody .pos-row").count(), 12, "outer toggle adds Uranus, Neptune and Pluto");
    await engine.locator('#transitsList .transit-row').filter({ hasText: "Uranus" }).first().click();
    await engine.locator("#planetModalBackdrop.open").waitFor({ state: "visible" });
    assert.equal(await engine.locator("#planetModalContent .pm-step-title").count(), 5, "outer planet detail keeps all five guide sections");
    assert.match(await engine.locator("#planetModalContent").innerText(), /Nakshatra Affinity/i);
    assert.match(await engine.locator("#planetModalContent").innerText(), /No official Vimshottari Dasha lordship/i);
    await engine.locator("#pmCloseBtn").click();
    await engine.locator("[data-outer-toggle]").first().click();
    assert.equal(await engine.locator("#planetTableBody .pos-row").count(), 9);
    checks.push(`${width}: outer-planet toggle, five-part guide and responsive detail drawer work`);
  }
  assert.deepEqual(engineConsoleErrors, [], "no engine console errors, warnings or CSP violations");
  assert.deepEqual(engineAssetFailures, [], "engine script, local font CSS and font files load successfully");
  checks.push("Celestial Query Engine emits no console errors/warnings and all local assets load under strict CSP");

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
