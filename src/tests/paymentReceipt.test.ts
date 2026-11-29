import { test } from "node:test";
import assert from "node:assert/strict";
import {
  receiptFromEvidence,
  paymentReceiptHtml,
  paymentReceiptPdf,
  PAYMENT_RECEIPT_DISCLAIMER,
} from "../server/paymentReceipt";
const booking = {
  paymentStatus: "paid",
  amount: 499,
  currency: "INR",
  clientName: "QA Client",
  serviceName: "Astrology",
  affiliateId: "unassigned",
  status: "pending_verification",
  paymentVerification: {
    method: "manual_upi_reconciled",
    bankTransactionId: "a".repeat(64),
    verifiedAt: "2026-11-01T10:30:00.000Z",
  },
  birthDetailsSnapshot: { city: "PRIVATE BIRTHPLACE" },
  clientIntention: "PRIVATE INTENTION",
};
const claim = {
  status: "reconciled",
  bankTransactionId: "a".repeat(64),
  amountPaise: 49900,
  reference: "QA-UPI-REFERENCE",
  paymentDate: "2026-11-01",
};
const bank = {
  source: "bank_statement_import",
  beneficiaryAccountId: "qa-bank",
  direction: "credit",
  status: "settled",
  currency: "INR",
  reference: claim.reference,
  amountPaise: 49900,
  paymentDate: claim.paymentDate,
  statementSha256: "b".repeat(64),
  sourceRecordId: "statement-row-1",
  matchedBookingId: "qa-booking",
};
function configure() {
  process.env.STUDIO_UPI_ACCOUNT_IDS = "qa-bank";
  process.env.RECEIPT_BUSINESS_NAME = "Fictional QA Business";
  process.env.RECEIPT_BUSINESS_ADDRESS = "Fictional test address";
  process.env.RECEIPT_TAX_DETAILS = "QA only - not a valid tax document";
}
test("official receipt requires verified bank evidence and positive paid amount", () => {
  configure();
  for (const change of [
    { paymentStatus: "pending" },
    { paymentStatus: "refunded" },
    { amount: 0 },
    { amount: 500 },
    { currency: "USD" },
    { paymentVerification: { method: "payment_gateway_verified" } },
    {
      paymentVerification: {
        ...booking.paymentVerification,
        verifiedAt: "invalid",
      },
    },
  ])
    assert.throws(() =>
      receiptFromEvidence("qa-booking", { ...booking, ...change }, claim, bank),
    );
  assert.throws(() =>
    receiptFromEvidence(
      "qa-booking",
      booking,
      { ...claim, status: "pending" },
      bank,
    ),
  );
  assert.throws(() =>
    receiptFromEvidence("qa-booking", booking, claim, {
      ...bank,
      matchedBookingId: "someone-else",
    }),
  );
  assert.throws(() =>
    receiptFromEvidence("qa-booking", booking, claim, {
      ...bank,
      status: "pending",
    }),
  );
  assert.throws(() =>
    receiptFromEvidence("qa-booking", booking, undefined, bank),
  );
  delete process.env.RECEIPT_TAX_DETAILS;
  assert.throws(
    () => receiptFromEvidence("qa-booking", booking, claim, bank),
    /not been configured/,
  );
});
test("receipt contains authentic references, distinct statuses, no consultation data and escaped print HTML", async () => {
  configure();
  const receipt = receiptFromEvidence("qa-booking", booking, claim, bank);
  assert.equal(receipt.transactionReference, claim.reference);
  assert.equal(receipt.amount, 499);
  assert.equal(receipt.bookingStatus, "pending_verification");
  assert.equal(
    receipt.number,
    receiptFromEvidence("qa-booking", booking, claim, bank).number,
  );
  const html = paymentReceiptHtml({
    ...receipt,
    customer: "<script>alert(1)</script>",
  });
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes(PAYMENT_RECEIPT_DISCLAIMER));
  assert.ok(html.includes("@page{size:A4"));
  assert.doesNotMatch(
    html,
    /PRIVATE INTENTION|PRIVATE BIRTHPLACE|<script>|<button|<nav/,
  );
  const pdf = await paymentReceiptPdf(receipt);
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.ok(pdf.length > 1500);
});

test("PDF fails clearly rather than corrupting customer names without a configured Unicode font", async () => {
  configure();
  delete process.env.RECEIPT_FONT_PATH;
  const receipt = receiptFromEvidence("qa-booking", booking, claim, bank);
  await assert.rejects(
    paymentReceiptPdf({ ...receipt, customer: "अनुराग" }),
    /Unicode receipt font/,
  );
  assert.match(
    paymentReceiptHtml({ ...receipt, customer: "अनुराग" }),
    /अनुराग/,
  );
});

 test("receipt rows never label an internal document ID as a public booking reference", async () => {
  const {paymentReceiptRows}=await import("../server/paymentReceipt");
  const base={number:"receipt",bookingReference:"request-"+"a".repeat(64),transactionReference:"UTR",customer:"Client",service:"Service",practitioner:"Practitioner",amount:9,currency:"INR" as const,method:"UPI",paymentDate:"2026-11-16",verifiedAt:"2026-11-16T00:00:00Z",bookingStatus:"pending_verification",businessName:"Business",businessAddress:"Address",taxDetails:"Tax"};
  assert.equal(paymentReceiptRows(base).find(([k])=>k==="Booking reference")?.[1],"Contact support for your public reference");
  assert.equal(paymentReceiptRows({...base,publicReference:"PF26-ABCDEFGH"}).find(([k])=>k==="Booking reference")?.[1],"PF26-ABCDEFGH");
});
