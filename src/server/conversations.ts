import { effectivePractitionerPermissions } from '../shared/practitionerPermissions';
import { createHash } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { FirebaseAdminServices } from './firebaseAdmin';
import { isActiveStatus } from '../shared/accountStatus';

export class ConversationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const validMessageUid = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
export const conversationId = (clientId: string, practitionerId: string) => createHash('sha256').update(JSON.stringify([clientId, practitionerId])).digest('hex');

/** Rechecked within every read/write transaction, including assignment and consent changes. */
export async function authorizedPair(db: Firestore, tx: Transaction, uid: string, peerId: string) {
  const [from, to] = await tx.getAll(db.doc('users/' + uid), db.doc('users/' + peerId));
  if (!from.exists || !to.exists || !isActiveStatus(from.get('activeStatus')) || !isActiveStatus(to.get('activeStatus')))
    throw new ConversationError(403, 'Account unavailable');
  const client = from.get('role') === 'client' ? from : to;
  const practitioner = from.get('role') === 'affiliate' ? from : to;
  if (!effectivePractitionerPermissions(practitioner.get('permissions')).canDirectMessageClients || uid === peerId || client.get('role') !== 'client' || practitioner.get('role') !== 'affiliate' ||
      client.get('assignedAffiliateId') !== practitioner.id || client.get('consentGiven') !== true || client.get('consentWithdrawn') === true)
    throw new ConversationError(403, 'Conversation not authorized');
  return { from, to, conversationId: conversationId(client.id, practitioner.id) };
}
export async function verifyMessagingIdentity(services: FirebaseAdminServices, token: string) {
  if (!token) throw new ConversationError(401, 'Authentication required');
  try {
    const identity = await services.auth.verifyIdToken(token, true);
    const user = await services.auth.getUser(identity.uid);
    if (user.disabled || !validMessageUid(identity.uid)) throw new Error();
    return identity.uid;
  } catch { throw new ConversationError(401, 'Account unavailable'); }
}
export async function requireEnabledPeer(services: FirebaseAdminServices, peerId: string) {
  try { if ((await services.auth.getUser(peerId)).disabled) throw new Error(); }
  catch { throw new ConversationError(403, 'Account unavailable'); }
}
