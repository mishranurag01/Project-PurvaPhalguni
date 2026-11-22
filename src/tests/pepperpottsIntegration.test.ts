import test from "node:test";
import assert from "node:assert/strict";
import { createPepperpottsFirestoreAdapter } from "../../packages/pepperpotts/pepperpotts-firestore-adapter.mjs";
import { pepperpottsValidateBooking } from "../../packages/pepperpotts/pepperpotts-contracts.mjs";
import { assertBankEvidence } from "../server/manualReconciliation";
import { receiptFromEvidence } from "../server/paymentReceipt";
import { createPepperpottsStatusAdapter } from "../server/pepperpottsRoutes";

const reference = "PF26-ABCDEFGH";
const bookingId = "booking_1";
const bankId = "a".repeat(64);

function fixture(bankOverrides: Record<string, unknown> = {}, bookingOverrides: Record<string, unknown> = {}) {
  const docs = new Map<string, Record<string, unknown>>([
    [`bookingPublicReferences/${reference}`, { bookingId }],
    [`bookings/${bookingId}`, {
      paymentStatus: "paid",
      paymentVerification: {
        method: "manual_upi_reconciled",
        bankTransactionId: bankId,
        verifiedAt: "2026-11-18T10:00:00.000Z",
      },
      amount: 125,
      currency: "INR",
      clientName: "Ada Example",
      clientEmail: "ada@example.invalid",
      serviceName: "Consultation",
      status: "confirmed",
      ...bookingOverrides,
    }],
    [`manualPaymentClaims/${bookingId}`, {
      status: "reconciled",
      bankTransactionId: bankId,
      reference: "BANK-123456",
      amountPaise: 12500,
      paymentDate: "2026-11-18",
    }],
    [`bookingEvents/${"c".repeat(64)}`, { bookingId, action: "service_acceptance_decided", decision: "accept", actorUid: "trusted-reviewer", createdAt: "2026-11-19T10:00:00.000Z" }],
    [`bankTransactions/${bankId}`, {
      source: "bank_statement_import",
      beneficiaryAccountId: "studio-account",
      direction: "credit",
      status: "settled",
      currency: "INR",
      reference: "BANK-123456",
      amountPaise: 12500,
      paymentDate: "2026-11-18",
      ledgerDate: "2026-11-19",
      statementSha256: "b".repeat(64),
      sourceRecordId: "statement-row-1",
      matchedBookingId: bookingId,
      ...bankOverrides,
    }],
  ]);
  const ref = (path: string) => ({
    path,
    get: async () => snapshot(path),
    collection: (name: string) => ({ doc: (id: string) => ref(`${path}/${name}/${id}`) }),
  });
  const snapshot = (path: string) => {
    const data = docs.get(path);
    return {
      exists: Boolean(data),
      id: path.split("/").at(-1),
      get: (key: string) => key.split(".").reduce<any>((value, part) => value?.[part], data),
      data: () => data,
    };
  };
  const db = {
    doc: ref,
    runTransaction: (fn: (tx: any) => unknown) => fn({
      get: async (document: { path: string }) => snapshot(document.path),
      create: (document: { path: string }, data: Record<string, unknown>) => docs.set(document.path, data),
      update: (document: { path: string }, data: Record<string, unknown>) => docs.set(document.path, { ...docs.get(document.path), ...data }),
    }),
  };
  return db;
}

function adapter(db: ReturnType<typeof fixture>, acceptance: string | null, ledgerDate: string | null) {
  const createAdapter = createPepperpottsFirestoreAdapter as unknown as (options: Record<string, unknown>) => any;
  return createAdapter({
    db: db as never,
    assertBankEvidence,
    receiptFromEvidence,
    resolveServiceAcceptance: async () => acceptance,
    resolveLedgerDate: async () => ledgerDate,
    resolveTaxBreakdown: ({ amountMinor }: { amountMinor: number }) => ({ subtotalMinor: amountMinor, discountMinor: 0, taxMinor: 0 }),
    protectToken: async (token: string) => token,
    recoverToken: async (token: string) => token,
  });
}

