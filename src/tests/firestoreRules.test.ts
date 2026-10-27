import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const clientProfile = {
  id: 'client1',
  email: 'client1@example.test',
  name: 'Test Client',
  role: 'client',
};

const booking = {
  id: 'booking1',
  clientId: 'client1',
  affiliateId: 'affiliate1',
  serviceId: 'service1',
  status: 'confirmed',
  amount: 100,
};

const summary = {
  id: 'summary1',
  bookingId: 'booking1',
  clientId: 'client1',
  authorId: 'affiliate1',
  title: 'Test Summary',
  coreAstrologicalFocus: 'Test focus',
  isSharedWithClient: true,
};

const privateSummary = {
  ...summary,
  id: 'summaryPrivate',
  isSharedWithClient: false,
};

const note = {
  id: 'note1',
  clientId: 'client1',
  authorId: 'affiliate1',
  text: 'Private practitioner note',
  isPrivate: true,
  category: 'General',
};

const message = {
  id: 'message1',
  senderId: 'client1',
  recipientId: 'affiliate1',
  text: 'Test message',
  timestamp: '2026-01-01T00:00:00Z',
  isRead: false,
};

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-purvaphalguni',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await Promise.all([
      setDoc(doc(db, 'users/client1'), clientProfile),
      setDoc(doc(db, 'users/client2'), {
        id: 'client2',
        email: 'client2@example.test',
        name: 'Other Client',
        role: 'client',
      }),
      setDoc(doc(db, 'users/affiliate1'), {
        id: 'affiliate1',
        email: 'affiliate1@example.test',
        name: 'Test Affiliate',
        role: 'affiliate',
      }),
      setDoc(doc(db, 'users/admin1'), {
        id: 'admin1',
        email: 'admin1@example.test',
        name: 'Test Admin',
        role: 'admin',
      }),
      setDoc(doc(db, 'admins/admin1'), { enabled: true }),
      setDoc(doc(db, 'bookings/booking1'), booking),
      setDoc(doc(db, 'readingSummaries/summary1'), summary),
      setDoc(doc(db, 'readingSummaries/summaryPrivate'), privateSummary),
      setDoc(doc(db, 'practitionerNotes/note1'), note),
      setDoc(doc(db, 'messages/message1'), message),
    ]);
  });
});

after(async () => {
  await testEnv.cleanup();
});

function dbFor(uid?: string) {
  return uid
    ? testEnv.authenticatedContext(uid).firestore()
    : testEnv.unauthenticatedContext().firestore();
}

// USERS

test('Unauthenticated users cannot read profiles', async () => {
  await assertFails(getDoc(doc(dbFor(), 'users/client1')));
});

test('Clients can read their own profile', async () => {
  await assertSucceeds(getDoc(doc(dbFor('client1'), 'users/client1')));
});

test('Clients cannot read another client profile', async () => {
  await assertFails(getDoc(doc(dbFor('client1'), 'users/client2')));
});

test('Clients cannot create an administrator profile', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'users/attacker'), {
      id: 'client1',
      email: 'attacker@example.test',
      name: 'Attacker',
      role: 'admin',
    }),
  );
});

test('Clients can update their own permitted profile fields', async () => {
  await assertSucceeds(
    updateDoc(doc(dbFor('client1'), 'users/client1'), {
      name: 'Updated Client',
    }),
  );
});

test('Clients cannot change their own role', async () => {
  await assertFails(
    updateDoc(doc(dbFor('client1'), 'users/client1'), {
      role: 'admin',
    }),
  );
});

// BOOKINGS

test('Unauthenticated users cannot read bookings', async () => {
  await assertFails(getDoc(doc(dbFor(), 'bookings/booking1')));
});

test('A client can read their own booking', async () => {
  await assertSucceeds(getDoc(doc(dbFor('client1'), 'bookings/booking1')));
});

test('An unrelated client cannot read another booking', async () => {
  await assertFails(getDoc(doc(dbFor('client2'), 'bookings/booking1')));
});

test('A client cannot create a confirmed booking directly', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'bookings/bookingNew'), {
      ...booking,
      id: 'bookingNew',
    }),
  );
});

test('A client cannot spoof verified payment and consent to confirm a booking', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'bookings/bookingPaidSpoof'), {
      ...booking,
      id: 'bookingPaidSpoof',
      paymentStatus: 'paid',
      consentSnapshot: { agreedAt: '2026-10-27T00:00:00Z', disclaimerAcknowledged: true },
    }),
  );
});

