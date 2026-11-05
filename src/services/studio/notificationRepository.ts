/** Admin-only notification read model; writes belong to the trusted booking backend. */
import { collection, onSnapshot, query, orderBy, limit, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { SharedFeed } from '../sharedFeed';
const feeds = new WeakMap<object, SharedFeed<{ items: StudioNotification[]; cached: boolean }>>();
export type StudioNotification = {
  id: string; kind: 'booking_requested' | 'booking_confirmed' | 'booking_cancelled' | 'payment_review' | 'payment_verified' | 'booking_rescheduled' | 'client_message' | 'payment_failed' | 'admin_alert';
  title: string; body: string; bookingId?: string; createdAt: string; readBy?: string[];
};
export function subscribeStudioNotifications(onData: (items: StudioNotification[]) => void, onError: (error: Error) => void, onCache?: (cached: boolean) => void): Unsubscribe {
  if (!auth.currentUser) throw new Error('Administrator sign-in required');
  let feed = feeds.get(auth.currentUser);
  if (!feed) {
    feed = new SharedFeed((onData, onError) => {
  return onSnapshot(query(collection(db, 'adminNotifications'), orderBy('createdAt', 'desc'), limit(100)),
    { includeMetadataChanges: true },
    snapshot => { onData({ cached: snapshot.metadata.fromCache, items: snapshot.docs.map(item => {
      const data = item.data();
      return { ...data, id: item.id, createdAt: typeof data.createdAt === 'string' ? data.createdAt : data.createdAt?.toDate?.().toISOString() || '' } as StudioNotification;
    }) }); },
    error => onError(error));
    });
    feeds.set(auth.currentUser, feed);
  }
  return feed.subscribe(value => { onCache?.(value.cached); onData(value.items); }, onError);
}
