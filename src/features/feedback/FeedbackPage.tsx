import { appHref } from '../../shared/appNavigation';
import { useState, type FormEvent } from 'react';
import { ArrowLeft, Send, CheckCircle2 } from 'lucide-react';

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
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;
    if (!rating || comment.trim().length < 10) {
      setError('Choose a rating and write at least 10 characters.');
      return;
    }
    setError('');
    setStatus('sending');
    try {
      const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const response = await fetch(`${base}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, category, comment: comment.trim(), name: name.trim(), email: email.trim(), website }),
      });
      if (response.status === 503 || response.status === 502 || response.status === 504) throw new Error('503 — The Observatory Is Resting. Feedback delivery is temporarily unavailable; your message is preserved. Please retry shortly.');
      if (!response.ok) throw new Error('Submission unavailable. Please try again later.');
      setStatus('sent');
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith('503 —') ? cause.message : 'We could not submit your feedback. Please check your connection and try again.');
      setStatus('error');
    }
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
        {status === 'sent' ? (
          <div role="status" className="mt-12 rounded-3xl border border-[#c6a66b55] bg-[#121827] p-10 text-center">
            <CheckCircle2 className="mx-auto mb-4 text-[#c6a66b]" size={40}/>
            <h2 className="font-serif text-3xl">Thank you for sharing.</h2>
            <p className="mt-3 text-[#adb5c4]">Your feedback has been received.</p>
            <a href={appHref('/')} className="mt-8 inline-block rounded-full border border-[#c6a66b] px-6 py-3 text-sm">Return home</a>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-12 space-y-8 rounded-3xl border border-[#c6a66b44] bg-[#101522] p-6 shadow-2xl sm:p-10">
            <fieldset>
              <legend className="mb-5 text-lg font-medium">How was your experience? <span className="text-[#c6a66b]">*</span></legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {ratings.map(item => <label key={item.value} className={`cursor-pointer rounded-2xl border p-4 text-center transition-colors ${rating === item.value ? 'border-[#d9b778] bg-[#c6a66b22]' : 'border-white/15 hover:border-[#c6a66b88]'}`}>
                  <input type="radio" name="rating" value={item.value} checked={rating === item.value} onChange={() => setRating(item.value)} className="sr-only peer" required/>
                  <span className="block text-3xl" aria-hidden="true">{item.emoji}</span><span className="mt-2 block text-sm">{item.label}</span>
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
            <button type="submit" disabled={status === 'sending'} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#c6a66b] px-6 py-4 font-semibold text-[#080a0f] transition hover:bg-[#e3c58f] disabled:opacity-60"><Send size={17}/>{status === 'sending' ? 'Sending…' : 'Send Feedback'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
