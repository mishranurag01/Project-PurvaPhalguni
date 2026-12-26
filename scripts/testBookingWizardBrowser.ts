import { paymentReceiptHtml } from "../src/server/paymentReceipt";
/** Isolated visual/input regression. External authentication is deliberately unavailable. */
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import { createRequire } from "node:module";
import { writeFileSync, unlinkSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { build } from "vite";
import express from "express";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
const require = createRequire(import.meta.url);
const { chromium } = require("../tools/browser/node_modules/playwright");
const useEmulators = process.argv.includes("--emulators");
let emulatorServices:
  | Awaited<
      ReturnType<
        typeof import("../src/server/firebaseAdmin").getFirebaseAdminServices
      >
    >
  | undefined;
if (useEmulators) {
  const { configureStudioEmulators } = await import("./studioEmulatorGuard");
  configureStudioEmulators();
  emulatorServices = (
    await import("../src/server/firebaseAdmin")
  ).getFirebaseAdminServices();
  const { DEMO_SERVICES } = await import("../src/services/demoData");
  // Publish the bundled catalog unchanged: the app caches the published catalog,
  // and a direct reprice would make the client's acknowledgement disagree with
  // the server's trusted price.
  await emulatorServices.db.doc("publicCatalog/vision").set({
    services: DEMO_SERVICES,
  });
  // Vite reads prefixed values from process.env, which keeps `import.meta.env`
  // optional in the app source and works the same way as a real build.
  process.env.VITE_STUDIO_LOCAL_EMULATORS = "true";
  process.env.VITE_STUDIO_AUTH_EMULATOR_HOST =
    process.env.FIREBASE_AUTH_EMULATOR_HOST;
  process.env.VITE_STUDIO_FIRESTORE_EMULATOR_HOST =
    process.env.FIRESTORE_EMULATOR_HOST;
  process.env.VITE_STUDIO_FIREBASE_CONFIG = JSON.stringify({
    apiKey: "demo-key",
    authDomain: "localhost",
    projectId: "demo-purvaphalguni",
    appId: "demo-booking-browser",
  });
}
const fixture = ".booking-browser-fixture.tsx";
writeFileSync(
  fixture,
  `import React from 'react';
import {createRoot} from 'react-dom/client';
import {BookingWizard} from './src/components/public/BookingWizard';
import {PublicHeader} from './src/components/public/PublicHeader';
import {PaymentReceiptActions} from './src/components/public/PaymentReceiptActions';
import {onAuthStateChanged} from 'firebase/auth';
import {auth} from './src/services/firebase';
onAuthStateChanged(auth,user=>document.documentElement.dataset.authReady=user?.uid || 'signed-out');
import {DEMO_SERVICES,DEMO_SETTINGS} from './src/services/demoData';
import './src/index.css';
const receiptId=new URLSearchParams(location.search).get('receiptId');
createRoot(document.getElementById('root')!).render(receiptId ? <PaymentReceiptActions bookingId={receiptId} /> : <div className="booking-shell"><PublicHeader settings={DEMO_SETTINGS} activeTab="booking" onNavigate={()=>{}} onOpenSignIn={()=>{}} reducedMotion /><BookingWizard services={DEMO_SERVICES} practitioners={[]} settings={DEMO_SETTINGS} onCancel={()=>{}} onBookingCompleted={()=>{}} reducedMotion /></div>);`,
);
const output = mkdtempSync("/tmp/booking-browser-build-");
const entry = ".booking-browser.html";
writeFileSync(
  entry,
  `<html><head><link rel="stylesheet" href="/fonts/public-fonts.css"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="background:white"><div id="root"></div><script type="module" src="/${fixture}"></script></body></html>`,
);
await build({
  configFile: false,
  plugins: [react(), tailwindcss()],
  define: {},
  build: { outDir: output, rollupOptions: { input: entry } },
});
const app = express();
if (useEmulators) app.use((await import("../src/server/app")).createApp());
app.get("/__receipt-test", (_req, res) =>
  res.type("html").send(
    paymentReceiptHtml({
      number: "PP-" + "A".repeat(64),
      bookingReference: "request-" + "B".repeat(64),
      transactionReference: "QA-TRANSACTION-ONLY",
      customer: "Fictional QA Client",
      service: "Astrology",
      practitioner: "Anurag Mishra",
      amount: 499,
      currency: "INR",
      method: "UPI - independently reconciled bank credit",
      paymentDate: "2026-11-01",
      verifiedAt: "2026-11-01T10:30:00.000Z",
      bookingStatus: "pending_verification",
      businessName: "Fictional QA Business - TEST ONLY",
      taxDetails: "QA only - not valid for tax purposes",
    }),
  ),
);
app.use(express.static(output, { dotfiles: "allow" }));
const server = app.listen(4197, "127.0.0.1");
let browser: any;
async function assertStageVisible(page:any) {
  await page.waitForFunction(()=> {
    const r=document.querySelector(".booking-stage-heading")?.getBoundingClientRect();
    return r && r.top >= 80 && r.top < innerHeight - 100;
  });
  assert.equal(await page.locator(".booking-stage-heading").evaluate((e:Element)=>e===document.activeElement),true);
}
const capture = async (page: any, options: any) => {
  const details = page.locator(".booking-summary details");
  const mobile = page.viewportSize().width < 1024;
  const wasOpen = (await details.count())
    ? await details.evaluate((element: HTMLDetailsElement) => element.open)
    : false;
  if (mobile && wasOpen)
    await details.evaluate((element: HTMLDetailsElement) => {
      element.open = false;
    });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot(options);
  if (mobile && wasOpen)
    await details.evaluate((element: HTMLDetailsElement) => {
      element.open = true;
    });
};
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  mkdirSync("/tmp/booking-wizard-browser", { recursive: true });
  const printPage = await browser.newPage();
  await printPage.goto("http://127.0.0.1:4197/__receipt-test");
  await printPage.emulateMedia({ media: "print" });
  assert.equal(await printPage.locator("button, nav, input").count(), 0);
  await printPage.getByText("QA-TRANSACTION-ONLY", { exact: true }).waitFor();
  await printPage.pdf({
    path: "/tmp/booking-wizard-browser/receipt-print.pdf",
    format: "A4",
    printBackground: true,
  });
  await printPage.screenshot({
    path: "/tmp/booking-wizard-browser/receipt-document.png",
    fullPage: true,
  });
  await printPage.close();
  console.log(
    "PASS isolated A4 print document: authentic fixture fields, no website controls",
  );
  for (const width of (process.argv.includes("--authenticated-only") ? [] : [320, 360, 375, 430, 768, 1024, 1440])) {
    const page = await browser.newPage({
      viewport: { width, height: 950 },
      reducedMotion: "reduce",
    });
    await page.route("**/*", (route: any) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    page.setDefaultTimeout(120000);
    await page.goto("http://127.0.0.1:4197/.booking-browser.html", {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("heading", { name: "Choose Your Consultation", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("navigation", { name: "Request progress" })
        .getByRole("button")
        .count(),
      6,
    );
    assert.equal(
      await page.getByRole("button", { name: /No preference/ }).count(),
      0,
    );
    assert.equal(await page.locator(".booking-progress").count(), 1);
    assert.equal(
      await page
        .getByRole("heading", { name: "Choose Your Consultation", exact: true })
        .count(),
      1,
    );
    assert.equal(await page.locator('.booking-service[aria-disabled="true"]').count(), 4);
    if (width === 1024) {
      const menu = page.getByRole("button",{name:"Toggle navigation menu",exact:true});
      assert.equal(await menu.isVisible(),true);
      await menu.click();
      await page.locator(".public-header-mobile-menu").waitFor();
      await menu.click();
      assert.equal(await page.locator(".public-header-nav").isVisible(),false);
    }
    if (width >= 1024) {
      const formBounds = await page.locator(".booking-stage").boundingBox();
      const summaryBounds = await page
        .locator(".booking-summary")
        .boundingBox();
      assert.equal(Math.abs(formBounds.y - summaryBounds.y) < 1, true);
      assert.equal(formBounds.width >= summaryBounds.width * 1.5, true);
    }
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({colorScheme});
      assert.equal(await page.locator(".booking-shell").evaluate((e:Element)=>getComputedStyle(e).backgroundColor),"rgb(255, 255, 255)");
      assert.equal(await page.locator(".booking-input").count(),0);
    }
    const summary = page.locator("aside");
    if (width < 1024) await summary.locator("summary").click();
    await summary
      .getByText("Select a service to begin building your consultation.")
      .waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}-service-empty.png`,
      fullPage: true,
    });
    if (width === 1440) {
      const style = await page.addStyleTag({content:execFileSync("git",["show","3f730ac:src/components/public/booking.css"],{encoding:"utf8"})});
      await page.screenshot({path:"/tmp/booking-wizard-browser/before-theme-replayed.png",fullPage:true});
      await style.evaluate((e:Element)=>e.remove());
    }
    const unavailableService = page.locator(".booking-service").filter({ hasText: /^Ayurveda/ });
    await unavailableService.click();
    await page.getByText("Coming Soon — Currently Unavailable").waitFor();
    await page.getByText(/new booking requests and payments are not open yet/i).waitFor();
    await page.getByRole("radio", { name: /In-person consultation/ }).check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("heading", { name: "Choose Your Consultation", exact: true }).waitFor();
    assert.equal(await page.getByText("Coming Soon — Currently Unavailable").count(), 1);
    await page
      .locator(".booking-service")
      .filter({ hasText: /^Cartomancy/ })
      .click();
    await page.getByRole("radio", { name: /In-person consultation/ }).check();
    await summary.getByText("Anurag Mishra", { exact: true }).waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}-service.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await assertStageVisible(page);
    const date = page.getByLabel("Preferred date (IST)");
    await date.evaluate((input: HTMLInputElement) => {
      input.showPicker = () => {
        input.dataset.pickerOpened = "true";
      };
    });
    await date.click({ position: { x: 30, y: 20 } });
    assert.equal(await date.getAttribute("data-picker-opened"), "true");
    await date.fill("2099-01-01");
    await page.getByRole("button", { name: "14:00", exact: true }).click();
    await summary
      .getByText("2099-01-01 · 14:00 IST", { exact: true })
      .waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}-date.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page
      .getByRole("heading", { name: "Create Your Account", exact: true })
      .waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}-register.png`,
      fullPage: true,
    });
    await page.getByLabel("Full Name", { exact: true }).fill("Browser Client");
    await page
      .getByLabel("Password", { exact: true })
      .fill("ExamplePassword1!");
    await page
      .getByLabel("Confirm Password", { exact: true })
      .fill("MismatchPassword1!");
    await page
      .getByRole("button", { name: "Create Account & Continue", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Passwords do not match." })
      .waitFor();
    assert.equal(await page.locator("input[type=email]").count(), 1);
    assert.equal(await page.locator("input[type=tel]").count(), 0);
    assert.equal(
      await page
        .getByRole("button", { name: "Continue with Apple", exact: true })
        .isDisabled(),
      true,
    );
    await page
      .getByRole("button", {
        name: "Already have an account? Sign in",
        exact: true,
      })
      .click();
    await page
      .getByRole("heading", { name: "Welcome Back", exact: true })
      .waitFor();
    assert.equal(await page.locator("input[type=password]").count(), 1);
    assert.equal(
      await page.getByLabel("Full Name", { exact: true }).count(),
      0,
    );
    await page
      .getByLabel("Registered Email Address", { exact: true })
      .fill("qa@example.test");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}-signin.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", {
        name: "New to PurvaPhalguni? Create an account.",
        exact: true,
      })
      .click();
    assert.equal(await page.locator("input[type=password]").count(), 2);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await assertStageVisible(page);
    assert.equal(await date.inputValue(), "2099-01-01");
    assert.equal(
      await page
        .getByRole("button", { name: "14:00", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "16:30", exact: true }).click();
    await summary
      .getByText("2099-01-01 · 16:30 IST", { exact: true })
      .waitFor();
    assert.equal(
      await summary
        .getByText("2099-01-01 · 14:00 IST", { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}.png`,
      fullPage: true,
    });
    await page.close();
    console.log(
      `PASS ${width}px: six stages, sole practitioner, picker activation, time summary, password confirmation, exclusive account modes, no duplicate contacts, back navigation, no horizontal overflow`,
    );
  }
  const captureResponsive = async (page: any, stage: string) => {
    for (const width of [320, 360, 375, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      for (const colorScheme of ["light","dark"] as const) {
        await page.emulateMedia({colorScheme});
        assert.equal(await page.locator(".booking-shell").evaluate((e:Element)=>getComputedStyle(e).backgroundColor),"rgb(255, 255, 255)");
      }
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        `${stage} overflow at ${width}`,
      );
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      await capture(page, {
        path: `/tmp/booking-wizard-browser/${width}-${stage}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 950 });
  };
  if (useEmulators && emulatorServices) {
    const page = await browser.newPage({
      userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36",
      viewport: { width: 1440, height: 950 },
      reducedMotion: "reduce",
    });
    await page.route("**/*", (route: any) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    page.on("pageerror", (error: any) => console.log("PAGEERROR", error.message));
    page.on("console", (message: any) => {
      if (message.type() === "error") console.log("CONSOLE", message.text());
    });
    page.on("requestfailed", (request: any) =>
      console.log("REQFAILED", request.url(), request.failure()?.errorText),
    );
    page.on("response", (response: any) => {
      if (response.status() >= 400) console.log("HTTP", response.status(), response.url());
    });
    await page.goto("http://127.0.0.1:4197/.booking-browser.html");
    await page
      .locator(".booking-service")
      .filter({ hasText: /^Cartomancy/ })
      .click();
    await page.getByRole("radio", { name: /In-person consultation/ }).check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Preferred date (IST)").fill("2099-01-01");
    await page.getByRole("button", { name: "14:00", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await assertStageVisible(page);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await assertStageVisible(page);
    await page
      .getByRole("button", { name: /^Astrology/ })
      .filter({ hasText: "Available for requests" })
      .click();
    await page.getByRole("radio", { name: /In-person consultation/ }).check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const email = `booking-browser-${Date.now()}@example.test`;
    const password = "EmulatorBrowserOnly2026!";
    await page
      .getByLabel("Full Name", { exact: true })
      .fill("Browser Emulator Client");
    await page.getByLabel("Email Address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm Password", { exact: true }).fill(password);
    await page
      .getByRole("checkbox", {
        name: /I accept the required privacy and account consent/,
      })
      .check();
    await page
      .getByRole("button", { name: "Create Account & Continue", exact: true })
      .click();
    const detailsReady = () =>
      page.waitForFunction(
        (email: string) =>
          document.querySelector<HTMLInputElement>("input[readonly][type=email]")
            ?.value === email,
        email,
        { timeout: 20000 },
      );
    try {
      await detailsReady();
    } catch {
      // The auth emulator occasionally refuses the first connection. One retry
      // keeps the run deterministic without masking an application failure.
      await page
        .getByRole("button", { name: "Create Account & Continue", exact: true })
        .click();
      await detailsReady();
    }
    assert.equal(await page.locator("input[type=password]").count(), 0);
    // The form stays disabled until the server draft is registered; wait for it.
    await page.waitForFunction(()=>!document.querySelector(".booking-stage fieldset[disabled]"),null,{timeout:60000});
    await captureResponsive(page, "contact");
    await page
      .getByLabel("Phone (optional; include + and country code)")
      .fill("+91abc9876");
    assert.equal(
      await page
        .getByLabel("Phone (optional; include + and country code)")
        .inputValue(),
      "+91abc9876",
    );
    await page
      .getByLabel("Phone (optional; include + and country code)")
      .fill("+9198765432109876");
    assert.equal(
      await page
        .getByLabel("Phone (optional; include + and country code)")
        .inputValue(),
      "+9198765432109876",
    );
    await page.getByRole("button", {name:"Continue",exact:true}).click();
    await page.locator("#booking-phone-error").waitFor();
    assert.equal(await page.locator("#booking-phone").inputValue(), "+9198765432109876");
    assert.equal(await page.locator("#booking-phone").evaluate((e:Element)=>e===document.activeElement), true);
    await page
      .getByLabel("Phone (optional; include + and country code)")
      .fill("+919876543210");
    const account = await emulatorServices.auth.getUserByEmail(email);
    assert.equal(account.emailVerified, false);
    const credentials = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      },
    );
    const token = (await credentials.json()).idToken;
    const rejected = await fetch("http://127.0.0.1:4197/api/bookings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ workflow: "unpaid_request" }),
    });
    assert.equal(rejected.status, 403);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await assertStageVisible(page);
    assert.equal(await page.locator("input[name=birthGender]").count(),0);
    await page.getByLabel("Date of birth", { exact: true }).fill("2000-01-01");
    await page
      .getByRole("button", { name: "Select birth time", exact: true })
      .click();
    const modal = page.getByRole("dialog",{name:"Select birth time",exact:true});
    for (const viewport of [...[320,360,375,430,768,1024,1440].map(width=>({width,height:950})),{width:768,height:360}]) {
      await page.setViewportSize(viewport);
      await page.waitForFunction(({width,height}:any)=> {
        const r=document.querySelector(".birth-clock-modal")?.getBoundingClientRect();
        return innerWidth===width && innerHeight===height && r && r.x>=0 && r.y>=0 && r.right<=width && r.bottom<=height;
      }, viewport);
      const rect = await modal.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= viewport.width && rect.y + rect.height <= viewport.height);
      for (const name of ["Cancel","Set time"]) {
        const action = await modal.getByRole("button",{name,exact:true}).boundingBox();
        assert.ok(action.y>=0 && action.y+action.height<=viewport.height, `${name} must fit the viewport`);
      }
      assert.equal(await page.evaluate(()=>document.body.style.position),"fixed");
      await modal.getByRole("button",{name:"Set time",exact:true}).focus();
      await page.keyboard.press("Tab");
      assert.equal(await modal.evaluate((e:Element)=>e.contains(document.activeElement)),true);
      await page.keyboard.press("Shift+Tab");
      assert.equal(await modal.getByRole("button",{name:"Set time",exact:true}).evaluate((e:Element)=>e===document.activeElement),true);
      const before = await page.evaluate(()=>document.body.style.top);
      const backgroundY = (await page.locator("#birthDate").boundingBox()).y;
      await page.mouse.move(2,2); await page.mouse.wheel(0,800);
      assert.equal(await page.evaluate(()=>document.body.style.top),before);
      assert.ok(Math.abs((await page.locator("#birthDate").boundingBox()).y-backgroundY)<1, "background must remain stationary");
      await page.screenshot({path:`/tmp/booking-wizard-browser/${viewport.width}x${viewport.height}-clock.png`});
    }
    await page.setViewportSize({width:1440,height:950});
    await page.emulateMedia({reducedMotion:"no-preference"});
    const hours = modal.getByRole("group",{name:"Hours",exact:true});
    const wheelBox = await hours.boundingBox();
    await page.mouse.move(wheelBox.x+wheelBox.width/2,wheelBox.y+wheelBox.height/2);
    await page.mouse.wheel(0,500);
    await page.getByRole("button",{name:"Edit hours: 01",exact:true}).waitFor();
    assert.equal(await hours.evaluate((e:Element)=>e.firstElementChild!.getAnimations().length>0),true);
    await page.waitForTimeout(180);
    await page.getByRole("button",{name:"Edit hours: 01",exact:true}).focus();
    await page.keyboard.press("ArrowUp");
    await page.getByRole("button",{name:"Edit hours: 12",exact:true}).waitFor();
    assert.equal(await modal.evaluate((e:Element)=>e.contains(document.activeElement)),true);
    const cdp = await page.context().newCDPSession(page);
    const touchBox = await hours.boundingBox();
    const tx=touchBox.x+touchBox.width/2, ty=touchBox.y+touchBox.height/2;
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:tx,y:ty}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:tx,y:ty-60}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await page.getByRole("button",{name:"Edit hours: 01",exact:true}).waitFor();
    await cdp.detach();
    await page.keyboard.press("Escape");
    await modal.waitFor({state:"hidden"});
    assert.equal(await page.evaluate(()=>document.body.style.position),"");
    assert.equal(await page.locator("#birthTime").evaluate((e:Element)=>e===document.activeElement),true);
    assert.equal(await page.locator("#birthTime").textContent(),"Select birth time");
    await page.locator("#birthTime").click();
    await page.emulateMedia({reducedMotion:"reduce"});
    console.log("PASS modal visibility across 7 widths + landscape, focus containment/restoration, background wheel isolation, directional animation, bounded wheel and keyboard, Escape/cancel");
    await page
      .getByRole("button", { name: "Edit minutes: 00", exact: true })
      .click();
    await page.getByLabel("Enter minutes", { exact: true }).fill("99");
    await page.getByRole("alert").filter({hasText:"Enter 0–59."}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Set time",exact:true}).isDisabled(),true);
    assert.equal(await page.getByLabel("Enter minutes",{exact:true}).inputValue(),"99");
    await page.getByLabel("Enter minutes", { exact: true }).fill("30");
    await page.getByRole("button", { name: "PM", exact: true }).click();
    await page.getByRole("button", { name: "Set time", exact: true }).click();
    const savedBirthTime = await page.locator("#birthTime").textContent();
    assert.equal(savedBirthTime,"12:30 PM");
    await page.locator("#birthTime").click();
    await page.getByRole("button",{name:"Select minutes 31",exact:true}).click();
    assert.equal(await modal.getByRole("group",{name:"Minutes",exact:true}).evaluate((e:Element)=>e.firstElementChild!.getAnimations().length),0);
    await page.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.equal(await page.locator("#birthTime").textContent(),savedBirthTime);
    await page
      .getByRole("combobox", { name: "Birth Location", exact: true })
      .fill("Pune");
    await page.getByRole("option").first().click();
    await page
      .getByLabel("Question or intention (optional)")
      .fill("Private browser QA intention. " + "A".repeat(180));
    const intention = page.getByLabel("Question or intention (optional)");
    await intention.focus();
    const editingScroll = await page.evaluate(()=>window.scrollY);
    await intention.press("End"); await intention.press("Space");
    assert.ok(Math.abs(await page.evaluate(()=>window.scrollY) - editingScroll) < 2, "ordinary editing must not reset the stage scroll");
    await captureResponsive(page, "details");
    await captureResponsive(page, "review");
    const submit = page.getByRole("button", {
      name: "Save Booking & Continue to Payment",
      exact: true,
    });
    assert.equal(await submit.isDisabled(), true);
    await page
      .getByRole("checkbox", { name: /I understand this reading/ })
      .check();
    await page
      .getByRole("checkbox", { name: /I consent to storing and using/ })
      .check();
    assert.equal(await submit.isDisabled(), true);
    await page
      .getByRole("button", { name: "Send verification email", exact: true })
      .click();
    await page
      .getByText("Verification email sent. Check your inbox.", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: /Resend in/ }).isDisabled(),
      true,
    );
    await emulatorServices.auth.updateUser(account.uid, {
      emailVerified: true,
    });
    await page
      .getByRole("button", { name: "I've verified my email", exact: true })
      .click();
    await page.getByText(`Email verified: ${email}`, { exact: true }).waitFor();
    for (const [value,message] of [["","Enter your date of birth."],["2099-11-19","Date of birth cannot be in the future."]]) {
      await page.locator("#birthDate").fill(value);
      await submit.click();
      await page.locator("#birthDate-error").getByText(message,{exact:true}).waitFor();
      assert.equal(await page.locator("#birthDate").evaluate((e:Element)=>e===document.activeElement),true);
      assert.equal(await page.locator("#birthDate").getAttribute("aria-invalid"),"true");
      if (value) await page.screenshot({path:"/tmp/booking-wizard-browser/future-birth-date-error.png"});
    }
    await page.locator("#birthDate").fill("2000-01-01");
    assert.equal(await page.getByRole("alert").count(),0);
    const location = page.getByRole("combobox", {name:"Birth Location",exact:true});
    await location.fill("Jaunapur");
    await page.getByText("No matching Indian location found.",{exact:true}).waitFor();
    assert.equal(await page.getByRole("option").count(),0,"the low-confidence Jaunapur postal row must never be offered");
    await location.press("Escape");
    await submit.click();
    await page.locator("#birthCity-error").waitFor();
    assert.equal(await location.evaluate((e:Element)=>e===document.activeElement),true);
    await location.fill("Delhi");
    await page.getByRole("option").filter({hasText:"Delhi Sadar Bazar"}).first().click();
    await page.getByText(/Approximate postal coordinates recorded/).waitFor();
    await captureResponsive(page,"details-valid");
    console.log("PASS precise birth errors/focus, withheld low-confidence location, explicit Delhi selection with recorded coordinates");
    await page.waitForFunction(()=>!document.body.textContent?.includes("Saving latest changes") && document.body.textContent?.includes("Expires:"));
    const savedDraft=await emulatorServices.db.doc("bookingDrafts/"+account.uid).get();
    assert.equal(savedDraft.get("fields.birthDate"),"2000-01-01");
    const draftReference=savedDraft.get("publicReference");
    page.once("dialog",(dialog:any)=>dialog.accept());
    const restoredResponse=page.waitForResponse((r:any)=>new URL(r.url()).pathname==="/api/bookings/draft" && r.request().method()==="GET");
    await page.reload();
    const restoredDraft=(await (await restoredResponse).json()).draft;
    assert.equal(restoredDraft.fields.birthDate,"2000-01-01","server recovery must return the newest committed draft");
    await page.getByRole("heading",{name:"Consultation Details & Consent",exact:true}).waitFor();
    await page.waitForFunction(()=>!document.querySelector(".booking-stage fieldset:disabled") && document.querySelector<HTMLInputElement>("#birthDate")?.value==="2000-01-01");
    assert.equal(await page.locator("#birthDate").inputValue(),"2000-01-01");
    assert.equal((await emulatorServices.db.doc("bookingDrafts/"+account.uid).get()).get("publicReference"),draftReference);
    console.log("PASS authenticated draft refresh: reference, birth details, consent and step restored");
    const draftTab = await browser.newPage({storageState:await page.context().storageState({indexedDB:true}), viewport:{width:1024,height:720},reducedMotion:"reduce"});
    await draftTab.route("**/*", (route:any)=>new URL(route.request().url()).hostname==="127.0.0.1"?route.continue():route.abort());
    await draftTab.goto("http://127.0.0.1:4197/.booking-browser.html");
    await draftTab.getByText("All changes saved.", {exact:true}).waitFor();
    await draftTab.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:undefined}));
    await draftTab.getByRole("button",{name:"Copy draft reference",exact:true}).click();
    await draftTab.getByText("Could not copy. Select and copy the draft reference above.",{exact:true}).waitFor();
    await draftTab.route("**/api/bookings/draft", (route:any)=>route.request().method()==="PUT"?route.abort():route.continue());
    await draftTab.getByLabel("Question or intention (optional)").fill("Unsaved network interruption test");
    await draftTab.getByRole("alert").filter({hasText:"Save warning:"}).waitFor();
    assert.equal(await draftTab.getByRole("button",{name:"Save Booking & Continue to Payment",exact:true}).isDisabled(),true);
    assert.equal((await emulatorServices.db.doc("bookingDrafts/"+account.uid).get()).get("fields.intention"),savedDraft.get("fields.intention"));
    await draftTab.unroute("**/api/bookings/draft");
    await draftTab.route("**/api/bookings/draft", async(route:any)=>{
      if(route.request().method()!=="GET") return route.continue();
      const response=await route.fetch(), data=await response.json();
      await route.fulfill({response,json:{draft:{...data.draft,expiresAt:new Date(Date.now()+1500).toISOString()}}});
    });
    draftTab.once("dialog",(dialog:any)=>dialog.accept());
    await draftTab.reload();
    await draftTab.getByRole("alert").filter({hasText:"This draft has expired."}).waitFor();
    assert.equal(await draftTab.getByRole("button",{name:"Save Booking & Continue to Payment",exact:true}).isDisabled(),true);
    await draftTab.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    await draftTab.screenshot({path:"/tmp/booking-wizard-browser/draft-expired.png",fullPage:true});
    await draftTab.close();
    console.log("PASS draft clipboard fallback, failed-save conversion block, unchanged persisted fields and live expiry state");
    const paymentFailure="**/api/bookings/*/payment";
    await page.route(paymentFailure,(route:any)=>route.abort());
    let recordedIntake:any;
    await page.route("**/api/bookings",async(route:any)=>{
      if (!recordedIntake && route.request().method()==="POST") {
        const response=await route.fetch();
        assert.equal(response.status(),201, await response.text());
        recordedIntake=await response.json();
        await route.abort();
      } else await route.continue();
    });
    const response = page.waitForResponse(
      (r: any) =>
        new URL(r.url()).pathname === "/api/bookings" &&
        r.request().method() === "POST",
    );
    await submit.click();
    await page.getByRole("button",{name:"Retry original request",exact:true}).click();
    const result = await (await response).json();
    assert.equal(result.id,recordedIntake.id);
    console.log("PASS lost intake response retries the original registered booking without autosave resurrection");
    await page.getByRole("heading", { name: "Payment", exact: true }).waitFor();
    assert.equal(result.publicReference,draftReference);
    await page.locator(".payment-reference strong").filter({hasText:draftReference}).waitFor();
    assert.equal(await page.getByText("Temporarily unavailable",{exact:true}).count(),0);
    await page.unroute(paymentFailure);
    await page.getByRole("button",{name:"Refresh payment status",exact:true}).click();
    console.log("PASS public reference remains visible when payment status API fails");
    assert.equal(result.status, "pending_verification");
    assert.equal(result.paymentStatus, "pending");
    const booking = await emulatorServices.db
      .doc("bookings/" + result.id)
      .get();
    assert.equal(booking.get("requestedStartAt"), "2099-01-01T08:30:00.000Z");
    assert.equal(booking.get("birthDetailsSnapshot.time"),"12:30");
    assert.equal(booking.get("clientId"), account.uid);
    assert.equal(
      await page
        .getByRole("button", { name: "Download verified payment receipt PDF" })
        .count(),
      0,
    );
    assert.equal(
      await page.evaluate(() =>
        JSON.stringify(localStorage).includes("Private browser QA intention"),
      ),
      false,
    );
    await page.getByRole("heading", { name: "Payment pending", exact: true }).waitFor();
    // Payment is confirmed only by the provider's trusted server-side
    // verification: the browser has no field, link or code to submit one.
    assert.equal(await page.getByLabel(/Payment reference|UTR/i).count(), 0);
    assert.equal(await page.getByRole("link", { name: /UPI/i }).count(), 0);
    assert.equal(await page.locator('img[alt*="QR"]').count(), 0);
    assert.equal(
      await page.getByText(/No payment reference or screenshot is needed/).count(),
      1,
    );
    assert.equal(
      await page.getByText(/Online checkout is not switched on in this environment yet/).count(),
      1,
    );
    const desktop=await browser.newPage({storageState:await page.context().storageState({indexedDB:true}),viewport:{width:1440,height:950},reducedMotion:"reduce"});
    await desktop.route("**/*",(route:any)=>new URL(route.request().url()).hostname==="127.0.0.1"?route.continue():route.abort());
    await desktop.goto("http://127.0.0.1:4197/.booking-browser.html?booking="+result.id);
    await desktop.getByRole("heading",{name:"Payment pending",exact:true}).waitFor();
    assert.equal(await desktop.getByLabel(/Payment reference|UTR/i).count(),0);
    assert.equal(await desktop.getByRole("link",{name:/UPI/i}).count(),0);
    const pendingDocuments = desktop.getByRole("group",{name:"Booking document actions",exact:true});
    assert.equal(await pendingDocuments.getByRole("button",{name:"Download booking acknowledgement",exact:true}).count(),1);
    assert.equal(await pendingDocuments.getByRole("button",{name:/receipt/i}).count(),0);
    await desktop.getByText("Payment is not confirmed. This acknowledgement is not a payment receipt.",{exact:true}).waitFor();
    await desktop.route("**/api/bookings/*/payment",async(route:any)=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),expiresAt:new Date(Date.now()-60000).toISOString()}});
    });
    await desktop.getByRole("button",{name:"Refresh payment status",exact:true}).click();
    await desktop.getByRole("heading",{name:"Payment requires attention",exact:true}).waitFor();
    await desktop.getByText(/The payment window for this booking has closed/).waitFor();
    assert.equal(await desktop.getByLabel(/Payment reference|UTR/i).count(),0);
    assert.equal(await desktop.getByRole("link",{name:/UPI/i}).count(),0);
    await desktop.unroute("**/api/bookings/*/payment");
    await desktop.route("**/api/bookings/*/payment",(route:any)=>route.abort());
    await desktop.getByRole("button",{name:"Refresh payment status",exact:true}).click();
    await desktop.getByRole("alert").waitFor();
    assert.equal(await desktop.getByLabel(/Payment reference|UTR/i).count(),0);
    await desktop.locator(".payment-reference strong").filter({hasText:result.publicReference}).waitFor();
    await desktop.close();
    console.log("PASS payment deadline and failed refresh never expose a way to submit a payment reference");
    console.log("PASS payment stage offers no UPI link, QR code or reference field at mobile or desktop width");
    await captureResponsive(page, "payment");
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage))
        if (key.startsWith("purva-booking-reference:"))
          localStorage.removeItem(key);
    });
    await page.goto(
      "http://127.0.0.1:4197/.booking-browser.html?booking=" +
        encodeURIComponent(result.id),
    );
    await page.getByRole("heading", { name: "Payment pending", exact: true }).waitFor();
    assert.equal(
      (
        await emulatorServices.db
          .collection("bookings")
          .where("clientId", "==", account.uid)
          .get()
      ).size,
      1,
    );
    assert.equal(await page.getByLabel(/Payment reference|UTR/i).count(), 0);
    assert.equal(await page.getByText(/If no UPI app opens/).count(), 0);
    assert.equal(
      await page
        .getByRole("button", {
          name: "Download verified payment receipt PDF",
          exact: true,
        })
        .count(),
      0,
    );
    await page.reload();
    await page.getByRole("heading", { name: "Payment pending", exact: true }).waitFor();
    assert.equal(await page.getByLabel(/Payment reference|UTR/i).count(), 0);
    assert.equal(
      await page
        .getByRole("button", {
          name: "Download verified payment receipt PDF",
          exact: true,
        })
        .count(),
      0,
    );
    await captureResponsive(page, "payment-pending");
    await page
      .getByRole("button", { name: "View booking acknowledgement", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Receipt / Confirmation", exact: true })
      .waitFor();
    assert.equal(await page.locator("form,input,textarea").count(), 0);
    await captureResponsive(page, "request-received");
    // Only the payment Worker writes these records. The harness seeds exactly
    // what a verified provider payment produces; the Worker's own settlement
    // path is covered by the dedicated gateway suite.
    const gatewayOrderId = "pg_" + crypto.randomUUID().replace(/-/g, "");
    const reference = "GATEWAY-VERIFIED-" + Date.now();
    const verifiedAt = new Date().toISOString();
    const seededBooking = await emulatorServices.db
      .doc("bookings/" + result.id)
      .get();
    await emulatorServices.db.doc("paymentGatewayOrders/" + gatewayOrderId).set({
      id: gatewayOrderId,
      bookingId: result.id,
      status: "paid",
      amountPaise: Math.round(Number(seededBooking.get("amount")) * 100),
      currency: "INR",
      paymentReference: reference,
      verifiedAt,
      updatedAt: verifiedAt,
    });
    await emulatorServices.db
      .doc("paymentGatewayBookingReservations/" + result.id)
      .set({ orderId: gatewayOrderId, bookingId: result.id });
    await emulatorServices.db.doc("bookings/" + result.id).update({
      paymentStatus: "paid",
      paymentVerification: {
        method: "payment_gateway_verified",
        gatewayOrderId,
        paymentReference: reference,
        verifiedAt,
      },
    });
    process.env.RECEIPT_BUSINESS_NAME =
      "Fictional Emulator Business - TEST ONLY";
    process.env.RECEIPT_BUSINESS_ADDRESS = "Fictional emulator address";
    process.env.RECEIPT_TAX_DETAILS =
      "QA only - no real financial or tax validity";
    await page.reload();
    await page
      .getByRole("heading", { name: "Payment verified", exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Submit reference for verification", exact: true }).count(),
      0,
    );
    assert.equal(await page.getByLabel(/Payment reference|UTR/i).count(), 0);
    await captureResponsive(page, "receipt-verified");
    await page.reload();
    await page
      .getByRole("heading", { name: "Payment verified", exact: true })
      .waitFor();
    assert.equal(
      (
        await emulatorServices.db
          .collection("bookings")
          .where("clientId", "==", account.uid)
          .get()
      ).size,
      1,
    );

    await page.waitForFunction(
      () =>
        document.documentElement.dataset.authReady &&
        document.documentElement.dataset.authReady !== "signed-out",
    );
    await page.screenshot({
      path: "/tmp/booking-wizard-browser/verified-receipt-actions.png",
      fullPage: true,
    });
    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", {
        name: "Download acknowledgement & receipt",
        exact: true,
      })
      .click();
    const savedPdf = "/tmp/booking-wizard-browser/verified-emulator-receipt.pdf";
    await (await downloadPromise).saveAs(savedPdf);
    const savedBytes = readFileSync(savedPdf);
    assert.equal(savedBytes.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.ok(
      savedBytes.byteLength > 4000,
      "the downloaded file should be a rendered A4 document",
    );
    const printPopup = page.waitForEvent("popup");
    const printResponse = page.waitForResponse(
      (response: any) =>
        response.url().includes("/booking-document") &&
        response.request().headers().authorization !== undefined,
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Print receipt", exact: true }).click();
    const printWindow = await printPopup;
    const printed = await printResponse;
    assert.equal(printed.status(), 200);
    assert.equal(
      printed.headers()["x-purva-document"],
      "paid-v1",
      "the printed document must be the paid acknowledgement and receipt",
    );
    await printWindow.close();
    assert.equal(
      (await emulatorServices.db.doc("bookings/" + result.id).get()).get(
        "status",
      ),
      "pending_verification",
    );
    console.log(
      "PASS backend-reconciled emulator receipt download and print actions, with appointment still pending",
    );
    await page.close();
    const login = await browser.newPage({
      viewport: { width: 375, height: 950 },
      reducedMotion: "reduce",
    });
    await login.route("**/*", (route: any) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    await login.goto("http://127.0.0.1:4197/.booking-browser.html");
    await login
      .locator(".booking-service")
      .filter({ hasText: /^Cartomancy/ })
      .click();
    await login.getByRole("radio", { name: /In-person consultation/ }).check();
    await login.getByRole("button", { name: "Continue", exact: true }).click();
    await login.getByLabel("Preferred date (IST)").fill("2099-01-01");
    await login.getByRole("button", { name: "14:00", exact: true }).click();
    await login.getByRole("button", { name: "Continue", exact: true }).click();
    await login
      .getByRole("button", {
        name: "Already have an account? Sign in",
        exact: true,
      })
      .click();
    await login
      .getByLabel("Registered Email Address", { exact: true })
      .fill(email);
    await login.getByLabel("Password", { exact: true }).fill(password);
    await login
      .getByRole("button", { name: "Sign In & Continue", exact: true })
      .click();
    await login.waitForFunction(
      (email: string) =>
        document.querySelector<HTMLInputElement>("input[readonly][type=email]")
          ?.value === email,
      email,
    );
    await login.getByRole("button", { name: "Continue", exact: true }).click();
    await login
      .getByRole("heading", {
        name: "Consultation Details & Consent",
        exact: true,
      })
      .waitFor();
    await assertStageVisible(login);
    await login.locator("#birthDate").fill("2000-01-01");
    await login.locator("#birthTime").click();
    await login.getByRole("button",{name:"Set time",exact:true}).click();
    await login.getByRole("combobox",{name:"Birth Location",exact:true}).fill("Delhi");
    await login.getByRole("option").filter({hasText:"Delhi Sadar Bazar"}).first().click();
    await login.getByRole("checkbox",{name:/I understand this reading/}).check();
    await login.getByRole("checkbox",{name:/I consent to storing and using/}).check();
    await login.getByRole("button",{name:"Save Free Booking",exact:true}).click();
    await login.getByRole("heading",{name:"Receipt / Confirmation",exact:true}).waitFor();
    await assertStageVisible(login);
    await captureResponsive(login,"free-payment");
    assert.equal(await login.getByRole("link",{name:"Continue with UPI App"}).count(),0);
    const freeDocuments = login.getByRole("group",{name:"Booking document actions",exact:true});
    assert.equal(await freeDocuments.getByRole("button",{name:"Download booking acknowledgement",exact:true}).count(),1);
    assert.equal(await freeDocuments.getByRole("button",{name:/receipt/i}).count(),0);
    await login.getByRole("heading",{name:"Free booking saved",exact:true}).waitFor();
    await captureResponsive(login,"free-confirmation");
    assert.equal(await login.locator("form,input,textarea").count(),0);
    console.log("PASS free service end-to-end: no UPI checkout, no paid receipt, read-only zero-value acknowledgement");
    await login.close();
    console.log("PASS existing verified account login on mobile viewport");
    console.log(
      "PASS emulator registration, client provisioning, unverified backend rejection, consultation details, consent, verification send/cooldown/refresh, final unpaid request, IST storage and locked receipt",
    );
  }
} catch (error) {
  for (const context of browser?.contexts() || [])
    for (const page of context.pages()) {
      console.error(
        "Browser alert:",
        await page.getByRole("alert").allTextContents().catch(()=>[]),
      );
      await page
        .screenshot({
          path: "/tmp/booking-wizard-browser/failure.png",
          fullPage: true,
        })
        .catch(() => {});
    }
  throw error;
} finally {
  await browser?.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  unlinkSync(fixture);
  unlinkSync(entry);
}