test('An affiliate cannot create a confirmed booking directly', async () => {
  await assertFails(
    setDoc(doc(dbFor('affiliate1'), 'bookings/bookingAffiliate'), {
      ...booking,
      id: 'bookingAffiliate',
    }),
  );
});

test('An admin client SDK cannot create a confirmed booking directly', async () => {
  await assertFails(
    setDoc(doc(dbFor('admin1'), 'bookings/bookingAdmin'), {
      ...booking,
      id: 'bookingAdmin',
    }),
  );
});

test('An admin client SDK cannot mark a booking as paid', async () => {
  await assertFails(
    updateDoc(doc(dbFor('admin1'), 'bookings/booking1'), { paymentStatus: 'paid' }),
  );
});

test('An affiliate cannot change a booking status directly', async () => {
  await assertFails(
    updateDoc(doc(dbFor('affiliate1'), 'bookings/booking1'), { status: 'completed' }),
  );
});

test('A client cannot create a booking for another client', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'bookings/bookingSpoof'), {
      ...booking,
      id: 'bookingSpoof',
      clientId: 'client2',
    }),
  );
});

test('A client cannot change the amount of an existing booking', async () => {
  await assertFails(
    updateDoc(doc(dbFor('client1'), 'bookings/booking1'), {
      amount: 999999,
    }),
  );
});

test('A client cannot delete a booking', async () => {
  await assertFails(deleteDoc(doc(dbFor('client1'), 'bookings/booking1')));
});

// READING SUMMARIES

test('A client can read a summary shared with them', async () => {
  await assertSucceeds(
    getDoc(doc(dbFor('client1'), 'readingSummaries/summary1')),
  );
});

test('A client cannot read an unshared summary', async () => {
  await assertFails(
    getDoc(doc(dbFor('client1'), 'readingSummaries/summaryPrivate')),
  );
});

test('The summary author can read their summary', async () => {
  await assertSucceeds(
    getDoc(doc(dbFor('affiliate1'), 'readingSummaries/summaryPrivate')),
  );
});

test('An unrelated client cannot read a summary', async () => {
  await assertFails(
    getDoc(doc(dbFor('client2'), 'readingSummaries/summary1')),
  );
});

// PRACTITIONER NOTES

test('A client cannot read private practitioner notes', async () => {
  await assertFails(
    getDoc(doc(dbFor('client1'), 'practitionerNotes/note1')),
  );
});

test('The note author can read their own note', async () => {
  await assertSucceeds(
    getDoc(doc(dbFor('affiliate1'), 'practitionerNotes/note1')),
  );
});

test('A client cannot create a practitioner note as its author', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'practitionerNotes/noteNew'), {
      ...note,
      id: 'noteNew',
      authorId: 'client1',
    }),
  );
});

// DIRECT MESSAGES

test('A message sender can read their message', async () => {
  await assertSucceeds(getDoc(doc(dbFor('client1'), 'messages/message1')));
});

test('A message recipient can read their message', async () => {
  await assertSucceeds(
    getDoc(doc(dbFor('affiliate1'), 'messages/message1')),
  );
});

test('An unrelated user cannot read a message', async () => {
  await assertFails(getDoc(doc(dbFor('client2'), 'messages/message1')));
});

test('A client cannot send a message using another sender ID', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'messages/messageSpoof'), {
      ...message,
      id: 'messageSpoof',
      senderId: 'client2',
    }),
  );
});

test('The recipient can mark a message as read', async () => {
  await assertSucceeds(
    updateDoc(doc(dbFor('affiliate1'), 'messages/message1'), {
      isRead: true,
    }),
  );
});

test('The recipient cannot change the message text', async () => {
  await assertFails(
    updateDoc(doc(dbFor('affiliate1'), 'messages/message1'), {
      text: 'Tampered message',
    }),
  );
});

test('The sender cannot update a message under recipient-only update rules', async () => {
  await assertFails(
    updateDoc(doc(dbFor('client1'), 'messages/message1'), {
      isRead: true,
    }),
  );
});

// ADMINISTRATOR RECORDS

test('An admin can read another user profile', async () => {
  await assertSucceeds(getDoc(doc(dbFor('admin1'), 'users/client1')));
});

test('A user cannot read another admin verification record', async () => {
  await assertFails(getDoc(doc(dbFor('client1'), 'admins/admin1')));
});

test('A user cannot create an admin verification record', async () => {
  await assertFails(
    setDoc(doc(dbFor('client1'), 'admins/client1'), {
      enabled: true,
    }),
  );
});

test('An admin can read their own verification record', async () => {
  await assertSucceeds(getDoc(doc(dbFor('admin1'), 'admins/admin1')));
});
