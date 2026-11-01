/** Dormant trusted ingestion boundary; no route, UI activation, or notification fan-out.
 * Reuses the existing server-managed assignment and consent policy.
 */
import { createHash } from 'node:crypto';
import type { FirebaseAdminServices } from './firebaseAdmin';

const id = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
export async function persistAuthorizedMessage(
  services: FirebaseAdminServices,
  token: string,
  input: unknown,
) {
  if (!token) throw new Error('Authentication required');
  const identity = await services.auth.verifyIdToken(token, true);
  const sender = await services.auth.getUser(identity.uid);
  if (sender.disabled) throw new Error('Account unavailable');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid message');
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some(key => !['id', 'recipientId', 'text'].includes(key)) ||
      !id(data.id) || !id(data.recipientId) || data.recipientId === identity.uid ||
      typeof data.text !== 'string' || !data.text.trim() || data.text.length > 3000 ||
      Buffer.byteLength(data.text, 'utf8') > 12000) throw new Error('Invalid message');
  const messageId = data.id, recipientId = data.recipientId, text = data.text;
  const recipient = await services.auth.getUser(recipientId);
  if (recipient.disabled) throw new Error('Account unavailable');
  const { db } = services;
  const messageRef = db.doc('messages/' + messageId);
  const senderRef = db.doc('users/' + identity.uid);
  const recipientRef = db.doc('users/' + recipientId);
  // One shared budget per sender; cannot bypass by opening tabs or changing recipient.
  const budgetRef = db.doc('messageBudgets/' + createHash('sha256').update(identity.uid).digest('hex'));
  return db.runTransaction(async tx => {
    const [from, to, budget] = await tx.getAll(senderRef, recipientRef, budgetRef);
    if (!from.exists || !to.exists || from.get('activeStatus') !== 'active' || to.get('activeStatus') !== 'active')
      throw new Error('Account unavailable');
    const client = from.get('role') === 'client' ? from : to;
    const practitioner = from.get('role') === 'affiliate' ? from : to;
    if (client.get('role') !== 'client' || practitioner.get('role') !== 'affiliate' ||
        client.get('assignedAffiliateId') !== practitioner.id || client.get('consentGiven') !== true ||
        client.get('consentWithdrawn') === true) throw new Error('Conversation not authorized');
    const now = Date.now();
    if (budget.exists && now - budget.get('lastSentAt') < 1000) throw new Error('Message rate limited');
    const message = {
      id: messageId, senderId: identity.uid, senderRole: from.get('role'),
      recipientId, text,
      timestamp: new Date(now).toISOString(), isRead: false,
    };
    tx.create(messageRef, message);
    tx.set(budgetRef, { lastSentAt: now });
    return message;
  });
}
