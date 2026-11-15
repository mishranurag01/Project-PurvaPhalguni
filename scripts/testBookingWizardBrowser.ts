import { paymentReceiptHtml } from "../src/server/paymentReceipt";
/** Isolated visual/input regression. External authentication is deliberately unavailable. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync, unlinkSync, mkdirSync, mkdtempSync } from "node:fs";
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
  await emulatorServices.db.doc("publicCatalog/vision").set({
    services: DEMO_SERVICES.map((service) =>
      service.id === "service-a"
        ? {
            ...service,
            price: 9,
            visionPricing: {
              ...service.visionPricing,
              festive: 9,
              activeTier: "festive",
            },
          }
        : service,
    ),
  });
  process.env.BOOKING_UPI_ID = "mishranurag01@okicici";
  process.env.BOOKING_UPI_MERCHANT_NAME = "Anurag Mishra";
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
  define: useEmulators
    ? {
        "import.meta.env.VITE_STUDIO_LOCAL_EMULATORS": JSON.stringify("true"),
        "import.meta.env.VITE_STUDIO_AUTH_EMULATOR_HOST": JSON.stringify(
          process.env.FIREBASE_AUTH_EMULATOR_HOST,
        ),
        "import.meta.env.VITE_STUDIO_FIRESTORE_EMULATOR_HOST": JSON.stringify(
          process.env.FIRESTORE_EMULATOR_HOST,
        ),
        "import.meta.env.VITE_STUDIO_FIREBASE_CONFIG": JSON.stringify(
          JSON.stringify({
            apiKey: "demo-key",
            authDomain: "localhost",
            projectId: "demo-purvaphalguni",
            appId: "demo-booking-browser",
          }),
        ),
      }
    : {},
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
      businessAddress: "Fictional QA address",
      taxDetails: "QA only - not valid for tax purposes",
    }),
  ),
);
app.use(express.static(output, { dotfiles: "allow" }));
const server = app.listen(4197, "127.0.0.1");
let browser: any;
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
  for (const width of [375, 768, 1024, 1440, 1920]) {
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
    assert.equal(await page.locator(".booking-service:disabled").count(), 4);
    if (width >= 1024) {
      const formBounds = await page.locator(".booking-stage").boundingBox();
      const summaryBounds = await page
        .locator(".booking-summary")
        .boundingBox();
      assert.equal(Math.abs(formBounds.y - summaryBounds.y) < 1, true);
      assert.equal(formBounds.width >= summaryBounds.width * 1.5, true);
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
    await page
      .locator(".booking-service")
      .filter({ hasText: /^Cartomancy/ })
      .click();
    await summary.getByText("Anurag Mishra", { exact: true }).waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await capture(page, {
      path: `/tmp/booking-wizard-browser/${width}-service.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Continue", exact: true }).click();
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
    for (const width of [375, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 950 });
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
      viewport: { width: 1440, height: 950 },
      reducedMotion: "reduce",
    });
    await page.route("**/*", (route: any) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    await page.goto("http://127.0.0.1:4197/.booking-browser.html");
    await page
      .locator(".booking-service")
      .filter({ hasText: /^Cartomancy/ })
      .click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Preferred date (IST)").fill("2099-01-01");
    await page.getByRole("button", { name: "14:00", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page
      .getByRole("button", { name: /^Astrology/ })
      .filter({ hasText: "Available for requests" })
      .click();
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
    await page.waitForFunction(
      (email: string) =>
        document.querySelector<HTMLInputElement>("input[readonly][type=email]")
          ?.value === email,
      email,
    );
    assert.equal(await page.locator("input[type=password]").count(), 0);
    await captureResponsive(page, "contact");
    await page
      .getByLabel("Phone (optional; include + and country code)")
      .fill("+91abc9876");
    assert.equal(
      await page
        .getByLabel("Phone (optional; include + and country code)")
        .inputValue(),
      "+919876",
    );
    await page
      .getByLabel("Phone (optional; include + and country code)")
      .fill("+9198765432109876");
    assert.equal(
      await page
        .getByLabel("Phone (optional; include + and country code)")
        .inputValue(),
      "+9198765432109",
    );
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
    await page.getByLabel("Date of birth", { exact: true }).fill("2000-01-01");
    await page
      .getByRole("button", { name: "Select birth time", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Edit minutes: 00", exact: true })
      .click();
    await page.getByLabel("Enter minutes", { exact: true }).fill("30");
    await page.getByRole("button", { name: "PM", exact: true }).click();
    await page.getByRole("button", { name: "Set time", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Birth Location", exact: true })
      .fill("Pune");
    await page.getByRole("option").first().click();
    await page
      .getByLabel("Question or intention (optional)")
      .fill("Private browser QA intention. " + "A".repeat(180));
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
    const response = page.waitForResponse(
      (r: any) =>
        new URL(r.url()).pathname === "/api/bookings" &&
        r.request().method() === "POST",
    );
    await submit.click();
    const result = await (await response).json();
    await page.getByRole("heading", { name: "Payment", exact: true }).waitFor();
    assert.equal(result.status, "pending_verification");
    assert.equal(result.paymentStatus, "pending");
    const booking = await emulatorServices.db
      .doc("bookings/" + result.id)
      .get();
    assert.equal(booking.get("requestedStartAt"), "2099-01-01T08:30:00.000Z");
    assert.equal(booking.get("clientId"), account.uid);
    assert.equal(
      await page
        .getByRole("button", { name: "Download payment receipt PDF" })
        .count(),
      0,
    );
    assert.equal(
      await page.evaluate(() =>
        JSON.stringify(localStorage).includes("Private browser QA intention"),
      ),
      false,
    );
    await page
      .getByRole("button", {
        name: "Get secure UPI payment instructions",
        exact: true,
      })
      .click();
    const upiLink = page.getByRole("link", {
      name: "Pay with UPI App",
      exact: true,
    });
    await upiLink.waitFor();
    assert.equal(
      new URL(await upiLink.getAttribute("href")).searchParams.get("am"),
      "9.00",
    );
    assert.equal(
      await page.locator('img[alt*="Google Pay UPI QR"]').count(),
      1,
    );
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
    await page
      .getByRole("link", { name: "Pay with UPI App", exact: true })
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
    await page
      .getByRole("link", { name: "Pay with UPI App", exact: true })
      .evaluate((element: HTMLAnchorElement) =>
        element.addEventListener("click", (event) => event.preventDefault()),
      );
    await page
      .getByRole("link", { name: "Pay with UPI App", exact: true })
      .click();
    await page.getByText(/If no UPI app opens, copy the UPI ID/).waitFor();
    const reference = "EMULATOR-ONLY-" + Date.now();
    const paymentDate = new Date().toISOString().slice(0, 10);
    await page
      .getByLabel("Payment reference / UTR", { exact: true })
      .fill(reference);
    await page
      .getByLabel("Payment date shown by your bank", { exact: true })
      .fill(paymentDate);
    await page
      .getByRole("button", {
        name: "Submit reference for verification",
        exact: true,
      })
      .click();
    await page.getByText("PENDING", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", {
          name: "Download payment receipt PDF",
          exact: true,
        })
        .count(),
      0,
    );
    await page.reload();
    await page.getByText("PENDING", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("link", { name: "Pay with UPI App", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", {
          name: "Download payment receipt PDF",
          exact: true,
        })
        .count(),
      0,
    );
    await captureResponsive(page, "payment-pending");
    await page
      .getByRole("button", { name: "View acknowledgement", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Receipt / Confirmation", exact: true })
      .waitFor();
    assert.equal(await page.locator("form,input,textarea").count(), 0);
    await captureResponsive(page, "request-received");
    // Synthetic ledger provenance is created only in the guarded disposable emulators.
    const adminUid = "booking-browser-admin";
    await emulatorServices.db.doc("admins/" + adminUid).set({ enabled: true });
    await emulatorServices.db
      .doc("users/" + adminUid)
      .set({ id: adminUid, role: "admin", activeStatus: "active" });

    const { manualPaymentAction } = await import(
      "../src/server/manualReconciliation"
    );
    const { importBankStatement } = await import(
      "../src/server/bankStatementImport"
    );
    await importBankStatement(
      emulatorServices.db,
      adminUid,
      "studio-demo-receiving",
      "a".repeat(64),
      [
        {
          reference,
          amount: "9.00",
          paymentDate,
          sourceRecordId: reference,
          direction: "credit",
          status: "settled",
        },
      ],
    );
    const pending = await emulatorServices.db
      .doc("bookings/" + result.id)
      .get();
    await manualPaymentAction(emulatorServices.db, adminUid, result.id, {
      action: "reconcile",
      version: pending.get("version"),
      operationId: crypto.randomUUID(),
      notes: "Synthetic emulator bank reconciliation only",
    });
    process.env.RECEIPT_BUSINESS_NAME =
      "Fictional Emulator Business - TEST ONLY";
    process.env.RECEIPT_BUSINESS_ADDRESS = "Fictional emulator address";
    process.env.RECEIPT_TAX_DETAILS =
      "QA only - no real financial or tax validity";
    await page
      .getByRole("button", { name: "Refresh payment status", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Payment verified", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByText(
          "Reference submitted for independent bank verification. This is not a paid receipt.",
          { exact: true },
        )
        .count(),
      0,
    );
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
        name: "Download payment receipt PDF",
        exact: true,
      })
      .click();
    await (
      await downloadPromise
    ).saveAs("/tmp/booking-wizard-browser/verified-emulator-receipt.pdf");
    await page.context().addInitScript(() => {
      window.print = () => {
        document.documentElement.dataset.printInvoked = "true";
      };
    });
    const printPopup = page.waitForEvent("popup");
    await page
      .getByRole("button", { name: "Print payment receipt", exact: true })
      .click();
    const printWindow = await printPopup;
    await printWindow.getByText(reference, { exact: true }).waitFor();
    await printWindow.waitForFunction(
      () => document.documentElement.dataset.printInvoked === "true",
    );
    assert.equal(await printWindow.locator("button,nav,input").count(), 0);
    assert.equal(
      (await printWindow.locator("body").textContent()).includes(
        "Private browser QA intention",
      ),
      false,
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
        await page.getByRole("alert").allTextContents(),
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
