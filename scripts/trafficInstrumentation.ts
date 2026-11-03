/** Emulator benchmark only. Counters contain no paths, values, identities or tokens. */
import { requireStudioEmulators } from './studioEmulatorGuard';
import type { Firestore } from 'firebase-admin/firestore';
export interface DatabaseCounters { reads: number; writes: number; transactionAttempts: number }
export function instrumentFirestore(db: Firestore, counters: DatabaseCounters): Firestore {
  requireStudioEmulators();
  const projectId = (db as unknown as { projectId?: string }).projectId;
  if (!projectId?.startsWith('demo-')) throw new Error('Traffic instrumentation requires a disposable demo database.');
  const originals = new WeakMap<object, any>();
  const unwrap = (value: any) => value && typeof value === 'object' ? originals.get(value) || value : value;
  const count = (snapshot: any) => {
    counters.reads += Array.isArray(snapshot.docs) ? Math.max(1, snapshot.docs.length) : 1;
    return snapshot;
  };
  const wrap = (target: any): any => {
    const proxy = new Proxy(target, { get(object, property) {
      const value = Reflect.get(object, property, object);
      if (typeof value !== 'function') return value;
      if (property === 'runTransaction') return async (callback: any, options: any) => {
        let scheduled = 0;
        const result = await object.runTransaction(async (tx: any) => {
          counters.transactionAttempts++; scheduled = 0;
          const tracked = new Proxy(tx, { get(transaction, method) {
            const fn = Reflect.get(transaction, method, transaction);
            if (typeof fn !== 'function') return fn;
            if (method === 'get') return async (ref: any) => count(await fn.call(transaction, unwrap(ref)));
            if (method === 'getAll') return async (...refs: any[]) => {
              const docs = await fn.apply(transaction, refs.map(unwrap)); docs.forEach(count); return docs;
            };
            if (['set', 'create', 'update', 'delete'].includes(String(method))) return (...args: any[]) => {
              scheduled++; fn.apply(transaction, args.map(unwrap)); return tracked;
            };
            return fn.bind(transaction);
          } });
          return callback(tracked);
        }, options);
        counters.writes += scheduled; // Only the successfully committed attempt.
        return result;
      };
      if (property === 'get') return async (...args: any[]) => count(await value.apply(object, args.map(unwrap)));
      if (property === 'getAll') return async (...args: any[]) => {
        const docs = await value.apply(object, args.map(unwrap)); docs.forEach(count); return docs;
      };
      if (['set', 'create', 'update', 'delete'].includes(String(property))) return async (...args: any[]) => {
        const result = await value.apply(object, args.map(unwrap)); counters.writes++; return result;
      };
      if (['doc', 'collection', 'where', 'orderBy', 'limit', 'startAfter'].includes(String(property)))
        return (...args: any[]) => wrap(value.apply(object, args.map(unwrap)));
      return value.bind(object);
    } });
    originals.set(proxy, target);
    return proxy;
  };
  return wrap(db);
}
