import { auth } from '../firebase';
import type { DirectMessage } from '../../types/practice';
export type MessageContact = { id: string; name: string };
async function messagingRequest(path: string, body?: { id: string; text: string }) {
  if (!auth.currentUser) throw new Error('Sign in to use private messaging.');
  const token = await auth.currentUser.getIdToken();
  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  const response = await fetch(`${base}/api/messages${path}`, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Messages could not be loaded or saved. Please retry.');
  return data;
}
export async function loadMessageContacts(): Promise<MessageContact[]> { return (await messagingRequest('')).contacts; }
export async function loadMessages(peerId: string): Promise<DirectMessage[]> { return (await messagingRequest('/' + encodeURIComponent(peerId))).messages; }
export async function sendMessage(peerId: string, id: string, text: string): Promise<DirectMessage> { return (await messagingRequest('/' + encodeURIComponent(peerId), { id, text })).message; }
