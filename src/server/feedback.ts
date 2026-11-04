import { Router, type Request, type Response } from 'express';
import { getFirebaseAdminServices } from './firebaseAdmin';

export const feedbackRouter = Router();
const ratings = new Set(['bad', 'okay', 'good', 'amazing']);
const categories = new Set(['Website experience', 'Astrology', 'Cartomancy', 'Suggestions', 'Other']);
const hits = new Map<string, { count: number; expires: number }>();
const WINDOW = 60 * 60 * 1000;
const LIMIT = 5;
function clean(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length <= max ? value.trim() : null;
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
feedbackRouter.post('/', async (req: Request, res: Response) => {
  const key = req.ip || 'unknown';
  const now = Date.now();
  if (hits.size > 10000) for (const [ip, value] of hits) if (value.expires < now) hits.delete(ip);
  const current = hits.get(key);
  if (current && current.expires > now && current.count >= LIMIT) {
    res.status(429).json({ success: false, error: 'Please wait before submitting more feedback.' }); return;
  }
  const body = req.body || {};
  if (body.website) { res.status(200).json({ success: true }); return; }
  const rating = clean(body.rating, 20);
  const category = clean(body.category, 60);
  const comment = clean(body.comment, 2000);
  const name = clean(body.name ?? '', 100);
  const email = clean(body.email ?? '', 254);
  if (!rating || !ratings.has(rating) || !category || !categories.has(category) ||
      !comment || comment.length < 10 || name === null || email === null ||
      (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    res.status(400).json({ success: false, error: 'Please check your feedback details.' }); return;
  }
  hits.set(key, { count: current && current.expires > now ? current.count + 1 : 1, expires: current && current.expires > now ? current.expires : now + WINDOW });
  try {
    const { db } = getFirebaseAdminServices();
    const doc = await db.collection('feedback').add({
      rating, category, comment, name: name || null, email: email || null,
      status: 'received', createdAt: new Date()
    });
    const apiKey = process.env.RESEND_API_KEY;
    if (apiKey) {
      try {
        const from = process.env.RESEND_FROM_EMAIL || 'notifications@notify.purvaphalguni.com';
        const to = process.env.FEEDBACK_TO_EMAIL || 'feedback@purvaphalguni.com';
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: `PurvaPhalguni Feedback <${from}>`, to: [to],
            subject: `New feedback: ${rating} · ${category}`,
            html: `<h2>New website feedback</h2><p><b>Rating:</b> ${escapeHtml(rating)}</p><p><b>Category:</b> ${escapeHtml(category)}</p><p><b>Name:</b> ${escapeHtml(name || 'Anonymous')}</p><p><b>Email:</b> ${escapeHtml(email || 'Not provided')}</p><p style="white-space:pre-wrap">${escapeHtml(comment)}</p><p>Reference: ${escapeHtml(doc.id)}</p>`,
            ...(email ? { reply_to: email } : {})
          })
        });
        if (!response.ok) throw new Error(`Resend status ${response.status}`);
        await doc.update({ notificationStatus: 'sent' });
      } catch (error) {
        console.error('Feedback notification failed', error);
        await doc.update({ notificationStatus: 'failed' }).catch(() => {});
      }
    } else {
      await doc.update({ notificationStatus: 'not_configured' });
    }
    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Feedback storage failed', error);
    res.status(503).json({ success: false, error: 'Feedback is temporarily unavailable.' });
  }
});
