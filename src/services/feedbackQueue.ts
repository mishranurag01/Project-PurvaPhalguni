import { wakeRender } from './renderWake';

export interface FeedbackPayload { rating: string; category: string; comment: string; name: string; email: string; website: string }
export interface FeedbackRecord { id: string; created: number; status: 'pending' | 'delivered' | 'failed'; attempts: number; next: number; payload?: FeedbackPayload; error?: string }
export interface FeedbackStorage { all(): Promise<FeedbackRecord[]>; put(record: FeedbackRecord): Promise<void> }

export function feedbackStorage(): FeedbackStorage {
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('purvaphalguni-feedback', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('submissions', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Browser storage is unavailable. Your message has not been queued.'));
    request.onblocked = () => reject(new Error('Close other feedback tabs and try again.'));
  });
  async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('submissions', mode);
      let request: IDBRequest<T>;
      try { request = action(tx.objectStore('submissions')); }
      catch { tx.abort(); db.close(); reject(new Error('Feedback storage failed. Your message has not been queued; retain it and free browser storage before retrying.')); return; }
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = tx.onerror = () => { db.close(); reject(new Error('Feedback storage failed. Keep this page open and retain your message.')); };
    });
  }
  return {
    all: async () => {
      const records = await transaction('readonly', store => store.getAll());
      if (records.some(r => !r || typeof r.id !== 'string' || !Number.isFinite(r.created) || !Number.isFinite(r.next) || !Number.isFinite(r.attempts) || !['pending','delivered','failed'].includes(r.status) || (r.status === 'pending' && (!r.payload || typeof r.payload.comment !== 'string')))) {
        throw new Error('Saved feedback could not be read safely. It has not been deleted. Please contact support.');
      }
      return records as FeedbackRecord[];
    },
    put: async record => { await transaction('readwrite', store => store.put(record)); },
  };
}

export function feedbackBackoff(attempts: number) { return Math.min(3600000, 5000 * 2 ** Math.min(attempts - 1, 20)); }
export class FeedbackQueue {
  private active?: Promise<void>;
  constructor(private storage: FeedbackStorage, private changed: () => void, private fetcher: typeof fetch = fetch.bind(globalThis), private now = Date.now, private online = () => navigator.onLine, private wake = wakeRender) {}
  async enqueue(payload: FeedbackPayload) {
    const record: FeedbackRecord = { id: crypto.randomUUID(), created: this.now(), status: 'pending', attempts: 0, next: this.now(), payload };
    await this.storage.put(record); // Never clear the form or attempt delivery without a durable copy.
    return record;
  }
  drain() {
    if (this.active) return this.active;
    this.active = this.run().finally(() => { this.active = undefined; });
    return this.active;
  }
  private async run() {
    if (!this.online()) return;
    const records = await this.storage.all();
    for (const record of records.filter(r => r.status === 'pending' && r.next <= this.now())) {
      let retryAfter = 0;
      try {
        const base = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');
        const response = await this.fetcher(`${base}/api/feedback`, { method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...record.payload, submissionId: record.id }), signal: AbortSignal.timeout(12000) });
        const wait = response.headers.get('Retry-After');
        retryAfter = wait ? (/^\d+$/.test(wait) ? Number(wait) * 1000 : Math.max(0, Date.parse(wait) - this.now())) : 0;
        if (response.ok && (await response.json()).success === true) {
          record.status = 'delivered'; delete record.payload; delete record.error;
        } else if (response.status >= 400 && response.status < 500 && ![408,425,429].includes(response.status)) {
          record.status = 'failed';
          record.error = response.status === 409 ? 'Delivery could not be confirmed safely. Contact support before resubmitting.' : 'Delivery was rejected. Check your details or contact support.';
        } else throw new Error('retry');
      } catch {
        record.attempts++;
        record.next = this.now() + Math.max(feedbackBackoff(record.attempts), Number.isFinite(retryAfter) ? retryAfter : 0);
        void this.wake();
      }
      await this.storage.put(record);
      this.changed();
    }
  }
}
