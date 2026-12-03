/** Trusted offline ingestion boundary; never mounted as a browser/admin API. */
import type { Firestore } from 'firebase-admin/firestore';
import { RequestError } from './bookingValidation';
import { evidenceId, normalizePaymentReference, rupeesToPaise, validPaymentDate } from './manualReconciliation';

export async function importBankStatement(db: Firestore, operatorId: string, accountId: string, statementSha256: string, rows: unknown) {
  const accounts = (process.env.STUDIO_UPI_ACCOUNT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!accounts.includes(accountId) || !/^[a-f0-9]{64}$/.test(statementSha256) || !operatorId.trim() || operatorId.length > 128 || !Array.isArray(rows) || rows.length === 0 || rows.length > 200) throw new RequestError(400, 'Invalid statement provenance, receiving account or transaction batch (1–200 rows).');
  const records = rows.map(raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(k => !['reference','amount','paymentDate','ledgerDate','sourceRecordId','direction','status'].includes(k)) ||
        typeof raw.sourceRecordId !== 'string' || !raw.sourceRecordId.trim() || raw.sourceRecordId.length > 128 || !validPaymentDate(raw.paymentDate) ||
        (raw.ledgerDate !== undefined && !validPaymentDate(raw.ledgerDate)) ||
        raw.direction !== 'credit' || raw.status !== 'settled') throw new RequestError(400, 'Only settled bank credit rows with a statement row ID and valid date can be imported.');
    return { reference:normalizePaymentReference(raw.reference), amountPaise:rupeesToPaise(raw.amount), paymentDate:raw.paymentDate,
      ...(raw.ledgerDate !== undefined ? { ledgerDate: raw.ledgerDate } : {}),
      sourceRecordId:raw.sourceRecordId.trim(), direction:'credit', status:'settled', currency:'INR', beneficiaryAccountId:accountId,
      source:'bank_statement_import', statementSha256 };
  });
  if (new Set(records.map(row => row.reference)).size !== records.length || new Set(records.map(row => row.sourceRecordId)).size !== records.length) throw new RequestError(400, 'Duplicate transaction references or statement row IDs.');
  return db.runTransaction(async tx => {
    const batchRef = db.doc('bankStatementImportBatches/' + evidenceId(accountId + ':' + statementSha256 + ':' + JSON.stringify(records)));
    const batch = await tx.get(batchRef);
    const snapshots = await Promise.all(records.map(row => tx.get(db.doc('bankTransactions/' + evidenceId(row.reference)))));
    const rowGuards = await Promise.all(records.map(row => tx.get(db.doc('bankStatementRows/' + evidenceId(accountId + ':' + statementSha256 + ':' + row.sourceRecordId)))));
    let imported = 0;
    records.forEach((row, i) => {
      const transactionId = evidenceId(row.reference);
      if (rowGuards[i].exists && rowGuards[i].get('transactionId') !== transactionId) throw new RequestError(409, 'A statement row cannot create multiple bank transactions.');
      if (!rowGuards[i].exists) tx.create(rowGuards[i].ref, { transactionId, accountId, statementSha256, sourceRecordId:row.sourceRecordId });
      if (snapshots[i].exists) {
        for (const [key, value] of Object.entries(row)) if (snapshots[i].get(key) !== value) throw new RequestError(409, 'An existing bank transaction conflicts with this import. Never overwrite evidence or allocations.');
      } else {
        tx.create(snapshots[i].ref, { ...row, importedBy:operatorId, importedAt:new Date().toISOString(), matchedBookingId:null });
        imported++;
      }
    });
    const auditRef = db.doc('bankStatementImports/' + evidenceId(accountId + ':' + statementSha256));
    // Append immutable batch audit IDs, including the normalized row digest.
    if (!batch.exists) tx.create(batchRef, {
      statementId:auditRef.id, accountId, statementSha256, rowIds:records.map(row => evidenceId(row.reference)), operatorId,
      importedAt:new Date().toISOString(),
    });
    return { imported, replayed:records.length - imported };
  });
}
