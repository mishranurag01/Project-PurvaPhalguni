import { randomUUID } from 'node:crypto';
import { deliverFeedback } from './feedbackDelivery';
import { FeedbackBudget } from './feedbackBudget';
import { Router, type Request, type Response } from 'express';

export const feedbackRouter = Router();
const ratings = new Set(['bad', 'okay', 'good', 'amazing']);
const categories = new Set(['Website experience', 'Astrology', 'Cartomancy', 'Suggestions', 'Other']);
const budget = new FeedbackBudget();
function clean(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length <= max ? value.trim() : null;
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
feedbackRouter.post('/', async (req: Request, res: Response) => {
  const key = req.ip || 'unknown';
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
  const submissionId = body.submissionId ?? randomUUID();
  if (typeof submissionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) {
    res.status(400).json({ success: false, error: 'Invalid submission ID.' }); return;
  }
  const wait = budget.consume(key);
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ success: false, error: 'Please wait before submitting more feedback.' }); return;
  }
  try {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      res.status(503).json({ success: false, error: 'Feedback delivery is temporarily unavailable.' }); return;
    }
    const outcome = await deliverFeedback(submissionId, { rating, category, comment, name, email, from: process.env.RESEND_FROM_EMAIL || 'notifications@notify.purvaphalguni.com', to: process.env.FEEDBACK_TO_EMAIL || 'feedback@purvaphalguni.com' }, async idempotencyKey => {
        const from = process.env.RESEND_FROM_EMAIL || 'notifications@notify.purvaphalguni.com';
        const to = process.env.FEEDBACK_TO_EMAIL || 'feedback@purvaphalguni.com';
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            from: `PurvaPhalguni Feedback <${from}>`, to: [to],
            subject: `New feedback: ${rating} · ${category}`,
            html: `<h2>New website feedback</h2><p><b>Rating:</b> ${escapeHtml(rating)}</p><p><b>Category:</b> ${escapeHtml(category)}</p><p><b>Name:</b> ${escapeHtml(name || 'Anonymous')}</p><p><b>Email:</b> ${escapeHtml(email || 'Not provided')}</p><p style="white-space:pre-wrap">${escapeHtml(comment)}</p><p>Submitted via PurvaPhalguni feedback form</p>`,
            ...(email ? { reply_to: email } : {})
          })
        });
        if (!response.ok) throw new Error(`Resend status ${response.status}`);
    });
    if (outcome === 'conflict' || outcome === 'uncertain') {
      res.status(409).json({ success: false, error: outcome === 'uncertain' ? 'Delivery could not be confirmed safely. Please contact support before resubmitting.' : 'This submission ID has already been used.' }); return;
    }
    if (outcome === 'busy') { res.setHeader('Retry-After', '30'); res.status(503).json({ success: false, error: 'Delivery is already being processed.' }); return; }
    res.status(201).json({ success: true });
  } catch {
    res.status(503).json({ success: false, error: 'Feedback is temporarily unavailable.' });
  }
});
