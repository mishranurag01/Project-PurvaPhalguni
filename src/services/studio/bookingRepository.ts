/** Firestore-backed read model. Booking writes must go through a trusted server. */
import { collection, onSnapshot, query, orderBy, limit, where, getDocFromServer, getDocsFromServer, doc, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { bookingFromRecord } from './bookingModel';
import type { BookingSession } from '../../types/practice';
import { SharedFeed } from '../sharedFeed';
const adminFeeds = new WeakMap<object, SharedFeed<BookingFeed>>();

export type BookingFeed = { bookings: BookingSession[]; source: 'firestore'; cached: boolean };
export function subscribeAdminBookings(onData: (feed: BookingFeed) => void, onError: (error: Error) => void): Unsubscribe {
  if (!auth.currentUser) throw new Error('Administrator sign-in required');
  let feed = adminFeeds.get(auth.currentUser);
  if (!feed) {
    feed = new SharedFeed<BookingFeed>((onData, onError) => {
  // Firestore rules authorize admins via /admins/{uid}. Client-side role claims are never trusted.
  return onSnapshot(query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(100)),
    { includeMetadataChanges: true },
    snapshot => {
      try { onData({ cached: snapshot.metadata.fromCache, bookings: snapshot.docs.map(item => bookingFromRecord(item.id, item.data())), source: 'firestore' }); }
      catch (error) { onError(error instanceof Error ? error : new Error('Booking schema requires review.')); }
    },
    error => onError(error));
    });
    adminFeeds.set(auth.currentUser, feed);
  }
  return feed.subscribe(onData, onError);
}
/** No direct browser create/update/delete methods are intentionally exported. */

export async function loadAdminBooking(id: string): Promise<BookingSession> {
  if (!auth.currentUser || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Invalid booking reference.');
  const snapshot = await getDocFromServer(doc(db, 'bookings', id));
  if (!snapshot.exists()) throw new Error('The referenced booking is unavailable.');
  return bookingFromRecord(snapshot.id, snapshot.data());
}
export function subscribeClientBookings(uid: string, onData: (feed: BookingFeed) => void, onError: (error: Error) => void): Unsubscribe {
  if (auth.currentUser?.uid !== uid) throw new Error('Client sign-in required.');
  return onSnapshot(query(collection(db, 'bookings'), where('clientId', '==', uid)), { includeMetadataChanges: true }, snapshot => {
    try { onData({ source: 'firestore', cached: snapshot.metadata.fromCache,
      bookings: snapshot.docs.map(item => bookingFromRecord(item.id, item.data())).sort((a,b) => b.createdAt.localeCompare(a.createdAt)) }); }
    catch (error) { onError(error instanceof Error ? error : new Error('Booking schema requires review.')); }
  }, onError);
}
export async function refreshClientBookings(uid: string): Promise<BookingSession[]> {
  if (auth.currentUser?.uid !== uid) throw new Error('Client sign-in required.');
  const snapshot = await getDocsFromServer(query(collection(db, 'bookings'), where('clientId', '==', uid)));
  return snapshot.docs.map(item => bookingFromRecord(item.id, item.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
