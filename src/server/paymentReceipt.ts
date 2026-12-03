/** Receipts are a projection of trusted bank evidence, never of browser payment flags. */
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import PDFDocument from "pdfkit";
import { assertBankEvidence } from "./manualReconciliation";
import { RequestError } from "./bookingValidation";
import { isActiveStatus } from "../shared/accountStatus";
export const PAYMENT_RECEIPT_DISCLAIMER =
  "This receipt confirms payment only. Appointment confirmation and the final allocated consultation time are communicated separately.";
export interface PaymentReceipt {
  number: string;
  bookingReference: string;
  publicReference?: string;
  transactionReference: string;
  customer: string;
  service: string;
  practitioner: string;
  amount: number;
  currency: "INR";
  method: string;
  paymentDate: string;
  verifiedAt: string;
  bookingStatus: string;
  businessName: string;
  businessAddress: string;
  taxDetails: string;
}
export function receiptBusiness(): {
  businessName: string;
  businessAddress: string;
  taxDetails: string;
} {
  const businessName = process.env.RECEIPT_BUSINESS_NAME?.trim();
  const businessAddress = process.env.RECEIPT_BUSINESS_ADDRESS?.trim();
  const taxDetails = process.env.RECEIPT_TAX_DETAILS?.trim();
  if (
    !businessName ||
    !businessAddress ||
    !taxDetails ||
    [businessName, businessAddress, taxDetails].some((s) => s.length > 500)
  ) {
    throw new RequestError(
      503,
      "Official receipt business and tax information has not been configured. Contact the administrator.",
    );
  }
  return { businessName, businessAddress, taxDetails };
}

/**
 * Gateway receipts project the Worker-written order document, which is only
 * ever set to paid after independent provider verification.
 */
export function gatewayReceiptFromEvidence(
  id: string,
  booking: Record<string, any>,
  order: Record<string, any> | undefined,
): PaymentReceipt {
  const v = booking.paymentVerification;
  const amount = booking.amount;
  if (
    booking.paymentStatus !== "paid" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    booking.currency !== "INR" ||
    v?.method !== "payment_gateway_verified" ||
    typeof v.gatewayOrderId !== "string" ||
    !v.gatewayOrderId ||
    !order ||
    order.status !== "paid" ||
    order.id !== v.gatewayOrderId ||
    order.bookingId !== id ||
    order.amountPaise !== amount * 100 ||
    order.currency !== "INR" ||
    typeof order.paymentReference !== "string" ||
    !order.paymentReference ||
    order.paymentReference !== v.paymentReference ||
    !Number.isFinite(Date.parse(v.verifiedAt)) ||
    !Number.isFinite(Date.parse(order.verifiedAt))
  )
    throw new RequestError(
      409,
      "A verified gateway payment is required for an official receipt.",
    );
  for (const value of [booking.clientName, booking.serviceName])
    if (typeof value !== "string" || !value.trim() || value.length > 150)
      throw new RequestError(409, "Payment receipt information is incomplete.");
  const business = receiptBusiness();
  return {
    number:
      "PP-" +
      createHash("sha256")
        .update(id + ":" + order.paymentReference)
        .digest("hex")
        .toUpperCase(),
    bookingReference: id,
    ...(typeof booking.publicReference === "string" &&
    /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/.test(booking.publicReference)
      ? { publicReference: booking.publicReference }
      : {}),
    transactionReference: order.paymentReference,
    customer: booking.clientName,
    service: booking.serviceName,
    practitioner:
      booking.affiliateId !== "unassigned" && booking.affiliateName
        ? booking.affiliateName
        : "Anurag Mishra",
    amount,
    currency: "INR",
    method: "Payment gateway — independently verified",
    paymentDate: order.verifiedAt,
    verifiedAt: v.verifiedAt,
    bookingStatus: booking.status,
    ...business,
  };
}

