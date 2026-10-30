/** Firestore-backed read model. Booking writes must go through a trusted server. */
import { collection, onSnapshot, query, orderBy, limit, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { BookingSession } from '../../types/practice';

export type BookingFeed = { bookings: BookingSession[]; source: 'firestore' };
export function subscribeAdminBookings(onData: (feed: BookingFeed) => void, onError: (error: Error) => void): Unsubscribe {
  if (!auth.currentUser) throw new Error('Administrator sign-in required');
  // Firestore rules authorize admins via /admins/{uid}. Client-side role claims are never trusted.
  return onSnapshot(query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(100)),
    snapshot => onData({ bookings: snapshot.docs.map(item => ({ ...item.data(), id: item.id } as BookingSession)), source: 'firestore' }),
    error => onError(error));
}
/** No direct browser create/update/delete methods are intentionally exported. */
