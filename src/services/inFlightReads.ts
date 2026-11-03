/** Concurrent reads only: no TTL cache and no cached authorization decisions. */
export class InFlightReads {
  private reads = new Map<string, Promise<unknown>>();
  run<T>(key: string, read: () => Promise<T>): Promise<T> {
    let pending = this.reads.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = read().finally(() => { if (this.reads.get(key) === pending) this.reads.delete(key); });
      this.reads.set(key, pending);
    }
    return pending.then(value => structuredClone(value));
  }
}
