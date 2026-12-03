import { receiptLoadAuthoritativeReceipt, receiptSetAcknowledgementStatus } from './receipt-authoritative-adapter.mjs';

export const RECEIPT_ACTIONS = Object.freeze({
  READ_RECEIPT: 'receipt:read',
  CHANGE_STATUS: 'receipt:change-status'
});

export class ReceiptAuthenticationRequiredError extends Error {
  constructor() { super('Authentication required'); this.name = 'ReceiptAuthenticationRequiredError'; }
}

export class ReceiptAccessDeniedError extends Error {
  constructor() { super('Receipt access denied'); this.name = 'ReceiptAccessDeniedError'; }
}

async function requireAccess(reference, action, { principal, authorize } = {}) {
  if (!principal?.subject) throw new ReceiptAuthenticationRequiredError();
  if (typeof reference !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(reference)) throw new ReceiptAccessDeniedError();
  if (typeof authorize !== 'function') throw new TypeError('Receipt authorization policy is not configured');
  if (!await authorize({ principal, action, reference })) throw new ReceiptAccessDeniedError();
}

/** Authentication is supplied by the host application; this module only enforces its authorization decision. */
export async function receiptLoadAuthorizedReceipt(adapter, reference, accessContext) {
  await requireAccess(reference, RECEIPT_ACTIONS.READ_RECEIPT, accessContext);
  return receiptLoadAuthoritativeReceipt(adapter, reference);
}

export async function receiptChangeAuthorizedStatus(adapter, reference, status, accessContext) {
  await requireAccess(reference, RECEIPT_ACTIONS.CHANGE_STATUS, accessContext);
  return receiptSetAcknowledgementStatus(adapter, reference, status, { actor: accessContext.principal.subject });
}
