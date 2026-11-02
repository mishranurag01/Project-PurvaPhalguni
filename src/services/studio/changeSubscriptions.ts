import { collection, doc, documentId, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { changeRefresh } from '../changeRefresh';
import { isAdminResource, type AdminResource } from '../../shared/adminResources';

export function watchStudioSignal(path: string, read: () => Promise<void>) {
  const refresh = changeRefresh(read);
  const foreground = () => refresh.trigger();
  const stop = onSnapshot(doc(db, path), snapshot => {
    if (!snapshot.metadata.fromCache) refresh.trigger();
  }, foreground);
  for (const event of ['focus', 'online']) window.addEventListener(event, foreground);
  document.addEventListener('visibilitychange', foreground);
  refresh.trigger();
  return () => {
    stop(); refresh.stop();
    for (const event of ['focus', 'online']) window.removeEventListener(event, foreground);
    document.removeEventListener('visibilitychange', foreground);
  };
}

export function watchAdministrationChanges(changed: (keys: AdminResource[], userIds?: string[]) => void) {
  const pending = new Set<AdminResource>();
  const users = new Set<string>();
  let fullUsers = false;
  const refresh = changeRefresh(async () => {
    const keys = [...pending]; pending.clear();
    if (keys.length) changed(keys, fullUsers ? undefined : [...users]);
    users.clear(); fullUsers = false;
  });
  const mark = (keys: AdminResource[]) => { keys.forEach(key => pending.add(key)); refresh.trigger(); };
  let previous: Record<string, unknown> = {};
  let usersReady = false;
  let stopUsers = () => {};
  const stopSignals = onSnapshot(doc(db, 'administrationSignals/current'), snapshot => {
    if (snapshot.metadata.fromCache) return;
    const next = snapshot.data() || {};
    // Never download raw profiles until the trusted backfill has verified the
    // native-Auth schema contains no legacy credential fields.
    if (next.profileFeedReady === true && !usersReady) {
      usersReady = true;
      stopUsers = subscribeUsers();
    } else if (next.profileFeedReady !== true && usersReady) {
      usersReady = false; stopUsers(); stopUsers = () => {};
      fullUsers = true; mark(['users']);
    }
    mark(Object.keys(next).filter(key => (key !== 'users' || !usersReady) && isAdminResource(key) && next[key] !== previous[key]) as AdminResource[]);
    previous = next;
  }, () => mark(['settings', 'services', 'reviews']));
  // Profiles can also change through rule-validated self-registration/consent.
  // A bounded listener catches those changes without requiring a browser to write signals.
  function subscribeUsers() { return onSnapshot(query(collection(db, 'users'), orderBy(documentId()), limit(1001)), snapshot => {
    if (!snapshot.metadata.fromCache) {
      const ids = snapshot.docChanges().map(change => change.doc.id);
      if (snapshot.size > 1000 || snapshot.docs.some(item => !/^[a-zA-Z0-9_-]{1,128}$/.test(item.id))) fullUsers = true;
      ids.forEach(id => users.add(id));
      if (ids.length || fullUsers) mark(['users']);
    }
  }, () => { fullUsers = true; mark(['users']); }); }
  const foreground = () => refresh.trigger();
  document.addEventListener('visibilitychange', foreground);
  return () => { stopSignals(); stopUsers(); refresh.stop(); document.removeEventListener('visibilitychange', foreground); };
}
