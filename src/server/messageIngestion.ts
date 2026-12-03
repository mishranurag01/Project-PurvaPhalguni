/** Trusted, authenticated, assignment-scoped message persistence. */
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { authorizedPair, ConversationError, verifyMessagingIdentity, requireEnabledPeer } from './conversations';
import type { FirebaseAdminServices } from './firebaseAdmin';

const id = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
export async function persistAuthorizedMessage(
  services: FirebaseAdminServices,
  token: string,
  input: unknown,
) {
  const uid = await verifyMessagingIdentity(services, token);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ConversationError(400, 'Invalid message');
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some(key => !['id', 'recipientId', 'text'].includes(key)) ||
      !id(data.id) || !id(data.recipientId) || data.recipientId === uid ||
      typeof data.text !== 'string' || !data.text.trim() || data.text.length > 3000 ||
      Buffer.byteLength(data.text, 'utf8') > 12000) throw new ConversationError(400, 'Invalid message');
  const messageId = data.id, recipientId = data.recipientId, text = data.text;
  await requireEnabledPeer(services, recipientId);
  const { db } = services;
  const messageRef = db.doc('messages/' + messageId);
  // One shared budget per sender; cannot bypass by opening tabs or changing recipient.
  const budgetRef = db.doc('messageBudgets/' + createHash('sha256').update(uid).digest('hex'));
  return db.runTransaction(async tx => {
    const { from, to, conversationId } = await authorizedPair(db, tx, uid, recipientId);
    const [budget, previous] = await tx.getAll(budgetRef, messageRef);
    if (previous.exists) {
      if (previous.get('senderId') !== uid || previous.get('recipientId') !== recipientId || previous.get('text') !== text || previous.get('conversationId') !== conversationId)
        throw new ConversationError(409, 'Message key already used');
      const { createdAt, ...message } = previous.data()!;
      return message;
    }
    const now = Date.now();
    if (budget.exists && now - budget.get('lastSentAt') < 1000) throw new ConversationError(429, 'Message rate limited');
    const message = {
      id: messageId, senderId: uid, senderRole: from.get('role'),
      recipientId, text, conversationId, senderName: from.get('name') || '', recipientName: to.get('name') || '',
      timestamp: new Date(now).toISOString(), isRead: false,
    };
    tx.create(messageRef, { ...message, createdAt: FieldValue.serverTimestamp() });
    tx.set(budgetRef, { lastSentAt: now });
    return message;
  });
}
