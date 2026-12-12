import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  BOOKING_DOCUMENT_KINDS,
  bookingDocumentKind,
  bookingDocumentRender,
  bookingDocumentValidate
} from "../../packages/receipts/booking-document-renderer.mjs";

const base = {
  documentNumber: "PFD-ABCDEF123456",
  bookingReference: "PF26-ABCDEFGH",
  issuedAt: "2026-12-06T10:00:00.000Z",
  customer: { name: "Anurag Mishra" },
  service: { name: "Career Consultation", mode: "online_text", channel: "whatsapp" },
  appointment: { date: "2026-12-12", time: "10:30", timezone: "Asia/Kolkata", status: "pending_verification" },
  amount: { currency: "INR", totalPaise: 900, discountPaise: 0, paidPaise: 0 }
};

const paid = {
  ...base,
  kind: BOOKING_DOCUMENT_KINDS.PAID,
  amount: { ...base.amount, paidPaise: 900 },
  statusKey: "payment_verified",
  payment: {
    status: "verified",
    paidAt: "2026-12-06T10:02:00.000Z",
    method: "Payment gateway (verified)",
    orderReference: "pg_order_1234567890",
    providerReference: "cf_payment_123"
  }
};

async function pageFacts(buffer) {
  const pdf = await PDFDocument.load(buffer);
  const page = pdf.getPage(0);
  return { pages: pdf.getPageCount(), size: page.getSize(), title: pdf.getTitle() ?? "" };
}

test("verified payment renders one A4 acknowledgement and receipt", async () => {
  const facts = await pageFacts(await bookingDocumentRender(paid));
  assert.equal(facts.pages, 1);
  assert.ok(Math.abs(facts.size.width - 595.28) < 1 && Math.abs(facts.size.height - 841.89) < 1);
  assert.match(facts.title, /Payment Receipt/);
  assert.match(facts.title, /PF26-ABCDEFGH/);
});

test("pending payment renders an acknowledgement that is not a receipt", async () => {
  const facts = await pageFacts(await bookingDocumentRender({
    ...base,
    kind: BOOKING_DOCUMENT_KINDS.PENDING,
    statusKey: "payment_pending",
    payment: { status: "pending", orderReference: "pg_order_1234567890", message: "Awaiting provider confirmation." }
  }));
  assert.equal(facts.pages, 1);
  assert.doesNotMatch(facts.title, /Receipt/);
});

test("free booking renders an acknowledgement with no payment identity", async () => {
  const facts = await pageFacts(await bookingDocumentRender({
    ...base,
    kind: BOOKING_DOCUMENT_KINDS.FREE,
    statusKey: "no_payment_required",
    amount: { currency: "INR", totalPaise: 0, discountPaise: 0, paidPaise: 0 },
    payment: null
  }));
  assert.equal(facts.pages, 1);
  assert.doesNotMatch(facts.title, /Receipt/);
});

test("a paid document without verification evidence is refused", () => {
  assert.throws(() => bookingDocumentValidate({ ...paid, payment: null }), /verification date/);
  assert.throws(
    () => bookingDocumentValidate({ ...paid, amount: { ...paid.amount, paidPaise: 1 } }),
    /Paid amount must equal/
  );
  assert.throws(
    () => bookingDocumentValidate({ ...paid, statusKey: "payment_pending" }),
    /must state verified payment/
  );
});

test("a pending or free document cannot claim a completed payment", () => {
  assert.throws(
    () => bookingDocumentValidate({
      ...base,
      kind: BOOKING_DOCUMENT_KINDS.PENDING,
      statusKey: "payment_verified"
    }),
    /must not state a completed payment/
  );
  assert.throws(
    () => bookingDocumentValidate({
      ...base,
      kind: BOOKING_DOCUMENT_KINDS.FREE,
      amount: { currency: "INR", totalPaise: 0, discountPaise: 0, paidPaise: 0 },
      payment: { orderReference: "pg_order_1234567890" }
    }),
    /must not carry payment evidence/
  );
});

test("discount rows must reconcile with the payable amount", () => {
  assert.throws(
    () => bookingDocumentValidate({
      ...paid,
      amount: { currency: "INR", totalPaise: 900, discountPaise: 100, listPaise: 500, paidPaise: 900 }
    }),
    /Discount must reconcile/
  );
  const document = bookingDocumentValidate({
    ...paid,
    amount: { currency: "INR", totalPaise: 900, discountPaise: 100, listPaise: 1000, paidPaise: 900 }
  });
  assert.equal(document.amount.listPaise, 1000);
});

test("kind follows trusted payment state only", () => {
  assert.equal(bookingDocumentKind({ status: "verified", receiptReady: true, amountPaise: 900 }), "paid");
  assert.equal(bookingDocumentKind({ status: "verified", receiptReady: false, amountPaise: 900 }), "pending");
  assert.equal(bookingDocumentKind({ status: "pending", receiptReady: true, amountPaise: 900 }), "pending");
  assert.equal(bookingDocumentKind({ status: "pending", receiptReady: true, amountPaise: 0 }), "free");
  assert.throws(() => bookingDocumentKind({ status: "verified", receiptReady: true, amountPaise: -1 }), /amount/);
});
