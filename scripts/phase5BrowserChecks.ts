import { openAdminFeature, waitForAdminWorkspace, assertStudioLocation } from "./adminBrowserNavigation";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { ADMIN_FEATURES } from "../src/shared/adminFeatures";
import { ADMINISTRATION_GROUPS } from "../studio/src/navigationConfig";

export async function phase5BrowserChecks(
  website: any,
  studio: any,
  origins: string[],
  passed: (name: string) => void,
) {
  const artifactDir =
    process.env.PHASE5_ARTIFACT_DIR || "/tmp/studio-phase5-artifacts";
  mkdirSync(artifactDir, { recursive: true });
  const viewports: any[] = [];
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    for (const [index, page] of [website, studio].entries()) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(300);
      for (const feature of ADMIN_FEATURES) {
        await openAdminFeature(page, feature.id);
        if (index === 0) {
          const current = page.locator('#admin-navigation button[aria-current="page"]');
          await current.waitFor({ state: 'visible' });
          assert.equal((await current.innerText()).trim(), feature.label);
        } else {
          await assertStudioLocation(page, feature.id);
          const administrative = ADMINISTRATION_GROUPS.some(group => group.entries.some(entry => entry.id === feature.id));
          const current = width < 1024
            ? administrative ? page.locator('.studio-bottom .nav-items button[aria-current="page"]') : page.locator('.studio-bottom .nav-items a[href="#/workspace"][aria-current="page"]')
            : administrative ? page.locator(`.studio-sidebar .administration-navigation a[href="#/admin/${feature.id}"][aria-current="page"]`) : page.locator('.studio-sidebar .nav-items a[href="#/workspace"][aria-current="page"]');
          await current.waitFor({ state: 'visible' });
          assert.equal(await current.getAttribute('aria-current'), 'page');
        }
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(200);
        if (feature.id === "studio") {
          if (index === 1) await page.getByRole('tab', { name: 'Compose & templates', exact: true }).click();
          const note = page.getByLabel("Edit message", { exact: false });
          if (await note.count()) {
            const original = await note.inputValue();
            await note.fill("Synthetic long administrator note ".repeat(100));
            assert.equal(
              await page.evaluate(
                () => document.documentElement.scrollWidth > innerWidth + 1,
              ),
              false,
            );
            await note.fill(original);
          }
        }
        await page
          .waitForFunction(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
            undefined,
            { timeout: 3000 },
          )
          .catch(() => {});
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        );
        if (overflow)
          console.error(
            "Document dimensions",
            await page.evaluate(() => ({
              width: innerWidth,
              scroll: document.documentElement.scrollWidth,
              body: document.body.scrollWidth,
              x: scrollX,
            })),
          );
        if (overflow)
          console.error(
            "Overflow elements",
            await page.evaluate(() =>
              [...document.querySelectorAll("*")]
                .filter((el) => {
                  const r = el.getBoundingClientRect();
                  return (
                    r.width &&
                    r.right > innerWidth + 1 &&
                    !el.closest(".overflow-x-auto")
                  );
                })
                .slice(-15)
                .map((el) => ({
                  tag: el.tagName,
                  classes: el.className,
                  text: el.textContent?.slice(0, 80),
                  width: el.getBoundingClientRect().width,
                })),
            ),
          );
        assert.equal(
          overflow,
          false,
          `${index ? "Studio" : "Website"} ${feature.id} overflow at ${width}`,
        );
      }
      await openAdminFeature(page, 'services');
      await page.screenshot({
        path: `${artifactDir}/${index ? "studio" : "website"}-${width}.png`,
        fullPage: true,
      });
      if (index === 1 && width < 1024) {
        const save = page
          .getByRole("button", { name: "Save & Apply Now", exact: true })
          .last();
        await save.scrollIntoViewIfNeeded();
        const saveBox = await save.boundingBox();
        const navBox = await page.locator(".studio-bottom").boundingBox();
        assert.ok(
          saveBox &&
            navBox &&
            saveBox.y >= 0 &&
            saveBox.y + saveBox.height <= navBox.y,
          `Bottom navigation obscures save at ${width}`,
        );
      }
      viewports.push({
        interface: index ? "Studio" : "Website",
        width,
        sections: 14,
        overflow: false,
      });
    }
    if (width < 1024) {
      const nav = studio.getByRole("navigation", { name: "Mobile navigation" });
      assert.deepEqual(await nav.locator(".nav-items > * span").allTextContents(), [
        "Home",
        "Bookings",
        "Messages",
        "Workspace",
        "Admin",
      ]);
      assert.deepEqual(
        await nav
          .locator("a")
          .evaluateAll((links: HTMLAnchorElement[]) =>
            links.map((a) => a.getAttribute("href")),
          ),
        ["#/home", "#/bookings", "#/messages", "#/workspace"],
      );
      const boxes = await nav.locator(".nav-items > *").evaluateAll((links: HTMLElement[]) =>
        links.map((a) => ({
          w: a.getBoundingClientRect().width,
          h: a.getBoundingClientRect().height,
        })),
      );
      assert.ok(
        boxes.every(
          (b: any) => b.w >= 44 && b.h >= 44 && Math.abs(b.w - boxes[0].w) < 1,
        ),
      );
    } else {
      assert.equal(
        await studio.locator(".studio-sidebar").getByRole("link", { name: "Settings", exact: true }).count(),
        0,
        "profile Settings must not appear in persistent desktop navigation",
      );
    }
  }
  writeFileSync(
    `${artifactDir}/viewports.json`,
    JSON.stringify(viewports, null, 2),
  );
  passed(
    "Phase 5: all 14 shared sections accessible with no page overflow at six widths in both interfaces; five equal touch-sized tabs and account-only profile Settings",
  );

  await studio.setViewportSize({ width: 375, height: 700 });
  const trigger = studio.getByRole("button", {
    name: "Account menu",
    exact: true,
  });
  await trigger.click();
  const menu = studio.getByRole("region", {
    name: "Account menu",
    exact: true,
  });
  await menu.getByRole("heading", { name: "Account information" }).waitFor();
  assert.equal(await trigger.getAttribute("aria-expanded"), "true");
  const appearance = menu.locator("#studio-appearance");
  await appearance.evaluate((control: HTMLElement) => {
    if (document.activeElement !== control)
      throw Error("Appearance selector did not receive initial focus");
  });
  await studio.keyboard.press("Tab");
  await menu
    .getByRole("link", { name: "Settings", exact: true })
    .evaluate((link: HTMLElement) => {
      if (document.activeElement !== link)
        throw Error("Settings did not follow Appearance in the keyboard order");
    });
  await studio.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  assert.ok(
    await trigger.evaluate((el: HTMLElement) => el === document.activeElement),
  );
  await studio.keyboard.press("Enter");
  await menu.waitFor();
  await studio.locator(".mobile-brand").click();
  await menu.waitFor({ state: "hidden" });
  await trigger.click();
  await menu.getByRole("link", { name: "Settings", exact: true }).click();
  await studio
    .getByRole("heading", { name: "Settings", exact: true })
    .waitFor();
  assert.equal(
    await studio.locator('.studio-bottom [aria-current="page"]').count(),
    0,
  );
  assert.match(
    await studio.locator(".settings").innerText(),
    /(?:development|build):(?:local|release)-[a-zA-Z0-9._-]+/,
  );
  // Short visual viewport approximates available space; a physical keyboard is a device check.
  await studio.setViewportSize({ width: 375, height: 360 });
  await trigger.click();
  const bounds = await menu.boundingBox();
  assert.ok(bounds && bounds.y + bounds.height <= 361);
  await studio.keyboard.press("Escape");
  passed(
    "Phase 5: profile disclosure supports keyboard, Escape/focus return, outside dismissal, Settings routing without a false bottom active tab, and a short viewport",
  );
  await studio.goto(origins[1] + "/#/admin");
  await waitForAdminWorkspace(studio);
  await openAdminFeature(studio, 'bookings');
  await studio
    .getByRole("button", { name: "View", exact: true })
    .first()
    .click();
  const dialog = studio.getByRole("dialog", { name: "Booking details" });
  await dialog.waitFor();
  assert.ok(
    await dialog.evaluate(
      (el: HTMLElement) => el.getBoundingClientRect().height <= innerHeight + 1,
    ),
  );
  await dialog
    .getByText("99999999 INR", { exact: true })
    .scrollIntoViewIfNeeded();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  passed(
    "Phase 5: long client name and large INR booking details remain reachable in a short modal viewport",
  );
  await openAdminFeature(studio, 'services');
  const price = studio.getByLabel("discounted price for Astrology", {
    exact: true,
  });
  const oldPrice = await price.inputValue();
  const card = studio
    .locator("div.space-y-3")
    .filter({
      has: studio.getByRole("heading", { name: "Astrology (A)", exact: true }),
    })
    .first();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered!: () => void;
  const pending = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let continued!: () => void;
  const handled = new Promise<void>((resolve) => {
    continued = resolve;
  });
  const routePattern = "**/api/studio/administration/services";
  const intercept = async (route: any) => {
    if (route.request().method() === "PUT") {
      entered();
      await hold;
    }
    await route.continue();
    if (route.request().method() === "PUT") continued();
  };
  await studio.route(routePattern, intercept);
  try {
    await price.fill(String(Number(oldPrice) + 1));
    studio.once("dialog", (dialog: any) => void dialog.accept());
    await card
      .getByRole("button", { name: "Save & Apply Now", exact: true })
      .click();
    await pending;
    await trigger.click();
    await menu.getByRole("link", { name: "Settings", exact: true }).click();
    await assertStudioLocation(studio, 'services');
    await studio
      .getByText(
        "Wait for the central save to finish before leaving this workspace.",
        { exact: true },
      )
      .waitFor();
  } finally {
    release();
    await handled;
    await studio.unroute(routePattern, intercept);
  }
  await studio
    .getByText("All changes saved centrally.", { exact: true })
    .waitFor();
  passed("Phase 5: profile Settings cannot bypass a pending central save");
  await studio.goto(origins[1] + "/#/admin");
  await waitForAdminWorkspace(studio);
  await website.setViewportSize({ width: 1280, height: 900 });
  await studio.setViewportSize({ width: 1280, height: 900 });
}
