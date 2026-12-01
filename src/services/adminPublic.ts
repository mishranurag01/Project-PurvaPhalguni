import { doc, onSnapshot } from 'firebase/firestore';
import { db, hasFirebaseApiKey } from './firebase';
import { publicAdminProjection } from '../shared/publicProjection';
import { PracticeStore } from './store';
import { subscribePublicReadModel } from './publicSubscription';
/** Field-allowlisted trusted publications only. No API polling or private listeners. */
export function subscribeAdminPublic(onError?: (error: Error) => void) {
  if (!hasFirebaseApiKey) return () => {};
  let active = true;
  let connected = PracticeStore.hasAdministrationConnection;
  const latest = new Map<string, unknown>();
  const stopStore = PracticeStore.subscribe(() => {
    const next = PracticeStore.hasAdministrationConnection;
    if (connected && !next) queueMicrotask(() => {
      if (active && !PracticeStore.hasAdministrationConnection)
        latest.forEach((value, key) => PracticeStore.hydrateAdministration(key, value));
    });
    connected = next;
  });
  const stopModel = subscribePublicReadModel({
    listen: (key, next, error) => onSnapshot(doc(db, 'publicAdministration', key), snapshot => {
      const data = snapshot.data();
      if (data?.schemaVersion === 1 && data.value !== undefined) {
        try { next(publicAdminProjection(key, data.value)); } catch { error(); }
      }
      else if (!snapshot.metadata.fromCache) next(undefined, true);
    }, () => error()),
    apply: (key, value) => {
      latest.set(key, structuredClone(value));
      if (!PracticeStore.hasAdministrationConnection) PracticeStore.hydrateAdministration(key, value);
    },
    fallback: async () => {
      try {
        const response = await fetch('/api/administration-public?resources=settings,reviews', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!response.ok) return {};
        return await response.json();
      } catch (error) { onError?.(error as Error); return {}; }
    },
  }, undefined, ['settings','reviews']);
  return () => { active = false; stopStore(); stopModel(); };
}
