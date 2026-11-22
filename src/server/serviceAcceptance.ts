import type { Firestore } from 'firebase-admin/firestore';
import { isActiveAdminMembership, isActiveStatus } from '../shared/accountStatus';
import { nodeFirebaseIdentity } from './firebaseIdentity';
import { getFirebaseAdminServices } from './firebaseAdmin';
import { authenticatedApiBudget } from './apiRateLimit';
import { evidenceId } from './manualReconciliation';
import { RequestError } from './bookingValidation';
import { Router } from 'express';

const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const operationPattern = /^[a-zA-Z0-9_-]{16,80}$/;

export async function readServiceDecisionAudit(db: Firestore, booking: Record<string, any>) {
  const decision = booking.serviceAcceptance;
  if (!decision || !['accepted', 'declined'].includes(decision.status) || typeof decision.actorUid !== 'string' ||
      !idPattern.test(decision.eventId || '') || typeof decision.decidedAt !== 'string') return null;
  const event = await db.doc(`bookingEvents/${decision.eventId}`).get();
  const expectedDecision = decision.status === 'accepted' ? 'accept' : 'decline';
  return event.exists && event.get('bookingId') === booking.id && event.get('action') === 'service_acceptance_decided' &&
      event.get('decision') === expectedDecision && event.get('actorUid') === decision.actorUid &&
      event.get('createdAt') === decision.decidedAt
    ? { status: decision.status as 'accepted' | 'declined', actorUid: decision.actorUid, decidedAt: decision.decidedAt }
    : null;
}

export async function recordServiceAcceptance(db: Firestore, uid: string, id: string, input: unknown) {
  if (!idPattern.test(id) || !input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError(400, 'Invalid service decision.');
  const body = input as Record<string, unknown>;
  if (Object.keys(body).some(key => !['decision', 'version', 'operationId', 'reason'].includes(key)) ||
      !['accept', 'decline'].includes(String(body.decision)) || !Number.isSafeInteger(body.version) || Number(body.version) < 1 ||
      typeof body.operationId !== 'string' || !operationPattern.test(body.operationId) || typeof body.reason !== 'string' ||
      !body.reason.trim() || body.reason.length > 1000) throw new RequestError(400, 'Provide a decision, current version, operation ID and review reason.');

  const decision = body.decision as 'accept' | 'decline';
  const reason = (body.reason as string).trim();
  const eventId = evidenceId(`service-acceptance:${id}:${body.operationId}`);
  const digest = evidenceId(JSON.stringify([uid, id, body]));
  return db.runTransaction(async tx => {
    const bookingRef = db.doc(`bookings/${id}`);
    const eventRef = db.doc(`bookingEvents/${eventId}`);
    const [booking, event, profile, membership] = await Promise.all([
      tx.get(bookingRef), tx.get(eventRef), tx.get(db.doc(`users/${uid}`)), tx.get(db.doc(`admins/${uid}`)),
    ]);
    if (!booking.exists) throw new RequestError(404, 'Booking not found.');
    if (!profile.exists || profile.get('id') !== uid || !isActiveStatus(profile.get('activeStatus'))) throw new RequestError(403, 'Active practitioner or Studio administrator access required.');
    const admin = membership.exists && isActiveAdminMembership(membership.data());
    const practitioner = profile.get('role') === 'affiliate' && booking.get('affiliateId') === uid;
    if (!admin && !practitioner) throw new RequestError(403, 'Assigned practitioner or active Studio administrator access required.');
    if (event.exists) {
      if (event.get('digest') !== digest || event.get('actorUid') !== uid) throw new RequestError(409, 'Operation ID already used.');
      return { success: true, acceptance: event.get('decision'), decidedAt: event.get('createdAt'), replay: true };
    }
    if (booking.get('version') !== body.version || booking.get('status') === 'cancelled') throw new RequestError(409, 'Booking changed or is no longer reviewable.');
    if (booking.get('serviceAcceptance')?.status !== undefined) throw new RequestError(409, 'A service decision has already been recorded.');

    const now = new Date().toISOString();
    const version = Number(body.version) + 1;
    const acceptance = { status: decision === 'accept' ? 'accepted' : 'declined', actorUid: uid, decidedAt: now, eventId };
    tx.update(bookingRef, { version, serviceAcceptance: acceptance, updatedAt: now });
    tx.create(eventRef, { bookingId: id, action: 'service_acceptance_decided', decision, actorUid: uid,
      source: admin ? 'studio_admin' : 'assigned_practitioner', createdAt: now, previousDecision: null,
      newDecision: acceptance.status, digest, version, reason });
    tx.create(db.doc(`adminNotifications/${eventId}`), { bookingId: id, kind: decision === 'accept' ? 'service_accepted' : 'service_declined',
      title: decision === 'accept' ? 'Service accepted' : 'Service declined',
      body: 'An authorized reviewer recorded a service decision. Payment and completion remain separate.', createdAt: now, readBy: [] });
    return { success: true, acceptance: acceptance.status, decidedAt: now, replay: false };
  });
}

export function createServiceAcceptanceRouter(dependencies: {
  getServices?: typeof getFirebaseAdminServices;
  record?: typeof recordServiceAcceptance;
} = {}) {
  const router = Router();
  const getServices = dependencies.getServices || getFirebaseAdminServices;
  const record = dependencies.record || recordServiceAcceptance;
  router.post('/:id/service-acceptance', async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    if (process.env.STUDIO_BACKEND_ENABLED !== 'true') { res.status(503).json({ error: 'Studio backend is not enabled.' }); return; }
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!bearer) { res.status(401).json({ error: 'Sign-in required.' }); return; }
    let services: ReturnType<typeof getFirebaseAdminServices>;
    let uid: string;
    try {
      services = getServices();
      uid = (await nodeFirebaseIdentity(services.auth).verifyFreshIdentity(bearer)).uid;
    } catch { res.status(401).json({ error: 'Sign-in could not be verified.' }); return; }
    if (!authenticatedApiBudget(req, res, uid)) return;
    try { res.json(await record(services.db, uid, req.params.id, req.body)); }
    catch (error) {
      res.status(error instanceof RequestError ? error.status : 503).json({ error: error instanceof RequestError ? error.message : 'Service decision could not be recorded.' });
    }
  });
  return router;
}
