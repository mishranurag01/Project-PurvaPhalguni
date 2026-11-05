import {
  ADMIN_RESOURCES,
  isAdminResource,
  type AdminResource,
  type AdminState,
  type ResourceRecord,
} from "../shared/adminResources";
import { browserValueVersion } from '../shared/canonicalValue';
/** Shared, transport-independent coordinator. Serial writes + revision checks prevent lost updates. */
export class AdminSync {
  private state: AdminState;
  private queue: Array<{
    key: AdminResource;
    value: any;
    expectedVersion?: string;
  }> = [];
  private recovery: Array<{
    key: AdminResource;
    value: unknown;
    expectedVersion?: string;
  }> = [];
  /** Private session memory only. Failed drafts remain reviewable until workspace closes. */
  getRecoveryDrafts() {
    return structuredClone(this.recovery);
  }
  private running = false;
  private stopped = false;
  private failure: Error | null = null;
  private waiters: Array<{
    resolve: () => void;
    reject: (error: Error) => void;
  }> = [];
  generation = 0;
  getVersion(key: string): string | undefined {
    return isAdminResource(key) ? this.state[key].version : undefined;
  }
  whenIdle(): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    if (!this.pending) return Promise.resolve();
    return new Promise((resolve, reject) =>
      this.waiters.push({ resolve, reject }),
    );
  }
  constructor(
    initial: AdminState,
    private transport: (
      key: AdminResource,
      record: ResourceRecord,
    ) => Promise<ResourceRecord>,
    private apply: (key: AdminResource, value: any) => void,
    private status: (message: string, failed: boolean) => void,
  ) {
    this.state = structuredClone(initial);
    for (const key of ADMIN_RESOURCES)
      apply(key, structuredClone(initial[key].value));
  }
  get pending() {
    return this.running || this.queue.length > 0;
  }
  write(key: string, value: any, expectedVersion?: string) {
    if (!isAdminResource(key)) return;
    if (this.stopped)
      throw new Error(
        "Administration session closed. Reload to verify access.",
      );
    this.generation++;
    this.queue.push({
      key,
      value: JSON.parse(JSON.stringify(value)),
      expectedVersion,
    });
    this.status("Saving changes centrally…", false);
    void this.drain();
  }
  refresh(next: Partial<AdminState>) {
    if (this.pending || this.stopped) return;
    for (const key of ADMIN_RESOURCES)
      if (next[key]) {
        if (next[key]!.version !== this.state[key].version)
          this.apply(key, structuredClone(next[key]!.value));
        this.state[key] = structuredClone(next[key]!);
      }
  }
  async patchUsers(changes: { id: string; value: any | null }[], generation: number) {
    if (this.pending || this.stopped || generation !== this.generation) return false;
    const users = new Map<string, any>(this.state.users.value.map((user: any) => [user.id, user]));
    changes.forEach(change => { if (change.value === null) users.delete(change.id); else users.set(change.id, change.value); });
    const value = [...users.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    if (value.length > 1000) throw new Error('User roster requires pagination before editing.');
    const version = await browserValueVersion(value);
    if (this.pending || this.stopped || generation !== this.generation) return false;
    this.refresh({ users: { value, version } });
    return true;
  }
  stop() {
    this.stopped = true;
    this.queue = [];
    this.recovery = [];
    this.failure = new Error("Administration session closed.");
    this.waiters.splice(0).forEach((w) => w.reject(this.failure!));
  }
  private async drain() {
    if (this.running || this.stopped) return;
    this.running = true;
    let current: (typeof this.queue)[number] | undefined;
    try {
      while (this.queue.length && !this.stopped) {
        const item = this.queue.shift()!;
        current = item;
        const saved = await this.transport(item.key, {
          value: item.value,
          version: item.expectedVersion ?? this.state[item.key].version,
        });
        if (this.stopped) return;
        this.state[item.key] = structuredClone(saved);
        if (!this.queue.some((pending) => pending.key === item.key))
          this.apply(item.key, structuredClone(saved.value));
        current = undefined;
      }
      if (!this.stopped) this.status("All changes saved centrally.", false);
    } catch (error) {
      if (this.stopped) return;
      this.failure =
        error instanceof Error ? error : new Error("Central save failed.");
      this.stopped = true;
      this.recovery = structuredClone([
        ...(current ? [current] : []),
        ...this.queue,
      ]);
      this.queue = [];
      for (const key of ADMIN_RESOURCES)
        this.apply(key, structuredClone(this.state[key].value));
      this.status(
        (error instanceof Error ? error.message : "Central save failed.") +
          " Unsaved changes were discarded from the live view and retained for recovery in this session. Review recovery drafts before reloading.",
        true,
      );
    } finally {
      this.running = false;
      this.waiters
        .splice(0)
        .forEach((w) => (this.failure ? w.reject(this.failure) : w.resolve()));
    }
  }
}
