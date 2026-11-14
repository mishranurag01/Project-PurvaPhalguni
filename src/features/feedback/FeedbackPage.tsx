import { appHref } from '../../shared/appNavigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { feedbackStorage, FeedbackQueue, type FeedbackRecord } from '../../services/feedbackQueue';
import { wakeRender } from '../../services/renderWake';
import './feedbackDelivery.css';
import { ArrowLeft, Send } from 'lucide-react';

const ratings = [
  { value: 'bad', emoji: '😞', label: 'Bad' },
  { value: 'okay', emoji: '😐', label: 'Okay' },
  { value: 'good', emoji: '😊', label: 'Good' },
  { value: 'amazing', emoji: '😍', label: 'Amazing' },
] as const;
const categories = ['Website experience', 'Astrology', 'Cartomancy', 'Suggestions', 'Other'];

export default function FeedbackPage() {
  const [rating, setRating] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [status, setStatus] = useState<'idle' | 'sending'>('idle');
  const [error, setError] = useState('');
  const [records, setRecords] = useState<FeedbackRecord[]>([]);
  const [showForm, setShowForm] = useState(true);
  const [ready, setReady] = useState(false);
  const queue = useRef<FeedbackQueue | null>(null);
  const submitting = useRef(false);
  const latest = [...records].sort((a,b) => b.created - a.created)[0];

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const storage = feedbackStorage();
    async function refresh() {
      const saved = await storage.all();
      if (stopped) return;
      setRecords(saved);
      clearTimeout(timer);
      const pending = saved.filter(r => r.status === 'pending');
      if (pending.length && navigator.onLine) {
        const delay = Math.max(1000, Math.min(...pending.map(r => r.next)) - Date.now());
        timer = setTimeout(run, Math.min(delay, 2147483647));
      }
    }
    const worker = new FeedbackQueue(storage, () => { void refresh().catch(fail); });
    queue.current = worker;
    function fail(cause: unknown) {
      if (!stopped) setError(cause instanceof Error ? cause.message : 'Feedback storage is unavailable. Your message has not been discarded.');
    }
    async function run() {
      try { await worker.drain(); await refresh(); } catch (cause) { fail(cause); }
    }
    async function initialize() {
      try {
        const saved = await storage.all();
        if (!stopped) { setRecords(saved); setShowForm(!saved.length); setReady(true); }
        await run();
      } catch (cause) { fail(cause); }
    }
    void wakeRender();
    void initialize();
    window.addEventListener('online', run);
    window.addEventListener('focus', run);
    return () => { stopped = true; clearTimeout(timer); window.removeEventListener('online', run); window.removeEventListener('focus', run); queue.current = null; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !queue.current) return;
    if (!rating || comment.trim().length < 10) { setError('Choose a rating and write at least 10 characters.'); return; }
    submitting.current = true;
    setError(''); setStatus('sending');
    void wakeRender();
    try {
      await queue.current.enqueue({ rating, category, comment: comment.trim(), name: name.trim(), email: email.trim(), website });
      await queue.current.drain();
      setRecords(await feedbackStorage().all());
      setShowForm(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Browser storage failed. Keep your message and try again.');
    } finally { submitting.current = false; setStatus('idle'); }
  }
  function another() {
    setRating(''); setCategory(categories[0]); setComment(''); setName(''); setEmail(''); setWebsite(''); setError(''); setShowForm(true);
  }

  return (
    <main className="min-h-screen bg-[#070a12] px-5 py-10 text-[#f1e9d8] sm:py-16">
      <div className="mx-auto max-w-2xl">
        <a href={appHref('/about')} className="inline-flex items-center gap-2 text-sm text-[#c6a66b] hover:text-white"><ArrowLeft size={17}/> Back to About</a>
        <div className="mt-12 text-center">
          <p className="text-xs uppercase tracking-[.3em] text-[#c6a66b]">PurvaPhalguni · Your voice matters</p>
          <h1 className="mt-5 font-serif text-5xl sm:text-6xl">Share your experience</h1>
          <p className="mt-5 text-[#adb5c4]">Your feedback helps us shape a more thoughtful experience.</p>
        </div>
        {!showForm && latest ? (
          <section className="mt-12 rounded-3xl border border-[#c6a66b55] bg-[#121827] p-8 text-center" aria-label="Feedback delivery status">
            <div key={latest.id + latest.status} className="feedback-mark" aria-hidden="true">
              <svg viewBox="0 0 80 80"><circle className="feedback-ring" cx="40" cy="40" r="33"/>{latest.status !== 'failed' && <path className="feedback-tick" d="M20 41l10 10 23-25"/>}{latest.status === 'delivered' && <path className="feedback-tick" d="M37 46l7 7 23-25"/>}</svg>
            </div>
            <div role="status" aria-live="polite" aria-atomic="true">
              <h2 className="font-serif text-3xl">{latest.status === 'delivered' ? 'Sent ✓✓' : latest.status === 'failed' ? 'Delivery needs attention' : 'Pending ✓'}</h2>
              <p className="mt-4 text-[#adb5c4]">{latest.status === 'delivered' ? 'Your message has been sent. Thank you for your feedback!' : latest.status === 'failed' ? latest.error : 'Your message is being processed. You can return here later to check whether it has been sent.'}</p>
            </div>
            {latest.status === 'pending' && <p className="mt-4 text-xs text-[#adb5c4]">Saved in this browser. Delivery resumes here when you are online; closing your browser pauses retries.</p>}
            {error && <p role="alert" className="mt-4 text-[#ffb4a8]">{error}</p>}
            <button type="button" onClick={another} className="mt-8 text-sm text-[#c6a66b] underline underline-offset-4">Want to send another feedback? Click here.</button>
          </section>
        ) : (
          <form onSubmit={submit} className="mt-12 space-y-8 rounded-3xl border border-[#c6a66b44] bg-[#101522] p-6 shadow-2xl sm:p-10">
            <fieldset>
              <legend className="mb-5 text-lg font-medium">How was your experience? <span className="text-[#c6a66b]">*</span></legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {ratings.map(item => <label key={item.value} className={`cursor-pointer rounded-2xl border p-4 text-center transition-colors ${rating === item.value ? 'border-[#d9b778] bg-[#c6a66b22]' : 'border-white/15 hover:border-[#c6a66b88]'}`}>
                  <input type="radio" name="rating" value={item.value} checked={rating === item.value} onChange={() => setRating(item.value)} className="sr-only peer" required/>
                  <span className="block text-3xl peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#c6a66b]" aria-hidden="true">{item.emoji}</span><span className="mt-2 block text-sm">{item.label}</span>
                </label>)}
              </div>
            </fieldset>
            <label className="block text-sm">What is this about?
              <select value={category} onChange={e => setCategory(e.target.value)} className="mt-2 w-full rounded-xl border border-white/20 bg-[#1b2333] p-3 text-white">{categories.map(c => <option key={c}>{c}</option>)}</select>
            </label>
            <label className="block text-sm">Tell us more <span className="text-[#c6a66b]">*</span>
              <textarea required minLength={10} maxLength={2000} rows={5} value={comment} onChange={e => setComment(e.target.value)} placeholder="What worked well? What could be better?" className="mt-2 w-full resize-y rounded-xl border border-white/20 bg-[#1b2333] p-3 text-white placeholder:text-[#8790a2]"/>
            </label>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm">Name (optional)<input maxLength={100} value={name} onChange={e => setName(e.target.value)} className="mt-2 w-full rounded-xl border border-white/20 bg-[#1b2333] p-3 text-white"/></label>
              <label className="block text-sm">Email (optional)<input type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/20 bg-[#1b2333] p-3 text-white"/></label>
            </div>
            <div aria-hidden="true" className="absolute -left-[9999px]"><label>Leave empty<input tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)}/></label></div>
            <p className="text-xs leading-relaxed text-[#a6afbf]">We use your feedback to improve PurvaPhalguni. Your name and email are optional; please avoid including sensitive medical or personal information.</p>
            {error && <p role="alert" className="text-sm text-[#ffb4a8]">{error}</p>}
            <button type="submit" disabled={!ready || status === 'sending'} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#c6a66b] px-6 py-4 font-semibold text-[#080a0f] transition hover:bg-[#e3c58f] disabled:opacity-60"><Send size={17}/>{status === 'sending' ? 'Sending…' : 'Send Feedback'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
