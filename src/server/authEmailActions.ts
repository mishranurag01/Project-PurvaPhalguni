import { createHash, randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { getFirebaseAdminServices } from './firebaseAdmin';

const ACTION_HANDLER = 'https://purvaphalguni.com/auth/action';
// Firebase Admin requires this URL's host to be in Authentication > Authorized domains.
// The project's default Firebase Hosting domain is provisioned with the project, so
// verification/reset generation does not depend on a manually maintained custom-domain allowlist.
// customAuthActionUrl still sends the user to the branded purvaphalguni.com/auth/action page.
const CONTINUE_URL = 'https://purvaphalguni-production.firebaseapp.com/';
const RATE_WINDOW_MS = 15 * 60_000;
const RATE_LIMIT = 4;
const recentRequests = new Map<string, number[]>();

export interface AuthActionEmail { to: string; subject: string; html: string; text: string; idempotencyKey: string; }
export interface AuthEmailActionDependencies {
  verifyIdToken(token: string): Promise<{ uid: string }>;
  getUser(uid: string): Promise<{ email?: string | null; emailVerified?: boolean }>;
  generateEmailVerificationLink(email: string, settings: { url: string }): Promise<string>;
  generatePasswordResetLink(email: string, settings: { url: string }): Promise<string>;
  sendEmail(message: AuthActionEmail): Promise<void>;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

/** Retarget only Firebase's signed one-time action parameters; never decode or alter oobCode. */
export function customAuthActionUrl(generatedLink: string, expectedMode: 'verifyEmail' | 'resetPassword'): string {
  let source: URL;
  try {
    source = new URL(generatedLink);
    const nested = source.searchParams.get('link');
    if (nested) source = new URL(nested);
  } catch { throw new Error('Firebase returned an invalid account action link.'); }
  const trustedHosts = new Set(['purvaphalguni-production.firebaseapp.com', 'purvaphalguni-production.web.app']);
  if (source.protocol !== 'https:' || !trustedHosts.has(source.hostname)) {
    throw new Error('Firebase returned an untrusted account action link.');
  }
  const mode = source.searchParams.get('mode');
  const oobCode = source.searchParams.get('oobCode');
  const apiKey = source.searchParams.get('apiKey');
  if (mode !== expectedMode || !oobCode || !apiKey) throw new Error('Firebase returned an incomplete account action link.');
  const target = new URL(ACTION_HANDLER);
  target.searchParams.set('mode', mode);
  target.searchParams.set('oobCode', oobCode);
  target.searchParams.set('apiKey', apiKey);
  const continueUrl = source.searchParams.get('continueUrl');
  const lang = source.searchParams.get('lang');
  if (continueUrl) target.searchParams.set('continueUrl', continueUrl);
  if (lang) target.searchParams.set('lang', lang);
  return target.toString();
}

function allowRequest(key: string, now = Date.now()): boolean {
  const active = (recentRequests.get(key) || []).filter(timestamp => now - timestamp < RATE_WINDOW_MS);
  if (active.length >= RATE_LIMIT) { recentRequests.set(key, active); return false; }
  active.push(now); recentRequests.set(key, active);
  if (recentRequests.size > 10_000) {
    for (const [candidate, timestamps] of recentRequests) {
      if (!timestamps.some(timestamp => now - timestamp < RATE_WINDOW_MS)) recentRequests.delete(candidate);
    }
  }
  return true;
}
function emailKey(email: string): string { return createHash('sha256').update(email.trim().toLowerCase()).digest('hex'); }

function actionEmailHtml(title: string, explanation: string, actionUrl: string, button: string): string {
  const safeUrl = escapeHtml(actionUrl);
  return `<div style="margin:0;padding:32px 16px;background:#090d18;color:#f4eadc;font-family:Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:32px;border:1px solid #c9a47c55;border-radius:18px;background:#111827"><p style="color:#c9a47c;font-size:12px;letter-spacing:3px;font-weight:bold">PURVAPHALGUNI</p><h1 style="font-family:Georgia,serif;font-weight:normal">${escapeHtml(title)}</h1><p style="line-height:1.7;color:#ddd5c9">${escapeHtml(explanation)}</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;padding:14px 24px;border-radius:28px;background:#c9a47c;color:#111827;text-decoration:none;font-weight:bold">${escapeHtml(button)}</a></p><p style="font-size:12px;line-height:1.6;color:#b9b2a8">If you did not request this, you can safely ignore this email. This link is single-use and expires according to Firebase Authentication security rules.</p></div></div>`;
}

async function sendThroughResend(message: AuthActionEmail): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('Transactional email delivery is not configured.');
  const from = process.env.RESEND_FROM_EMAIL || 'notifications@notify.purvaphalguni.com';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(12_000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': message.idempotencyKey },
    body: JSON.stringify({ from: `PurvaPhalguni <${from}>`, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
  });
  if (!response.ok) throw new Error(`Transactional email provider returned HTTP ${response.status}.`);
}
function productionDependencies(): AuthEmailActionDependencies {
  return {
    verifyIdToken: async token => {
      const decoded = await getFirebaseAdminServices().auth.verifyIdToken(token, true);
      return { uid: decoded.uid };
    },
    getUser: uid => getFirebaseAdminServices().auth.getUser(uid),
    generateEmailVerificationLink: (email, settings) => getFirebaseAdminServices().auth.generateEmailVerificationLink(email, settings),
    generatePasswordResetLink: (email, settings) => getFirebaseAdminServices().auth.generatePasswordResetLink(email, settings),
    sendEmail: sendThroughResend,
  };
}
function bearerToken(req: Request): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
  return match?.[1]?.trim() || null;
}
function genericResetResponse(res: Response) {
  res.status(200).json({ success: true, message: 'If an account exists for that email address, a password reset email will be sent.' });
}

export function createAuthEmailActionsRouter(dependencies: AuthEmailActionDependencies = productionDependencies()) {
  const router = Router();
  router.post('/verification', async (req: Request, res: Response) => {
    const token = bearerToken(req);
    if (!token) { res.status(401).json({ success: false, error: { message: 'Sign in again before requesting a verification email.' } }); return; }
    try {
      const identity = await dependencies.verifyIdToken(token);
      const user = await dependencies.getUser(identity.uid);
      const email = user.email?.trim().toLowerCase();
      if (!email) { res.status(400).json({ success: false, error: { message: 'This account does not have an email address to verify.' } }); return; }
      if (user.emailVerified) { res.status(200).json({ success: true, message: 'This email address is already verified.' }); return; }
      if (!allowRequest('verify:' + identity.uid)) { res.status(429).json({ success: false, error: { message: 'Please wait before requesting another verification email.' } }); return; }
      const generated = await dependencies.generateEmailVerificationLink(email, { url: CONTINUE_URL });
      const actionUrl = customAuthActionUrl(generated, 'verifyEmail');
      await dependencies.sendEmail({
        to: email, subject: 'Verify your PurvaPhalguni email address',
        html: actionEmailHtml('Verify your email address', 'Confirm your email address to secure your PurvaPhalguni account and continue with your booking.', actionUrl, 'Verify email address'),
        text: `Verify your PurvaPhalguni email address: ${actionUrl}\n\nIf you did not request this, ignore this email.`,
        idempotencyKey: 'auth-verification/' + identity.uid + '/' + randomUUID(),
      });
      res.status(200).json({ success: true, message: 'Verification email sent. Check your inbox.' });
    } catch {
      res.status(503).json({ success: false, error: { message: 'Verification email could not be sent right now. Please try again later.' } });
    }
  });
  router.post('/password-reset', async (req: Request, res: Response) => {
    const rawEmail = req.body?.email;
    if (typeof rawEmail !== 'string' || rawEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim())) {
      res.status(400).json({ success: false, error: { message: 'Enter a valid email address.' } }); return;
    }
    const email = rawEmail.trim().toLowerCase();
    if (!allowRequest('reset:' + emailKey(email))) { res.status(429).json({ success: false, error: { message: 'Please wait before requesting another password reset email.' } }); return; }
    try {
      const generated = await dependencies.generatePasswordResetLink(email, { url: CONTINUE_URL });
      const actionUrl = customAuthActionUrl(generated, 'resetPassword');
      await dependencies.sendEmail({
        to: email, subject: 'Reset your PurvaPhalguni password',
        html: actionEmailHtml('Reset your password', 'We received a request to reset the password for your PurvaPhalguni account.', actionUrl, 'Reset password'),
        text: `Reset your PurvaPhalguni password: ${actionUrl}\n\nIf you did not request this, ignore this email.`,
        idempotencyKey: 'auth-password-reset/' + emailKey(email) + '/' + randomUUID(),
      });
      genericResetResponse(res);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/user-not-found' || code === 'auth/invalid-email') { genericResetResponse(res); return; }
      res.status(503).json({ success: false, error: { message: 'Password reset email delivery is temporarily unavailable.' } });
    }
  });
  return router;
}
export const authEmailActionsRouter = createAuthEmailActionsRouter();
