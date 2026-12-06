import { notificationDevicesRouter } from './notificationDevices';
import { signalChange } from './changeSignals';
import { nodeFirebaseIdentity } from './firebaseIdentity';
import { ADMIN_CONTRACT } from '../shared/adminContract';
import { isActiveAdminMembership, isActiveStatus } from '../shared/accountStatus';
import { assertTransactionAdmin } from './adminAuthorization';
import { decideRefund, listRefundRequests, validRefundDecision } from './payments/refunds/service';
import { apiBudget } from './apiRateLimit';
import { adminResourcesRouter } from './adminResources';
import { gatewayOrderSummary } from './payments/customerPayments';
import { publishSlot, confirmBooking } from './bookingConfirmation';
/** Trusted Studio API. Deliberately independent of prototype sessions. */
import { manageBooking } from './bookingManagement';
import { RequestError } from './bookingValidation';
import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirebaseAdminServices } from './firebaseAdmin';
import { DEFAULT_STUDIO_TEMPLATES } from '../services/studio/messageTemplates';

export const studioRouter = Router();
studioRouter.use(apiBudget('ip', req => req.ip || 'unknown'));
studioRouter.use(async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (process.env.STUDIO_BACKEND_ENABLED !== 'true') {
    res.status(503).json({ error: 'Studio backend is not enabled.' }); return;
  }
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) { res.status(401).json({ error: 'Firebase sign-in required.' }); return; }
  try {
    const { auth, db } = getFirebaseAdminServices();
    const identity = await nodeFirebaseIdentity(auth).verifyFreshIdentity(token);
    const admin = await db.collection('admins').doc(identity.uid).get();
    if (!admin.exists || !isActiveAdminMembership(admin.data())) { res.status(403).json({ error: 'Administrator access required.' }); return; }
    const profile = await db.collection('users').doc(identity.uid).get();
    if (profile.exists && !isActiveStatus(profile.get('activeStatus'))) {
      res.status(403).json({ error: 'Account access is restricted.' }); return;
    }
    res.locals.studioUid = identity.uid;
    next();
  } catch { res.status(401).json({ error: 'Sign-in could not be verified.' }); }
});

studioRouter.use((req, res, next) => apiBudget(['GET','HEAD'].includes(req.method) ? 'read' : 'write', (_req, response) => response.locals.studioUid)(req, res, next));
studioRouter.use('/administration', adminResourcesRouter);
studioRouter.use('/notification-devices', notificationDevicesRouter);

// Minimal trusted session probe: no role labels supplied by the browser.
studioRouter.get('/session', (_req, res) => {
  res.json({ uid: res.locals.studioUid, authorized: true, adminContract: ADMIN_CONTRACT });
});

studioRouter.get('/templates', async (_req, res) => {
  try {
    const { db } = getFirebaseAdminServices();
    const records = await db.getAll(...DEFAULT_STUDIO_TEMPLATES.map(t => db.collection('studioTemplates').doc(t.id)));
    for (const record of records) {
      if (record.exists && !validTemplateUpdate(record.id, { body: record.get('body'), version: record.get('version') })) throw new Error('Invalid saved template');
    }
    res.json(DEFAULT_STUDIO_TEMPLATES.map((template, i) => ({ ...template,
      body: records[i].exists ? records[i].get('body') : template.body,
      version: records[i].exists ? records[i].get('version') : 0,
    })));
  } catch { res.status(503).json({ error: 'Templates unavailable.' }); }
});

export function validTemplateUpdate(id: string, input: unknown): input is { body: string; version: number } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const data = input as Record<string, unknown>;
  return DEFAULT_STUDIO_TEMPLATES.some(t => t.id === id) &&
    Object.keys(data).every(key => ['body', 'version'].includes(key)) &&
    typeof data.body === 'string' && data.body.trim().length > 0 && data.body.length <= 3000 &&
    Number.isSafeInteger(data.version) && Number(data.version) >= 0;
}

studioRouter.put('/templates/:id', async (req, res) => {
  if (!validTemplateUpdate(req.params.id, req.body)) {
    res.status(400).json({ error: 'Provide a known template, body (1–3000 characters) and version.' }); return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    const ref = db.collection('studioTemplates').doc(req.params.id);
    const version = await db.runTransaction(async tx => {
      await assertTransactionAdmin(db, tx, res.locals.studioUid);
      const previous = await tx.get(ref);
      const current = previous.exists ? previous.get('version') : 0;
      if (current !== req.body.version) return null;
      tx.set(ref, { body: req.body.body, version: current + 1, updatedBy: res.locals.studioUid,
        updatedAt: new Date().toISOString() });
      signalChange(db, tx, 'studioSignals/templates');
      return current + 1;
    });
    if (version === null) { res.status(409).json({ error: 'Template changed. Reload before saving.' }); return; }
    res.json({ version });
  } catch (error) { res.status(error instanceof RequestError ? error.status : 503).json({ error: error instanceof RequestError ? error.message : 'Template could not be saved.' }); }
});

