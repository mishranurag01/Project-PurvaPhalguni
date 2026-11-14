import { createHash, randomUUID } from 'node:crypto';
import { getFirebaseAdminServices } from './firebaseAdmin';

/** Private receipts contain hashes/status only. Never readable through client rules. */
export async function deliverFeedback(id: string, message: Record<string, unknown>, send: (key: string) => Promise<void>) {
  const hash = createHash('sha256').update(JSON.stringify(message)).digest('hex');
  const ref = getFirebaseAdminServices().db.collection('feedbackDeliveryReceipts').doc(id);
  const owner = randomUUID();
  const now = Date.now();
  const decision = await ref.firestore.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const previous = snapshot.data();
    if (previous && previous.hash !== hash) return 'conflict';
    if (previous?.delivered) return 'delivered';
    // Provider deduplication expires after 24 hours. Never resend an uncertain
    // attempt outside a conservative 23-hour window, even after server restarts.
    if (previous && now - previous.started >= 23 * 3600000) return 'uncertain';
    if (previous && previous.leaseUntil > now) return 'busy';
    tx.set(ref, { hash, started: previous?.started ?? now, leaseUntil: now + 30000, owner, delivered: false });
    return 'send';
  });
  if (decision !== 'send') return decision;
  try {
    await send(`feedback/${id}`);
    await ref.update({ delivered: true, leaseUntil: 0 });
    return 'delivered';
  } catch {
    // Retain the receipt on ambiguous timeouts; the same provider key is reused.
    await ref.firestore.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (snapshot.get('owner') === owner) tx.update(ref, { leaseUntil: 0 });
    });
    throw new Error('Feedback delivery unavailable.');
  }
}
