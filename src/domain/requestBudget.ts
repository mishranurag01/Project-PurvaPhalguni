export const DEFAULT_API_LIMITS = {
  ip: 600,
  read: 240,
  write: 120,
  public: 600,
} as const;
export type ApiLimits = Record<keyof typeof DEFAULT_API_LIMITS, number>;
/** Bounded, per-process fixed windows. A shared network limit is still needed across replicas. */
export class ApiRequestBudget {
  private buckets = new Map<string, { count: number; expires: number }>();
  constructor(
    readonly limits: ApiLimits = { ...DEFAULT_API_LIMITS },
    private now = Date.now,
    private capacity = 5000,
  ) {
    if (
      Object.values(limits).some(
        (limit) => !Number.isSafeInteger(limit) || limit < 1,
      )
    )
      throw new Error("Invalid API request budget.");
  }
  consume(kind: keyof ApiLimits, identity: string): number {
    const now = this.now();
    const key = kind + ":" + identity;
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.expires <= now) {
      if (this.buckets.size >= this.capacity) {
        for (const [id, entry] of this.buckets)
          if (entry.expires <= now) this.buckets.delete(id);
        if (!this.buckets.has(key) && this.buckets.size >= this.capacity)
          return 60;
      }
      bucket = { count: 0, expires: now + 60000 };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= this.limits[kind])
      return Math.max(1, Math.ceil((bucket.expires - now) / 1000));
    bucket.count++;
    return 0;
  }
}