export function receiptFromEvidence(
  id: string,
  booking: Record<string, any>,
  claim: Record<string, any> | undefined,
  bank: Record<string, any> | undefined,
): PaymentReceipt {
  const v = booking.paymentVerification;
  if (
    booking.paymentStatus !== "paid" ||
    !Number.isSafeInteger(booking.amount) ||
    booking.amount <= 0 ||
    booking.currency !== "INR" ||
    v?.method !== "manual_upi_reconciled" ||
    !v.bankTransactionId ||
    !claim ||
    claim.status !== "reconciled" ||
    claim.bankTransactionId !== v.bankTransactionId ||
    claim.amountPaise !== booking.amount * 100 ||
    !Number.isFinite(Date.parse(v.verifiedAt))
  )
    throw new RequestError(
      409,
      "An independently verified positive payment is required for an official receipt.",
    );
  assertBankEvidence(bank, claim, id);
  if (bank?.matchedBookingId !== id)
    throw new RequestError(
      409,
      "Payment evidence does not belong to this booking.",
    );
  const { businessName, businessAddress, taxDetails } = receiptBusiness();
  for (const value of [
    booking.clientName,
    booking.serviceName,
    claim.reference,
    claim.paymentDate,
  ]) {
    if (typeof value !== "string" || !value.trim() || value.length > 150)
      throw new RequestError(409, "Payment receipt information is incomplete.");
  }
  return {
    // A stable, server-issued official identifier, distinct from the actual bank reference.
    number:
      "PP-" +
      createHash("sha256")
        .update(id + ":" + v.bankTransactionId)
        .digest("hex")
        .toUpperCase(),
    bookingReference: id,
    ...(typeof booking.publicReference === "string" && /^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/.test(booking.publicReference) ? {publicReference:booking.publicReference} : {}),
    transactionReference: claim.reference,
    customer: booking.clientName,
    service: booking.serviceName,
    practitioner:
      booking.affiliateId !== "unassigned" && booking.affiliateName
        ? booking.affiliateName
        : "Anurag Mishra",
    amount: booking.amount,
    currency: "INR",
    method: "UPI — independently reconciled bank credit",
    paymentDate: claim.paymentDate,
    verifiedAt: v.verifiedAt,
    bookingStatus: booking.status,
    businessName,
    businessAddress,
    taxDetails,
  };
}
export async function loadPaymentReceipt(
  db: Firestore,
  uid: string,
  id: string,
): Promise<PaymentReceipt> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw new RequestError(404, "Receipt unavailable.");
  return db.runTransaction(async (tx) => {
    const [booking, profile, claim] = await Promise.all([
      tx.get(db.doc("bookings/" + id)),
      tx.get(db.doc("users/" + uid)),
      tx.get(db.doc("manualPaymentClaims/" + id)),
    ]);
    if (
      !booking.exists ||
      booking.get("clientId") !== uid ||
      !profile.exists ||
      profile.get("id") !== uid ||
      profile.get("role") !== "client" ||
      !isActiveStatus(profile.get("activeStatus"))
    )
      throw new RequestError(404, "Receipt unavailable.");
    const paymentVerification = booking.get("paymentVerification");
    const persist = async (result: PaymentReceipt): Promise<PaymentReceipt> => {
      const receiptRef = db.doc("paymentReceipts/" + result.number);
      const existing = await tx.get(receiptRef);
      if (existing.exists) {
        const saved = existing.data() as PaymentReceipt & { clientId: string };
        if (
          saved.clientId !== uid ||
          saved.bookingReference !== id ||
          saved.transactionReference !== result.transactionReference ||
          saved.amount !== result.amount
        )
          throw new RequestError(
            409,
            "Receipt evidence changed. Contact the administrator.",
          );
        // Payment/business snapshots are immutable. Show the current appointment status separately.
        return { ...saved, publicReference: result.publicReference, bookingStatus: result.bookingStatus };
      }
      tx.create(receiptRef, { ...result, clientId: uid });
      return result;
    };

    if (paymentVerification?.method === "payment_gateway_verified") {
      const gatewayOrderId = paymentVerification.gatewayOrderId;
      if (typeof gatewayOrderId !== "string" || !gatewayOrderId)
        throw new RequestError(409, "Verified payment evidence is required.");
      const order = await tx.get(db.doc("paymentGatewayOrders/" + gatewayOrderId));
      return await persist(
        gatewayReceiptFromEvidence(id, booking.data()!, order.data()),
      );
    }
    const bankId = paymentVerification?.bankTransactionId;
    if (typeof bankId !== "string" || !/^[a-f0-9]{64}$/.test(bankId))
      throw new RequestError(409, "Verified payment evidence is required.");
    const bank = await tx.get(db.doc("bankTransactions/" + bankId));
    return await persist(
      receiptFromEvidence(id, booking.data()!, claim.data(), bank.data()),
    );
  });
}
export function paymentReceiptRows(r: PaymentReceipt): [string, string][] {
  return [
    ["Official receipt", r.number],
    ["Booking reference", r.publicReference || (/^PF\d{2}-[23456789A-HJ-NP-Z]{8}$/.test(r.bookingReference) ? r.bookingReference : "Contact support for your public reference")],
    ["Payment reference", r.transactionReference],
    ["Customer", r.customer],
    ["Service", r.service],
    ["Practitioner", r.practitioner],
    ["Amount paid", `INR ${r.amount.toFixed(2)}`],
    ["Payment method", r.method],
    ["Payment date (bank record)", r.paymentDate],
    ["Payment time", "Not supplied by bank record"],
    ["Verified at", r.verifiedAt],
    ["Payment status", "Paid — independently verified"],
    ["Appointment status", r.bookingStatus.replaceAll("_", " ")],
    ["Tax details", r.taxDetails],
  ];
}
const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function paymentReceiptHtml(r: PaymentReceipt): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>PurvaPhalguni payment receipt</title><style>@page{size:A4;margin:18mm}*{box-sizing:border-box}body{background:white;color:#303030;font:14px/1.5 Arial,sans-serif;margin:24px auto;max-width:760px}h1{font-size:26px;border-bottom:3px solid #D9A87B;padding-bottom:18px}header p{white-space:pre-wrap}dl{margin-top:28px}dl div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:12px;padding:9px 0;border-bottom:1px solid #e5e5e5;break-inside:avoid}dt{color:#666}dd{margin:0;overflow-wrap:anywhere}footer{margin-top:28px;padding-top:18px;border-top:1px solid #D9A87B}@media print{body{margin:0;max-width:none}}</style></head><body><header><h1>PurvaPhalguni · Payment receipt</h1><strong>${escapeHtml(r.businessName)}</strong><p>${escapeHtml(r.businessAddress)}</p></header><dl>${paymentReceiptRows(
    r,
  )
    .map(
      ([k, v]) =>
        `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`,
    )
    .join(
      "",
    )}</dl><footer>${PAYMENT_RECEIPT_DISCLAIMER}</footer></body></html>`;
}
export async function paymentReceiptPdf(r: PaymentReceipt): Promise<Buffer> {
  const printable = [
    r.businessName,
    r.businessAddress,
    ...paymentReceiptRows(r).map(([, value]) => value),
  ].map((value) => value.replaceAll("—", "-"));
  if (
    !process.env.RECEIPT_FONT_PATH &&
    printable.some((value) => /[^\x20-\x7e\r\n]/.test(value))
  ) {
    throw new RequestError(
      503,
      "A Unicode receipt font must be configured for these customer or business details. The print receipt remains available.",
    );
  }
  const doc = new PDFDocument({
    size: "A4",
    margin: 48,
    info: { Title: "PurvaPhalguni payment receipt", Author: r.businessName },
  });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  // Configure a licensed Unicode font with the needed customer-name glyphs when deploying.
  if (process.env.RECEIPT_FONT_PATH) doc.font(process.env.RECEIPT_FONT_PATH);
  doc.fillColor("#303030").fontSize(24).text("PurvaPhalguni");
  doc.fontSize(14).text("Official payment receipt");
  doc
    .moveDown()
    .strokeColor("#D9A87B")
    .lineWidth(2)
    .moveTo(48, doc.y)
    .lineTo(547, doc.y)
    .stroke();
  doc
    .moveDown()
    .fontSize(11)
    .text(r.businessName)
    .text(r.businessAddress, { width: 499 })
    .moveDown();
  for (const [label, value] of paymentReceiptRows(r)) {
    if (doc.y > 720) doc.addPage();
    doc.fillColor("#666666").fontSize(9).text(label);
    doc
      .fillColor("#303030")
      .fontSize(10)
      .text(value.replaceAll("—", "-"), { width: 499 })
      .moveDown(0.45);
  }
  doc.moveDown().fontSize(9).text(PAYMENT_RECEIPT_DISCLAIMER, { width: 499 });
  doc.end();
  return result;
}
