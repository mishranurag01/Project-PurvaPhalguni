import { effectivePractitionerPermissions } from '../shared/practitionerPermissions';
import { Router } from 'express';
import { getFirebaseAdminServices, type FirebaseAdminServices } from './firebaseAdmin';
import { apiBudget } from './apiRateLimit';
import { authorizedPair, ConversationError, validMessageUid, verifyMessagingIdentity, requireEnabledPeer } from './conversations';
import { persistAuthorizedMessage } from './messageIngestion';
import { isActiveStatus } from '../shared/accountStatus';

export function createMessagesRouter(services: () => FirebaseAdminServices = getFirebaseAdminServices) {
  const router = Router();
  router.use(apiBudget('ip', req => req.ip || 'unknown'));
  router.use(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (process.env.STUDIO_BACKEND_ENABLED !== 'true') { res.status(503).json({ error: 'Messaging unavailable.' }); return; }
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    try {
      const backend = services();
      const uid = await verifyMessagingIdentity(backend, token);
      const { db } = backend;
      if (req.path === '/' && req.method === 'GET') {
        const contacts = await db.runTransaction(async tx => {
          const caller = await tx.get(db.doc('users/' + uid));
          if (!caller.exists || !isActiveStatus(caller.get('activeStatus'))) throw new ConversationError(403, 'Account unavailable');
          if (caller.get('role') === 'client') {
            const peer = caller.get('assignedAffiliateId');
            if (!validMessageUid(peer) || !caller.get('consentGiven') || caller.get('consentWithdrawn') === true) return [];
            const pair = await authorizedPair(db, tx, uid, peer);
            return [{ id: peer, name: pair.to.get('name') || 'Assigned practitioner' }];
          }
          if (caller.get('role') !== 'affiliate') throw new ConversationError(403, 'Client or practitioner account required');
          if (!effectivePractitionerPermissions(caller.get('permissions')).canDirectMessageClients) throw new ConversationError(403, 'Messaging permission required');
          const clients = await tx.get(db.collection('users').where('assignedAffiliateId', '==', uid).limit(100));
          return clients.docs.filter(doc => doc.get('role') === 'client' && isActiveStatus(doc.get('activeStatus')) && doc.get('consentGiven') === true && doc.get('consentWithdrawn') !== true)
            .map(doc => ({ id: doc.id, name: doc.get('name') || 'Assigned client' }));
        });
        // A disabled Auth account cannot be offered as a messaging contact.
        const enabled = [];
        for (const contact of contacts) { try { await requireEnabledPeer(backend, contact.id); enabled.push(contact); } catch { /* unavailable contact */ } }
        res.json({ contacts: enabled }); return;
      }
      const peer = /^\/([\w-]{1,128})\/?$/.exec(req.path)?.[1];
      if (!peer || !['GET', 'POST'].includes(req.method)) { res.status(404).json({ error: 'Unknown conversation.' }); return; }
      if (req.method === 'POST') {
        if (!req.body || Object.keys(req.body).some(key => !['id', 'text'].includes(key))) throw new ConversationError(400, 'Invalid message');
        const message = await persistAuthorizedMessage(backend, token, { ...req.body, recipientId: peer });
        res.json({ message }); return;
      }
      await requireEnabledPeer(backend, peer);
      const messages = await db.runTransaction(async tx => {
        const pair = await authorizedPair(db, tx, uid, peer);
        const records = await tx.get(db.collection('messages').where('conversationId', '==', pair.conversationId).orderBy('timestamp', 'desc').limit(100));
        return records.docs.map(doc => {
          const data = doc.data();
          // Defence in depth against legacy or malformed records.
          if (!((data.senderId === uid && data.recipientId === peer) || (data.senderId === peer && data.recipientId === uid))) throw new ConversationError(403, 'Conversation not authorized');
          return { id: doc.id, conversationId: pair.conversationId, senderId: data.senderId, recipientId: data.recipientId,
            senderRole: data.senderRole, senderName: data.senderName || '', recipientName: data.recipientName || '',
            text: data.text, timestamp: data.timestamp, isRead: data.isRead === true };
        }).reverse();
      });
      res.json({ messages });
    } catch (error) {
      const status = error instanceof ConversationError ? error.status : 503;
      res.status(status).json({ error: error instanceof ConversationError ? error.message : 'Messaging temporarily unavailable. Retry without changing your message.' });
    }
  });
  return router;
}
export const messagesRouter = createMessagesRouter();
