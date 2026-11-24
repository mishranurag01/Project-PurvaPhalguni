import { Router } from 'express';
import type { Request, RequestHandler, Response } from 'express';
import { getFirebaseAdminServices, type FirebaseAdminServices } from './firebaseAdmin';
import { nodeFirebaseIdentity } from './firebaseIdentity';
import { isActiveStatus } from '../shared/accountStatus';
import { authenticatedApiBudget } from './apiRateLimit';
import { signalChange } from './changeSignals';

/**
 * Affiliate-scoped reads over the same administration records Studio writes.
 * Identity is derived only from a verified Firebase token; the affiliate never
 * supplies a user id, and payouts are filtered to the token owner server-side.
 */
const BULLETINS_DOC = 'administration/bulletins';
const PAYOUTS_DOC = 'administration/payouts';
const ID = /^[A-Za-z0-9_-]{1,128}$/;

type AffiliateResponse = Response & { locals: { affiliateUid?: string } };

type AcknowledgementOutcome = 'acknowledged' | 'forbidden' | 'not-found';

function fail(res: Response, status: number, message: string) {
  res.status(status).json({ success: false, error: { message } });
}

/** Bulletins addressed to all practitioners or specifically to this affiliate. */
function visibleBulletins(value: unknown, uid: string) {
  const list = Array.isArray(value) ? value : [];
  return list
    .filter((b: any) => b && typeof b === 'object' && (b.targetAffiliateId === 'all' || b.targetAffiliateId === uid))
    .map((b: any) => {
      // Never expose which other practitioners have acknowledged a bulletin.
      const acknowledged =
        Array.isArray(b.acknowledgedBy) && b.acknowledgedBy.includes(uid) ? [uid] : [];
      return { ...b, acknowledgedBy: acknowledged };
    });
}

function authorize(services: () => FirebaseAdminServices): RequestHandler {
  return (req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (process.env.STUDIO_BACKEND_ENABLED !== 'true') {
      fail(res, 503, 'Affiliate portal service is not enabled.');
      return;
    }
    void (async () => {
      const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
      if (!token) {
        fail(res, 401, 'Sign-in required.');
        return;
      }
      let uid: string;
      try {
        uid = (await nodeFirebaseIdentity(services().auth).verifyFreshIdentity(token)).uid;
      } catch {
        fail(res, 401, 'Sign-in could not be verified.');
        return;
      }
      if (!authenticatedApiBudget(req, res, uid)) return;
      const profile = await services().db.collection('users').doc(uid).get();
      if (
        !profile.exists ||
        profile.get('role') !== 'affiliate' ||
        !isActiveStatus(profile.get('activeStatus'))
      ) {
        fail(res, 403, 'An active affiliate account is required.');
        return;
      }
      (res as AffiliateResponse).locals.affiliateUid = uid;
      next();
    })().catch(() => {
      if (!res.headersSent) fail(res, 503, 'Affiliate portal data is unavailable.');
    });
  };
}

export function createAffiliatePortalRouter(
  services: () => FirebaseAdminServices = getFirebaseAdminServices,
) {
  const router = Router();
  const authenticated = authorize(services);
  const uid = (res: Response) => (res as AffiliateResponse).locals.affiliateUid as string;

  router.get('/bulletins', authenticated, async (_req, res) => {
    try {
      const snapshot = await services().db.doc(BULLETINS_DOC).get();
      res.json({ success: true, data: { bulletins: visibleBulletins(snapshot.exists ? snapshot.get('value') : [], uid(res)) } });
    } catch {
      fail(res, 503, 'Bulletins could not be loaded.');
    }
  });

  router.get('/payouts', authenticated, async (_req, res) => {
    try {
      const snapshot = await services().db.doc(PAYOUTS_DOC).get();
      const list: any[] = snapshot.exists && Array.isArray(snapshot.get('value')) ? snapshot.get('value') : [];
      res.json({ success: true, data: { payouts: list.filter((p: any) => p && p.affiliateId === uid(res)) } });
    } catch {
      fail(res, 503, 'Payout records could not be loaded.');
    }
  });

  router.post('/bulletins/:id/acknowledge', authenticated, async (req, res) => {
    if (!ID.test(req.params.id)) {
      fail(res, 400, 'Invalid bulletin reference.');
      return;
    }
    const affiliateUid = uid(res);
    try {
      const { db } = services();
      const bulletinsRef = db.doc(BULLETINS_DOC);
      const acknowledgement = await db.runTransaction(async (tx): Promise<AcknowledgementOutcome> => {
        // Re-read membership inside the transaction so a revoked account cannot write.
        const profile = await tx.get(db.collection('users').doc(affiliateUid));
        if (
          !profile.exists ||
          profile.get('role') !== 'affiliate' ||
          !isActiveStatus(profile.get('activeStatus'))
        ) {
          return 'forbidden';
        }
        const snapshot = await tx.get(bulletinsRef);
        const list: any[] = snapshot.exists && Array.isArray(snapshot.get('value')) ? snapshot.get('value') : [];
        const index = list.findIndex(
          (b: any) => b && b.id === req.params.id && (b.targetAffiliateId === 'all' || b.targetAffiliateId === affiliateUid),
        );
        if (index < 0) return 'not-found';
        const current = list[index];
        if (Array.isArray(current.acknowledgedBy) && current.acknowledgedBy.includes(affiliateUid)) {
          return 'acknowledged';
        }
        const next = list.map((b: any, i: number) =>
          i === index ? { ...b, acknowledgedBy: [...(Array.isArray(b.acknowledgedBy) ? b.acknowledgedBy : []), affiliateUid] } : b,
        );
        // Preserve Studio's updatedBy/updatedAt metadata for the last content edit.
        tx.set(bulletinsRef, { value: next }, { merge: true });
        signalChange(db, tx, 'administrationSignals/current', ['bulletins']);
        return 'acknowledged';
      });
      if (acknowledgement === 'forbidden') fail(res, 403, 'An active affiliate account is required.');
      else if (acknowledgement === 'not-found') fail(res, 404, 'Bulletin not found for this practitioner.');
      else res.json({ success: true, data: { acknowledged: true } });
    } catch {
      fail(res, 503, 'Bulletin acknowledgement could not be saved.');
    }
  });

  return router;
}

export const affiliatePortalRouter = createAffiliatePortalRouter();
