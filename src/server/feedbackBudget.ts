/** Bounded fixed-window budget; active entries are never evicted to make room. */
export class FeedbackBudget {
  private hits = new Map<string, { count: number; expires: number }>();
  private nextCleanup = 0;
  constructor(private capacity = 10000, private now = Date.now) {}
  consume(key: string): number {
    const now = this.now();
    const current = this.hits.get(key);
    if (current && current.expires > now) {
      if (current.count >= 5) return Math.max(1, Math.ceil((current.expires - now) / 1000));
      current.count++; return 0;
    }
    if (this.hits.size >= this.capacity) {
      if (now >= this.nextCleanup) {
        this.nextCleanup = now + 60000;
        for (const [id, entry] of this.hits) if (entry.expires <= now) this.hits.delete(id);
      }
      if (this.hits.size >= this.capacity) return 60;
    }
    this.hits.set(key, { count: 1, expires: now + 3600000 });
    return 0;
  }
}