test("Pepperpotts accepts only PurvaPhalguni's reconciled bank evidence contract", async () => {
  const previousAccounts = process.env.STUDIO_UPI_ACCOUNT_IDS;
  const previousReceiptSettings = [
    process.env.RECEIPT_BUSINESS_NAME,
    process.env.RECEIPT_BUSINESS_ADDRESS,
    process.env.RECEIPT_TAX_DETAILS,
  ];
  process.env.STUDIO_UPI_ACCOUNT_IDS = "studio-account";
  process.env.RECEIPT_BUSINESS_NAME = "Integration test fixture";
  process.env.RECEIPT_BUSINESS_ADDRESS = "Test-only configuration";
  process.env.RECEIPT_TAX_DETAILS = "Test only; no tax charged";
  try {
    const mapped = adapter(
      fixture(),
      "2026-11-19T10:00:00.000Z",
      "2026-11-19",
    );
    const authoritative = await mapped.getAuthoritativeBooking(reference);
    assert.equal(authoritative.payment.status, "VERIFIED");
    assert.equal(authoritative.payment.amountMinor, 12500);
    assert.equal(authoritative.service.status, "ACCEPTED");
    assert.equal(pepperpottsValidateBooking(authoritative), true);

    const missingPolicy = await adapter(fixture(), null, null).getAuthoritativeBooking(reference);
    assert.equal(missingPolicy.service.status, "PENDING");
    assert.throws(() => pepperpottsValidateBooking(missingPolicy));

    const mismatchedEvidence = adapter(
      fixture({ amountPaise: 12499 }),
      "2026-11-19T10:00:00.000Z",
      "2026-11-19",
    );
    await assert.rejects(mismatchedEvidence.getAuthoritativeBooking(reference));
  } finally {
    if (previousAccounts === undefined) delete process.env.STUDIO_UPI_ACCOUNT_IDS;
    else process.env.STUDIO_UPI_ACCOUNT_IDS = previousAccounts;
    const receiptKeys = ["RECEIPT_BUSINESS_NAME", "RECEIPT_BUSINESS_ADDRESS", "RECEIPT_TAX_DETAILS"] as const;
    receiptKeys.forEach((key, index) => {
      if (previousReceiptSettings[index] === undefined) delete process.env[key];
      else process.env[key] = previousReceiptSettings[index];
    });
  }
});

test("VISION adapter requires an audited explicit acceptance and a statement-backed ledger date", async () => {
  const previousAccounts = process.env.STUDIO_UPI_ACCOUNT_IDS;
  process.env.STUDIO_UPI_ACCOUNT_IDS = "studio-account";
  try {
    const db = fixture({}, { serviceAcceptance: { status: "accepted", actorUid: "trusted-reviewer", decidedAt: "2026-11-19T10:00:00.000Z", eventId: "c".repeat(64) } });
    const adapter = createPepperpottsStatusAdapter(db as never);
    const accepted = await adapter.getAuthoritativeBooking(reference);
    assert.equal(accepted?.payment.status, "VERIFIED");
    assert.equal(accepted?.payment.ledgerDate, "2026-11-19");
    assert.equal(accepted?.service.status, "ACCEPTED");
    assert.equal(pepperpottsValidateBooking(accepted), true);

    const missingLedger = createPepperpottsStatusAdapter(fixture({ ledgerDate: undefined }, { serviceAcceptance: { status: "accepted", actorUid: "trusted-reviewer", decidedAt: "2026-11-19T10:00:00.000Z", eventId: "c".repeat(64) } }) as never);
    const blocked = await missingLedger.getAuthoritativeBooking(reference);
    assert.equal(blocked?.payment.ledgerDate, null);
    assert.throws(() => pepperpottsValidateBooking(blocked), /Missing required/);
  } finally {
    if (previousAccounts === undefined) delete process.env.STUDIO_UPI_ACCOUNT_IDS;
    else process.env.STUDIO_UPI_ACCOUNT_IDS = previousAccounts;
  }
});
