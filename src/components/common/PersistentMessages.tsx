import { useEffect, useRef, useState } from 'react';
import { loadMessageContacts, loadMessages, sendMessage, type MessageContact } from '../../services/studio/messaging';
import type { DirectMessage } from '../../types/practice';

export function PersistentMessages({ actorId, practitioner = false }: { actorId: string; practitioner?: boolean }) {
  const [contacts, setContacts] = useState<MessageContact[]>([]);
  const [peer, setPeer] = useState('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [reload, setReload] = useState(0);
  const locked = useRef(false);
  const draft = useRef<{ peer: string; text: string; id: string } | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    const version = ++generation.current;
    let active = true;
    setLoading(true); setError(''); setSent(false); setMessages([]);
    loadMessageContacts().then(async available => {
      if (!active || version !== generation.current) return;
      setContacts(available);
      const selected = available.some(item => item.id === peer) ? peer : (practitioner ? '' : available[0]?.id || '');
      if (selected !== peer) { setPeer(selected); return; }
      if (selected) {
        const records = await loadMessages(selected);
        if (active && version === generation.current) setMessages(records);
      }
    }).catch(cause => { if (active) { setContacts([]); setError(cause instanceof Error ? cause.message : 'Messages unavailable.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; generation.current++; };
  }, [actorId, peer, practitioner, reload]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (locked.current || loading || !peer || !contacts.some(contact => contact.id === peer) || !text.trim()) return;
    locked.current = true; setSending(true); setSent(false); setError('');
    const version = generation.current, content = text.trim();
    if (!draft.current || draft.current.peer !== peer || draft.current.text !== content)
      draft.current = { peer, text: content, id: crypto.randomUUID() };
    try {
      const message = await sendMessage(peer, draft.current.id, content);
      if (version !== generation.current) return;
      setMessages(previous => [...previous.filter(item => item.id !== message.id), message]);
      setText(''); setSent(true); draft.current = null;
    } catch (cause) {
      if (version === generation.current) setError(cause instanceof Error ? cause.message : 'Message was not confirmed saved. Please retry.');
    } finally { locked.current = false; setSending(false); }
  }
  return <section className="bg-white rounded-3xl border border-[#E8E2D8] p-6 sm:p-8 shadow-sm flex flex-col min-h-[520px]" aria-label="Private messages">
    <header className="pb-3 border-b border-[#E8E2D8] flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="text-lg font-serif font-bold text-[#0F172A]">{practitioner ? 'Client Dialogue Channel' : 'Private Practitioner Exchange'}</h3>
      <p className="text-xs text-[#64748B]">Private messages with your currently assigned {practitioner ? 'clients' : 'practitioner'}. Latest 100 messages.</p></div>
      {practitioner && <label className="text-xs">Conversation <select aria-label="Conversation" disabled={loading || sending} value={peer} onChange={event => { setPeer(event.target.value); setText(''); setSent(false); }} className="p-2 border rounded-lg">
        <option value="">Select a client</option>{contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
      </select></label>}
      <button type="button" disabled={loading || sending} onClick={() => setReload(value => value + 1)} className="text-xs underline">Refresh messages</button>
    </header>
    {loading && <p role="status" className="py-3 text-sm">Loading messages…</p>}
    {error && <p role="alert" className="py-3 text-sm text-red-700">{error}</p>}
    {!loading && !error && !contacts.length && <p className="py-6 text-sm">Messaging requires an active assigned {practitioner ? 'client' : 'practitioner'} and current client consent. No authorized conversation is available.</p>}
    {!loading && !error && peer && !messages.length && <p className="py-6 text-sm">No messages yet. Start your private conversation below.</p>}
    <div className="flex-1 max-h-[360px] overflow-y-auto p-4 space-y-3" aria-label="Message thread">
      {messages.map(message => <div key={message.id} className={`flex flex-col ${message.senderId === actorId ? 'items-end' : 'items-start'}`}>
        <p className={`max-w-md p-3.5 rounded-2xl text-xs whitespace-pre-wrap break-words ${message.senderId === actorId ? 'bg-[#0F172A] text-white' : 'bg-[#FAF8F5] text-[#0F172A]'}`}>{message.text}</p>
        <time className="text-[10px] text-[#64748B]" dateTime={message.timestamp}>{new Date(message.timestamp).toLocaleString()}</time>
      </div>)}
    </div>
    {(sending || sent) && <p role="status" className="text-xs py-2">{sending ? 'Sending…' : 'Message saved and sent.'}</p>}
    <form onSubmit={submit} className="pt-3 border-t border-[#E8E2D8] flex gap-2">
      <input aria-label="Message" maxLength={3000} disabled={loading || sending || !peer || !contacts.length} value={text} onChange={event => { setText(event.target.value); setSent(false); }} placeholder="Write a private message…" className="flex-1 min-w-0 p-2.5 rounded-xl border border-[#E8E2D8] text-xs" />
      <button type="submit" disabled={loading || sending || !peer || !contacts.length || !text.trim()} className="px-4 py-2 bg-[#0F172A] text-white rounded-xl text-xs disabled:opacity-50">{sending ? 'Sending…' : 'Send'}</button>
    </form>
  </section>;
}
