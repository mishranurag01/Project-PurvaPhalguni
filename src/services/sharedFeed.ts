/** Ref-counted live feed. Values exist only while an authorized view subscribes. */
export class SharedFeed<T> {
  private listeners = new Set<{ data: (value: T) => void; error: (error: Error) => void }>();
  private stop?: () => void;
  private latest?: T;
  private failure?: Error;
  constructor(private start: (data: (value: T) => void, error: (error: Error) => void) => () => void) {}
  subscribe(data: (value: T) => void, error: (error: Error) => void) {
    const listener = { data, error };
    this.listeners.add(listener);
    if (this.latest !== undefined) data(structuredClone(this.latest));
    if (this.failure) error(this.failure);
    if (!this.stop) this.stop = this.start(value => {
      this.failure = undefined; this.latest = value;
      this.listeners.forEach(item => item.data(structuredClone(value)));
    }, failure => {
      this.latest = undefined; this.failure = failure;
      this.listeners.forEach(item => item.error(failure));
    });
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) { this.stop?.(); this.stop = undefined; this.latest = undefined; this.failure = undefined; }
    };
  }
}