studioRouter.patch('/notifications/:id/read', async (req, res) => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(req.params.id) || typeof req.body?.read !== 'boolean' ||
      Object.keys(req.body).some(key => key !== 'read')) {
    res.status(400).json({ error: 'Provide a notification ID and read boolean.' }); return;
  }
  try {
    const { db } = getFirebaseAdminServices();
    const found = await db.runTransaction(async tx => {
      await assertTransactionAdmin(db, tx, res.locals.studioUid);
      const ref = db.collection('adminNotifications').doc(req.params.id);
      if (!(await tx.get(ref)).exists) return false;
      tx.update(ref, { readBy: req.body.read ? FieldValue.arrayUnion(res.locals.studioUid)
        : FieldValue.arrayRemove(res.locals.studioUid) });
      return true;
    });
    res.status(found ? 200 : 404).json(found ? { success: true } : { error: 'Notification not found.' });
  } catch (error) { res.status(error instanceof RequestError ? error.status : 503).json({ error: error instanceof RequestError ? error.message : 'Read receipt could not be saved.' }); }
});

studioRouter.post('/bookings/:id/actions', async (req, res) => {
  try { res.json(await manageBooking(getFirebaseAdminServices().db, res.locals.studioUid, req.params.id, req.body)); }
  catch (error) { res.status(error instanceof RequestError ? error.status : 503).json({ error: error instanceof RequestError ? error.message : 'Booking action could not be saved.' }); }
});

studioRouter.get('/refunds', async (req, res) => {
  try {
    res.json({ refunds: await listRefundRequests(getFirebaseAdminServices().db, typeof req.query.status === 'string' ? req.query.status : null) });
  } catch { res.status(503).json({ error: 'Refund queue unavailable.' }); }
});

studioRouter.post('/refunds/:id/decision', async (req, res) => {
  try {
    if (!validRefundDecision(req.body)) { res.status(400).json({ error: 'Provide a permitted action, version, reason and operation ID.' }); return; }
    res.json(await decideRefund(getFirebaseAdminServices().db, res.locals.studioUid, req.params.id, req.body));
  } catch (error) { res.status(error instanceof RequestError ? error.status : 503).json({ error: error instanceof RequestError ? error.message : 'Refund decision could not be saved.' }); }
});

studioRouter.get('/bookings/:id/refunds', async (req, res) => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(req.params.id)) { res.status(400).json({ error: 'Invalid booking ID.' }); return; }
  try {
    const db = getFirebaseAdminServices().db;
    const [refunds, events] = await Promise.all([
      db.collection('refundRequests').where('bookingId', '==', req.params.id).orderBy('requestedAt', 'desc').get(),
      db.collection('refundEvents').where('bookingId', '==', req.params.id).get(),
    ]);
    res.json({
      refunds: refunds.docs.map(doc => ({ id: doc.id, ...doc.data() })),
      events: events.docs.map(doc => ({ id: doc.id, ...doc.data() })).sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt))),
    });
  } catch { res.status(503).json({ error: 'Refund history unavailable.' }); }
});

// Private evidence and audit details are returned only through this admin gate.
studioRouter.get('/bookings/:id/payment-review', async (req, res) => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(req.params.id)) { res.status(400).json({error:'Invalid booking ID.'}); return; }
  try {
    const db = getFirebaseAdminServices().db;
    const [claim, gateway, events] = await Promise.all([db.doc('manualPaymentClaims/' + req.params.id).get(), gatewayOrderSummary(db, req.params.id), db.collection('bookingEvents').where('bookingId','==',req.params.id).get()]);
    res.json({claim:claim.data() || null, gateway, events:events.docs.map(doc => ({id:doc.id,...doc.data()})).sort((a:any,b:any) => String(b.createdAt).localeCompare(String(a.createdAt)))});
  } catch { res.status(503).json({error:'Payment review unavailable.'}); }
});
studioRouter.get('/slots', async (_req, res) => {
  try {
    const snapshot = await getFirebaseAdminServices().db.collection('bookingSlots').where('enabled','==',true).where('startAt','>',new Date().toISOString()).limit(200).get();
    res.json(snapshot.docs.filter(doc => !doc.get('bookingId') && doc.get('startAt') > new Date().toISOString()).map(doc => ({ id:doc.id, practitionerId:doc.get('practitionerId'), serviceId:doc.get('serviceId'), startAt:doc.get('startAt'), endAt:doc.get('endAt'), timezone:doc.get('timezone') })));
  } catch { res.status(503).json({error:'Availability unavailable.'}); }
});
for (const [path, handler] of [
  ['/bookings/:id/confirm', confirmBooking],
] as const) studioRouter.post(path, async (req, res) => {
  try { res.json(await handler(getFirebaseAdminServices().db, res.locals.studioUid, req.params.id, req.body)); }
  catch (error) { res.status(error instanceof RequestError ? error.status : 503).json({error:error instanceof RequestError ? error.message : 'Operation could not be completed. Retry with the same operation ID.'}); }
});
studioRouter.post('/slots', async (req, res) => {
  try { res.json(await publishSlot(getFirebaseAdminServices().db, res.locals.studioUid, req.body)); }
  catch (error) { res.status(error instanceof RequestError ? error.status : 503).json({error:error instanceof RequestError ? error.message : 'Availability could not be published.'}); }
});
