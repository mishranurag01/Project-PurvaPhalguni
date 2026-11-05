/** Coalesce invalidations, retain changes arriving during a read, never poll. */
export function changeRefresh(
  read: () => Promise<void>,
  visible = () => document.visibilityState !== 'hidden',
  schedule = (callback: () => void, delay = 50) => setTimeout(callback, delay),
  cancel = (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
) {
  let active = true, running = false, dirty = false;
  let retryDelay = 2000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiters: (() => void)[] = [];
  const settle = () => { if (!running && timer === undefined) waiters.splice(0).forEach(resolve => resolve()); };
  const trigger = () => {
    dirty = true;
    if (!active || running || timer !== undefined || !visible()) return;
    timer = schedule(() => {
      timer = undefined;
      if (!active || !visible()) { settle(); return; }
      dirty = false;
      running = true;
      let failed = false;
      void read().then(() => { retryDelay = 2000; }).catch(() => { failed = true; }).finally(() => {
        running = false;
        if (active && failed) {
          dirty = true;
          timer = schedule(() => { timer = undefined; trigger(); }, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 60000);
        } else if (active && dirty) trigger();
        settle();
      });
    });
  };
  return { trigger, idle: () => new Promise<void>(resolve => { waiters.push(resolve); settle(); }),
    stop() { active = false; if (timer !== undefined) cancel(timer); timer = undefined; settle(); } };
}
