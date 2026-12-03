import { FieldValue } from 'firebase-admin/firestore';
import { Router } from 'express';
import { getFirebaseAdminServices, type FirebaseAdminServices } from './firebaseAdmin';
import { nodeFirebaseIdentity } from './firebaseIdentity';
import { isActiveStatus } from '../shared/accountStatus';
import { normalizeClientProfile, PROFILE_LIMITS, type ClientProfileFields } from '../shared/clientProfile';
import { apiBudget } from './apiRateLimit';

/** Identity comes exclusively from a verified Firebase token; no caller-supplied UID. */
export function createClientProfileRouter(services: () => FirebaseAdminServices = getFirebaseAdminServices) {
  const router = Router();
  router.use(apiBudget('ip', req => req.ip || 'unknown'));
  router.use(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'PATCH'].includes(req.method) || req.path !== '/') { res.status(404).json({ error: 'Unknown profile operation.' }); return; }
    if (process.env.STUDIO_BACKEND_ENABLED !== 'true') { res.status(503).json({ error: 'Profile service unavailable.' }); return; }
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!token) { res.status(401).json({ error: 'Sign-in required.' }); return; }
    let uid: string;
    try { uid = (await nodeFirebaseIdentity(services().auth).verifyFreshIdentity(token)).uid; }
    catch { res.status(401).json({ error: 'Sign-in could not be verified.' }); return; }
    let update: ClientProfileFields | undefined;
    if (req.method === 'PATCH') {
      try { update = normalizeClientProfile(req.body); }
      catch { res.status(400).json({ error: 'Invalid profile details.' }); return; }
    }
    try {
      const { db } = services();
      const ref = db.collection('users').doc(uid);
      const profile = await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists || snapshot.get('id') !== uid || snapshot.get('role') !== 'client' || !isActiveStatus(snapshot.get('activeStatus'))) return null;
        const fields = Object.fromEntries(Object.keys(PROFILE_LIMITS).map(key => [key, typeof snapshot.get(key) === 'string' ? snapshot.get(key) : ''])) as ClientProfileFields;
        if (update) tx.update(ref, { ...update, birthDate: update.birthDate || FieldValue.delete(), birthTime: update.birthTime || FieldValue.delete() });
        return update || fields;
      });
      if (!profile) { res.status(403).json({ error: 'Active client account required.' }); return; }
      // runTransaction resolves only after the write has committed.
      res.json({ profile });
    } catch { res.status(503).json({ error: 'Profile could not be persisted or loaded.' }); }
  });
  return router;
}
export const clientProfileRouter = createClientProfileRouter();
