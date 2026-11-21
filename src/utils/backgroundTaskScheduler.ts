export interface BackgroundTaskHost {
  scheduler?: {
    postTask?: <T>(callback: () => T | Promise<T>, options: { priority: 'background' }) => Promise<T>;
  };
  setTimeout(callback: () => void, delay: number): number;
  clearTimeout(handle: number): void;
}

/**
 * Starts non-critical work at background priority where supported. The next-task
 * fallback preserves support without a polyfill and cannot starve indefinitely.
 */
export function scheduleBackgroundTask(
  task: (isCancelled: () => boolean) => void | Promise<void>,
  host: BackgroundTaskHost = window
): () => void {
  let cancelled = false;
  const run = async () => {
    if (!cancelled) await task(() => cancelled);
  };

  if (host.scheduler?.postTask) {
    void host.scheduler.postTask(run, { priority: 'background' }).catch(() => undefined);
    return () => { cancelled = true; };
  }

  const handle = host.setTimeout(() => { void run().catch(() => undefined); }, 0);
  return () => {
    cancelled = true;
    host.clearTimeout(handle);
  };
}
