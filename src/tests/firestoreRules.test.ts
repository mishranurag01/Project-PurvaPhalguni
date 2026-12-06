import assert from 'node:assert/strict';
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
  deleteField,
  collection,
  doc,
  getDocs,
  getDoc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const clientProfile = {
  id: 'client1',
  email: 'client1@example.test',
  name: 'Test Client',
  role: 'client',
  consentGiven: true,
  consentWithdrawn: false,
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
  reflectiveInsights: 'A reflective observation.',
  suggestedContemplations: ['Consider a calm routine.'],
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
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
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

const message = {
  id: 'message1',
  senderId: 'client1',
  senderRole: 'client',
  recipientId: 'affiliate1',
  text: 'Test message',
  timestamp: '2026-01-01T00:00:00Z',
  isRead: false,
};

before(async () => {
  testEnv = await initializeTestEnvironment({
    // Malformed authorization fixtures must never enter the backend suites' roster.
    projectId: 'demo-purvaphalguni-rules',
    firestore: {
      host: '127.0.0.1',
      port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':').at(-1) || 8080),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  // Every invocation owns a fresh disposable demo fixture set.
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await Promise.all([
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
        role: 'affiliate', permissions: { canDirectMessageClients: true, requireAdminSummaryReview: false },
      }),
      setDoc(doc(db, 'users/admin1'), {
        id: 'admin1',
        email: 'admin1@example.test',
        name: 'Test Admin',
        role: 'admin',
      }),
      setDoc(doc(db, 'admins/admin1'), { enabled: true }),
      setDoc(doc(db, 'users/client1'), { ...clientProfile, assignedAffiliateId: 'affiliate1' }),
      setDoc(doc(db, 'bookings/booking1'), booking),
      setDoc(doc(db, 'readingSummaries/summary1'), summary),
      setDoc(doc(db, 'readingSummaries/summaryPrivate'), privateSummary),
      setDoc(doc(db, 'practitionerNotes/note1'), note),
      setDoc(doc(db, 'practitionerNotes/noteUnassigned'), {
        ...note, id: 'noteUnassigned', clientId: 'client2',
      }),
      setDoc(doc(db, 'readingSummaries/summaryUnassigned'), {
        ...summary, id: 'summaryUnassigned', clientId: 'client2',
      }),
      setDoc(doc(db, 'messages/message1'), message),
    ]);
  });
});

after(async () => {
  if (testEnv) {
    try { await testEnv.clearFirestore(); }
    finally { await testEnv.cleanup(); }
  }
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

test('Clients cannot set an affiliate during self-registration', async () => {
  await assertFails(setDoc(doc(dbFor('newClient'), 'users/newClient'), {
    ...clientProfile,
    id: 'newClient',
    createdAt: serverTimestamp(),
    assignedAffiliateId: 'affiliate1',
  }));
});

test('A client can register with a trusted server timestamp', async () => {
  await assertSucceeds(setDoc(doc(dbFor('validNewClient'), 'users/validNewClient'), {
    ...clientProfile, id: 'validNewClient', createdAt: serverTimestamp(),
  }));
});

test('A client cannot forge a profile creation timestamp', async () => {
  await assertFails(setDoc(doc(dbFor('forgedDateClient'), 'users/forgedDateClient'), {
    ...clientProfile, id: 'forgedDateClient', createdAt: '2020-01-01T00:00:00Z',
  }));
});

test('Clients cannot assign themselves an affiliate after registration', async () => {
  await assertFails(updateDoc(doc(dbFor('client2'), 'users/client2'), {
    assignedAffiliateId: 'affiliate1',
  }));
});

test('Client profile list queries must be constrained to the caller', async () => {
  await assertSucceeds(getDocs(query(collection(dbFor('client1'), 'users'), where('id', '==', 'client1'))));
  await assertFails(getDocs(collection(dbFor('client1'), 'users')));
  await assertSucceeds(getDocs(collection(dbFor('admin1'), 'users')));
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

test('Booking list queries must constrain client access', async () => {
  await assertSucceeds(getDocs(query(collection(dbFor('client1'), 'bookings'), where('clientId', '==', 'client1'))));
  await assertFails(getDocs(collection(dbFor('client1'), 'bookings')));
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

test('Refund records are server-only for every client SDK role', async () => {
  const refund = {
    id: 'refund1',
    bookingId: 'booking1',
    clientId: 'client1',
    amountPaise: 500,
    currency: 'INR',
    status: 'requested',
    reason: 'Client wrote this directly',
    policyBand: 'more_than_48_hours',
    requestedAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
    version: 1,
  };
  for (const role of ['client1', 'admin1', 'affiliate1']) {
    await assertFails(setDoc(doc(dbFor(role), 'refundRequests/refund1'), refund));
    await assertFails(getDoc(doc(dbFor(role), 'refundRequests/refund1')));
    await assertFails(
      setDoc(doc(dbFor(role), 'refundEvents/event1'), {
        refundId: 'refund1',
        bookingId: 'booking1',
        toStatus: 'completed',
        amountPaise: 500,
      }),
    );
    await assertFails(getDoc(doc(dbFor(role), 'refundEvents/event1')));
  }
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

test('A client cannot create a reading summary for any client', async () => {
  await assertFails(setDoc(doc(dbFor('client1'), 'readingSummaries/clientSummary'), {
    ...summary, id: 'clientSummary', authorId: 'client1',
  }));
});

test('An assigned affiliate can create a summary for the matching booking and client', async () => {
  await assertSucceeds(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/summaryNew'), {
    ...summary, id: 'summaryNew',
  }));
  await assertSucceeds(updateDoc(doc(dbFor('affiliate1'), 'readingSummaries/summaryNew'), {
    reflectiveInsights: 'Updated while preserving ownership and booking.',
    updatedAt: '2026-10-02T00:00:00Z',
  }));
});

test('An affiliate cannot create a summary for an unassigned client', async () => {
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/unassignedSummary'), {
    ...summary, id: 'unassignedSummary', clientId: 'client2',
  }));
});

test('An affiliate cannot create a summary linked to another client booking', async () => {
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/wrongBooking'), {
    ...summary, id: 'wrongBooking', clientId: 'client2',
  }));
});

test('An admin can create a summary with matching client and booking', async () => {
  await assertSucceeds(setDoc(doc(dbFor('admin1'), 'readingSummaries/adminSummary'), {
    ...summary, id: 'adminSummary', authorId: 'admin1',
  }));
});

test('Summary list queries require provable approval; backend supports mixed-author lists', async () => {
  await assertFails(getDocs(query(collection(dbFor('client1'), 'readingSummaries'),
    where('clientId', '==', 'client1'), where('isSharedWithClient', '==', true))));
  await assertSucceeds(getDocs(query(collection(dbFor('client1'), 'readingSummaries'),
    where('clientId', '==', 'client1'), where('isSharedWithClient', '==', true), where('approvedBy', '>', ''))));
  await assertFails(getDocs(collection(dbFor('client1'), 'readingSummaries')));
  await assertSucceeds(getDocs(query(collection(dbFor('affiliate1'), 'readingSummaries'),
    where('authorId', '==', 'affiliate1'), where('clientId', '==', 'client1'))));
  await assertFails(getDocs(collection(dbFor('affiliate1'), 'readingSummaries')));
});

test('Summary IDs and creation timestamps must be valid and immutable', async () => {
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/mismatchedId'), {
    ...summary, id: 'someOtherId',
  }));
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/badDate'), {
    ...summary, id: 'badDate', createdAt: 'yesterday',
  }));
  await assertFails(updateDoc(doc(dbFor('affiliate1'), 'readingSummaries/summary1'), {
    bookingId: 'differentBooking',
  }));
  await assertFails(updateDoc(doc(dbFor('affiliate1'), 'readingSummaries/summary1'), {
    createdAt: '2026-10-02T00:00:00Z',
  }));
});

test('Summary text and contemplation array sizes are bounded', async () => {
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/longText'), {
    ...summary, id: 'longText', reflectiveInsights: 'x'.repeat(10001),
  }));
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/longArray'), {
    ...summary, id: 'longArray', suggestedContemplations: Array(21).fill('thought'),
  }));
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'readingSummaries/badArrayItem'), {
    ...summary, id: 'badArrayItem', suggestedContemplations: [{ private: 'unexpected object' }],
  }));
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

test('An assigned affiliate can create a private note for the assigned client', async () => {
  await assertSucceeds(setDoc(doc(dbFor('affiliate1'), 'practitionerNotes/assignedNote'), {
    ...note, id: 'assignedNote',
  }));
  await assertSucceeds(updateDoc(doc(dbFor('affiliate1'), 'practitionerNotes/assignedNote'), {
    text: 'Updated private observation.', updatedAt: '2026-10-02T00:00:00Z',
  }));
});

test('An affiliate cannot create a private note for an unassigned client', async () => {
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'practitionerNotes/unassignedNote'), {
    ...note, id: 'unassignedNote', clientId: 'client2',
  }));
});

test('An affiliate loses note access and delete rights after assignment does not match', async () => {
  await assertFails(getDoc(doc(dbFor('affiliate1'), 'practitionerNotes/noteUnassigned')));
  await assertFails(deleteDoc(doc(dbFor('affiliate1'), 'practitionerNotes/noteUnassigned')));
});

test('An affiliate cannot delete a summary for an unassigned client', async () => {
  await assertFails(deleteDoc(doc(dbFor('affiliate1'), 'readingSummaries/summaryUnassigned')));
});

test('An admin can create a private note for a client', async () => {
  await assertSucceeds(setDoc(doc(dbFor('admin1'), 'practitionerNotes/adminNote'), {
    ...note, id: 'adminNote', authorId: 'admin1',
  }));
});

test('Affiliate note queries must be limited to a particular assigned client', async () => {
  await assertSucceeds(getDocs(query(collection(dbFor('affiliate1'), 'practitionerNotes'),
    where('authorId', '==', 'affiliate1'), where('clientId', '==', 'client1'))));
  await assertFails(getDocs(collection(dbFor('affiliate1'), 'practitionerNotes')));
});

test('Notes reject malformed timestamps, oversized text, and mismatched IDs', async () => {
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'practitionerNotes/badDate'), {
    ...note, id: 'badDate', createdAt: 'not-a-date',
  }));
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'practitionerNotes/longNote'), {
    ...note, id: 'longNote', text: 'x'.repeat(10001),
  }));
  await assertFails(setDoc(doc(dbFor('affiliate1'), 'practitionerNotes/mismatchedNote'), {
    ...note, id: 'differentId',
  }));
  await assertFails(updateDoc(doc(dbFor('affiliate1'), 'practitionerNotes/note1'), {
    clientId: 'client2',
  }));
  await assertFails(updateDoc(doc(dbFor('affiliate1'), 'practitionerNotes/note1'), {
    createdAt: '2026-10-02T00:00:00Z',
  }));
});

// DIRECT MESSAGES

test('A message sender can read their message', async () => {
  await assertSucceeds(getDoc(doc(dbFor('client1'), 'messages/message1')));
});

test('Even a legitimate client cannot bypass trusted message ingestion', async () => {
  await assertFails(setDoc(doc(dbFor('client1'), 'messages/newMessage'), {
    ...message, id: 'newMessage', timestamp: '2026-10-01T00:00:00Z',
  }));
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

test('Recipient read-state writes also require trusted ingestion', async () => {
  await assertFails(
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

test('Message IDs, timestamps, and name fields are validated', async () => {
  await assertFails(setDoc(doc(dbFor('client1'), 'messages/badTimestamp'), {
    ...message, id: 'badTimestamp', timestamp: 'tomorrow',
  }));
  await assertFails(setDoc(doc(dbFor('client1'), 'messages/longName'), {
    ...message, id: 'longName', senderName: 'x'.repeat(121),
  }));
  await assertFails(setDoc(doc(dbFor('client1'), 'messages/mismatchedMessage'), {
    ...message, id: 'otherMessageId',
  }));
  await assertFails(setDoc(doc(dbFor('client1'), 'messages/roleSpoof'), {
    ...message, id: 'roleSpoof', senderRole: 'affiliate',
  }));
  await assertFails(updateDoc(doc(dbFor('affiliate1'), 'messages/message1'), {
    senderId: 'client2',
  }));
  await assertFails(updateDoc(doc(dbFor('affiliate1'), 'messages/message1'), {
    timestamp: '2026-10-02T00:00:00Z',
  }));
});

test('Message list queries must constrain both participants to an authorized conversation', async () => {
  await assertSucceeds(getDocs(query(collection(dbFor('client1'), 'messages'), where('senderId', '==', 'client1'), where('recipientId', '==', 'affiliate1'))));
  await assertFails(getDocs(query(collection(dbFor('client1'), 'messages'), where('senderId', '==', 'client1'))));
  await assertFails(getDocs(query(collection(dbFor('client1'), 'messages'), where('senderId', '==', 'client1'), where('recipientId', '==', 'client2'))));
  await assertFails(getDocs(collection(dbFor('client1'), 'messages')));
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

test('Admins cannot delegate or remove administrator records through the client SDK', async () => {
  await assertFails(setDoc(doc(dbFor('admin1'), 'admins/client2'), { enabled: true }));
  await assertFails(updateDoc(doc(dbFor('admin1'), 'admins/admin1'), { enabled: false }));
  await assertFails(deleteDoc(doc(dbFor('admin1'), 'admins/admin1')));
});

test('An admin can assign an affiliate to a client', async () => {
  await assertSucceeds(updateDoc(doc(dbFor('admin1'), 'users/client2'), {
    assignedAffiliateId: 'affiliate1',
  }));
});

test('An admin cannot assign a client to an unknown or non-affiliate UID', async () => {
  await assertFails(updateDoc(doc(dbFor('admin1'), 'users/client2'), {
    assignedAffiliateId: 'missingAffiliate',
  }));
});

test('Browser administrators must publish valid catalog pricing through the trusted backend', async () => {
  const service = (id: string, price: number) => ({
    id, price, currency: 'INR', isActive: true,
    visionPricing: {
      original: price + 100, discounted: price, festive: 0,
      showOriginal: true, showDiscounted: true, serviceEnabled: true,
      buttonLabel: 'Explore service',
    },
  });
  await assertFails(setDoc(doc(dbFor('admin1'), 'publicCatalog/vision'), { services: [
    service('service-c', 399), service('service-a', 499), service('service-m', 799),
    service('service-ma', 1199), service('service-mca', 999), service('service-mac', 1499),
  ] }));
});

test('Public catalog rejects malformed nested pricing and oversized service lists', async () => {
  const service = (id: string) => ({
    id, price: 499, currency: 'INR', isActive: true,
    visionPricing: { original: '499', discounted: 399, festive: 0,
      showOriginal: true, showDiscounted: true, serviceEnabled: true, buttonLabel: 'Book' },
  });
  await assertFails(setDoc(doc(dbFor('admin1'), 'publicCatalog/vision'), { services: [
    service('service-c'), service('service-a'), service('service-m'),
    service('service-ma'), service('service-mca'), service('service-mac'),
  ] }));
  await assertFails(setDoc(doc(dbFor('admin1'), 'publicCatalog/vision'), { services: Array(7).fill(service('service-c')) }));
  const validService = (id: string) => ({
    id, price: 499, currency: 'INR', isActive: true,
    visionPricing: { original: 599, discounted: 499, festive: 0,
      showOriginal: true, showDiscounted: true, serviceEnabled: true,
      buttonLabel: 'Book', unexpectedNestedField: 'blocked' },
  });
  await assertFails(setDoc(doc(dbFor('admin1'), 'publicCatalog/vision'), { services: [
    validService('service-c'), validService('service-a'), validService('service-m'),
    validService('service-ma'), validService('service-mca'), validService('service-mac'),
  ] }));
});

test('Studio notifications are admin-only and no browser can forge events or receipts', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'adminNotifications/security-event'), {
      bookingId: 'booking1', kind: 'booking_requested', title: 'Review request', body: 'Open Studio', createdAt: '2026-10-30T12:00:00Z', readBy: [],
    });
  });
  for (const uid of [undefined, 'client1', 'affiliate1']) {
    await assertFails(getDoc(doc(dbFor(uid), 'adminNotifications/security-event')));
    await assertFails(getDocs(collection(dbFor(uid), 'adminNotifications')));
  }
  await assertSucceeds(getDoc(doc(dbFor('admin1'), 'adminNotifications/security-event')));
  await assertSucceeds(getDocs(collection(dbFor('admin1'), 'adminNotifications')));
  for (const uid of ['client1', 'affiliate1', 'admin1']) {
    await assertFails(setDoc(doc(dbFor(uid), 'adminNotifications/forged-event'), {kind:'payment_verified'}));
    await assertFails(updateDoc(doc(dbFor(uid), 'adminNotifications/security-event'), {readBy:[uid]}));
    await assertFails(setDoc(doc(dbFor(uid), 'studioTemplates/request_received'), {body:'Forged',version:1}));
    await assertFails(setDoc(doc(dbFor(uid), 'bookingEvents/forged'), {newStatus:'confirmed'}));
  }
});

test('Bank evidence, claims, import provenance and scheduling are private server-only records', async () => {
  const paths=['bookingDrafts/client1','bookingPublicReferences/PF26-ABCDEFGH','manualPaymentReferenceBindings/reference','bookingPaymentAttempts/attempt','manualPaymentReferenceClaims/reference','gatewayCheckoutSessions/session','gatewayWebhookEvents/event','gatewayPaymentBindings/payment','paymentReceipts/receipt1','bankTransactions/evidence','manualPaymentClaims/booking1','bankStatementImportBatches/batch','bankStatementRows/row','bookingSlots/slot','practitionerScheduleLocks/practitioner'];
  await testEnv.withSecurityRulesDisabled(async context=>{
    await Promise.all(paths.map(path=>setDoc(doc(context.firestore(),path),{status:'settled',amountPaise:49900})));
  });
  for (const uid of [undefined,'client1','affiliate1','admin1']) for (const path of paths) {
    await assertFails(getDoc(doc(dbFor(uid),path)));
    await assertFails(setDoc(doc(dbFor(uid),path),{status:'settled',amountPaise:49900}));
    await assertFails(updateDoc(doc(dbFor(uid),path),{matchedBookingId:'forged'}));
    await assertFails(deleteDoc(doc(dbFor(uid),path)));
  }
});

test('Unassigned clients can persist consent; timestamps and withdrawal history cannot be forged',async()=>{
 const ref=doc(dbFor('client2'),'users/client2');
 await assertFails(updateDoc(ref,{consentGiven:false,consentWithdrawn:true}));
 await assertSucceeds(updateDoc(ref,{consentGiven:false,consentWithdrawn:true,consentUpdatedAt:serverTimestamp(),lastConsentWithdrawalAt:serverTimestamp()}));
 await assertFails(updateDoc(ref,{consentGiven:true,consentWithdrawn:false,consentUpdatedAt:serverTimestamp(),lastConsentWithdrawalAt:deleteField()}));
 await assertFails(updateDoc(ref,{consentGiven:true,consentWithdrawn:false,consentUpdatedAt:'2020-01-01T00:00:00Z'}));
 await assertSucceeds(updateDoc(ref,{consentGiven:true,consentWithdrawn:false,consentUpdatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(dbFor('client1'),'users/client2'),{consentGiven:false,consentWithdrawn:true,consentUpdatedAt:serverTimestamp(),lastConsentWithdrawalAt:serverTimestamp()}));
 await assertFails(updateDoc(ref,{name:'Allowed name',role:'admin'}));
 await assertSucceeds(updateDoc(ref,{name:'Allowed name'}));
});
test('Withdrawal removes affiliate access to bookings, private summaries and notes; owner/admin retain booking access',async()=>{
 const own=doc(dbFor('client1'),'users/client1');
 await assertSucceeds(getDoc(doc(dbFor('affiliate1'),'bookings/booking1')));
 await assertFails(getDocs(query(collection(dbFor('affiliate1'),'bookings'),where('affiliateId','==','affiliate1'))));
 await assertSucceeds(getDocs(query(collection(dbFor('affiliate1'),'bookings'),where('affiliateId','==','affiliate1'),where('clientId','==','client1'))));
 await assertSucceeds(updateDoc(own,{consentGiven:false,consentWithdrawn:true,consentUpdatedAt:serverTimestamp(),lastConsentWithdrawalAt:serverTimestamp()}));
 await assertFails(getDoc(doc(dbFor('affiliate1'),'bookings/booking1')));
 await assertFails(getDoc(doc(dbFor('affiliate1'),'practitionerNotes/note1')));
 await assertFails(getDoc(doc(dbFor('affiliate1'),'readingSummaries/summaryPrivate')));
 await assertSucceeds(getDoc(doc(dbFor('client1'),'bookings/booking1')));
 await assertSucceeds(getDoc(doc(dbFor('admin1'),'bookings/booking1')));
});

test('suspended administrator membership and deactivated profile revoke private reads', async () => {
  const uid='studio-rule-revoked';
  const db=testEnv.authenticatedContext(uid).firestore();
  await testEnv.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),'admins',uid),{activeStatus:'suspended'});
  });
  await assertFails(getDocs(collection(db,'bookings')));
  await assertFails(getDocs(collection(db,'adminNotifications')));
  await testEnv.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),'admins',uid),{});
    await setDoc(doc(context.firestore(),'users',uid),{activeStatus:'deactivated'});
  });
  await assertFails(getDocs(collection(db,'bookings')));
  await assertFails(getDocs(collection(db,'adminNotifications')));
});

test('central administration resources and audit events are backend-only for every browser role', async () => {
  for (const uid of ['admin1','client1','affiliate1']) {
    const db = dbFor(uid);
    for (const path of ['administration/settings','administrationEvents/forged']) {
      await assertFails(getDoc(doc(db,path)));
      await assertFails(setDoc(doc(db,path),{value:{},actorId:uid}));
    }
  }
});
test('suspended administrators cannot use legacy SDK paths to change the shared public catalog or contact', async () => {
  const uid = 'unified-suspended-rule';
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(),'admins',uid),{activeStatus:'suspended'});
  });
  const db = dbFor(uid);
  await assertFails(setDoc(doc(db,'publicSettings/contact'),{contactEmail:'x@example.test',contactPhone:'',officeLocation:''}));
  const { DEMO_SERVICES } = await import('../services/demoData');
  const services = DEMO_SERVICES.map(s => ({id:s.id,price:s.price,currency:s.currency,isActive:s.isActive,visionPricing:s.visionPricing}));
  await assertFails(setDoc(doc(db,'publicCatalog/vision'),{services}));
});

test('malformed membership flags and statuses never authorize private admin reads',async()=>{
  const uid='audit-invalid-member'; const actor=dbFor(uid);
  for(const data of [{activeStatus:false},{activeStatus:null},{activeStatus:'disabled'},{enabled:false},{enabled:'true'}]) {
    await testEnv.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'admins',uid),data);});
    await assertFails(getDocs(collection(actor,'adminNotifications')));
    await assertFails(getDoc(doc(actor,'bookings/booking1')));
  }
});
test('inactive practitioners and former assignees cannot retain client-private access',async()=>{
  const db=dbFor('affiliate1');
  try {
    await testEnv.withSecurityRulesDisabled(async c=>{await updateDoc(doc(c.firestore(),'users/client1'),{consentGiven:true,consentWithdrawn:false,assignedAffiliateId:'affiliate1'});await updateDoc(doc(c.firestore(),'users/affiliate1'),{activeStatus:'suspended'});});
    for(const path of ['bookings/booking1','practitionerNotes/note1','readingSummaries/summaryPrivate']) await assertFails(getDoc(doc(db,path)));
    await assertFails(setDoc(doc(db,'messages/audit-inactive'),{...message,id:'audit-inactive',senderId:'affiliate1',senderRole:'affiliate',recipientId:'client1'}));
    await testEnv.withSecurityRulesDisabled(async c=>{await updateDoc(doc(c.firestore(),'users/affiliate1'),{activeStatus:'active'});await updateDoc(doc(c.firestore(),'users/client1'),{assignedAffiliateId:'different-practitioner'});});
    await assertFails(getDoc(doc(db,'bookings/booking1')));
  } finally {await testEnv.withSecurityRulesDisabled(async c=>{await updateDoc(doc(c.firestore(),'users/affiliate1'),{activeStatus:'active'});await updateDoc(doc(c.firestore(),'users/client1'),{assignedAffiliateId:'affiliate1'});});}
});
test('owners can preserve an active-status field but cannot change it or their role',async()=>{
  const uid='audit-owner-profile';
  await testEnv.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'users',uid),{id:uid,email:'owner@example.test',name:'Owner',role:'client',activeStatus:'active'});});
  await assertSucceeds(updateDoc(doc(dbFor(uid),'users',uid),{name:'Updated'}));
  await assertFails(updateDoc(doc(dbFor(uid),'users',uid),{activeStatus:'suspended'}));
  await assertFails(updateDoc(doc(dbFor(uid),'users',uid),{role:'admin'}));
});
test('default-deny protects payment evidence, templates, slots, locks and unknown descendants even from browsers with admin membership',async()=>{
  for(const uid of [undefined,'admin1','client1','affiliate1']) for(const path of ['bankTransactions/audit','manualPaymentClaims/audit','bookingEvents/audit','studioTemplates/audit','bookingSlots/audit','practitionerScheduleLocks/audit','administration/settings','administrationEvents/audit','unknown/audit','users/client1/private/audit']) {
    const db=dbFor(uid);await assertFails(getDoc(doc(db,path)));await assertFails(setDoc(doc(db,path),{paymentStatus:'paid',verifiedBy:uid||'anonymous'}));
  }
});

test('Phase 5 delivery secrets and preferences remain default-deny even for browser admins',async()=>{
  const db=testEnv.authenticatedContext('admin1').firestore();
  for(const collectionName of ['messageBudgets','notificationDevices','notificationDeliveries','notificationPreferences','notificationDeliveryAudits','notificationEventProcessing','notificationWorkerState','notificationTokenOwners','notificationDeviceRevocations','notificationPushBudgets']) {
    await assertFails(getDoc(doc(db,collectionName,'private')));
    await assertFails(setDoc(doc(db,collectionName,'private'),{uid:'admin1',enabled:true}));
  }
});

// Direct SDK bypasses are denied independently of UI and request shape.
for (const uid of [undefined, 'client1', 'affiliate1', 'admin1', 'client2']) {
  test(`Message ingestion is server-only for ${uid || 'anonymous'}`, async () => {
    const db = dbFor(uid);
    for (const recipientId of ['affiliate1', 'client2', 'missing-recipient']) {
      await assertFails(setDoc(doc(db, 'messages/bypass'), { ...message, id: 'bypass', recipientId }));
    }
    await assertFails(deleteDoc(doc(db, 'messages/message1')));
  });
}

test('Message reads require active accounts and a current trusted assignment', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/message-read-client'), {
      role: 'client', activeStatus: 'active', assignedAffiliateId: 'message-read-affiliate', consentGiven: true,
    });
    await setDoc(doc(db, 'users/message-read-affiliate'), { role: 'affiliate', permissions: { canDirectMessageClients: true, requireAdminSummaryReview: false }, activeStatus: 'active' });
    await setDoc(doc(db, 'messages/message-read'), {
      ...message, id: 'message-read', senderId: 'message-read-client', recipientId: 'message-read-affiliate',
    });
  });
  await assertSucceeds(getDoc(doc(dbFor('message-read-client'), 'messages/message-read')));
  for (const change of [{ activeStatus: 'suspended' }, { activeStatus: 'active', consentWithdrawn: true }, { consentWithdrawn: false, assignedAffiliateId: 'affiliate1' }]) {
    await testEnv.withSecurityRulesDisabled(async context => {
      await updateDoc(doc(context.firestore(), 'users/message-read-client'), change);
    });
    await assertFails(getDoc(doc(dbFor('message-read-client'), 'messages/message-read')));
    await assertFails(getDoc(doc(dbFor('message-read-affiliate'), 'messages/message-read')));
  }
});

test('optimization read models are get-only, public projections are isolated, and private signals require active membership', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const uid of ['opt-admin', 'opt-other', 'opt-off']) {
      await setDoc(doc(db, 'admins/' + uid), { enabled: true, activeStatus: uid === 'opt-off' ? 'suspended' : 'active' });
      await setDoc(doc(db, 'users/' + uid), { id: uid, role: 'admin', activeStatus: 'active' });
    }
    for (const key of ['settings', 'services', 'reviews'])
      await setDoc(doc(db, 'publicAdministration/' + key), { schemaVersion: 1, value: key === 'settings' ? { brandName: 'Public' } : [] });
    await setDoc(doc(db, 'publicAdministration/secret'), { schemaVersion: 1, value: 'PRIVATE_CANARY' });
    await setDoc(doc(db, 'administrationSignals/current'), { settings: 1 });
    await setDoc(doc(db, 'studioSignals/templates'), { revision: 1 });
    await setDoc(doc(db, 'studioSignals/slots'), { revision: 1 });
    await setDoc(doc(db, 'studioPreferenceSignals/opt-admin'), { revision: 1 });
  });
  const anon = testEnv.unauthenticatedContext().firestore();
  const admin = dbFor('opt-admin'), other = dbFor('opt-other'), off = dbFor('opt-off');
  for (const key of ['settings', 'services', 'reviews']) {
    if(key==='services')await assertFails(getDoc(doc(anon,'publicAdministration/services')));
    else await assertSucceeds(getDoc(doc(anon, 'publicAdministration/' + key)));
    for (const db of [anon, dbFor('client1'), admin]) {
      await assertFails(setDoc(doc(db, 'publicAdministration/' + key), { schemaVersion: 1, value: {} }));
      await assertFails(updateDoc(doc(db, 'publicAdministration/' + key), { value: 'forged' }));
      await assertFails(deleteDoc(doc(db, 'publicAdministration/' + key)));
    }
  }
  await assertFails(getDocs(collection(anon, 'publicAdministration')));
  await assertFails(getDoc(doc(anon, 'publicAdministration/secret')));
  await assertFails(getDoc(doc(anon, 'administration/settings')));
  for (const path of ['administrationSignals/current', 'studioSignals/templates', 'studioSignals/slots']) {
    await assertSucceeds(getDoc(doc(admin, path)));
    for (const db of [anon, dbFor('client1'), off]) await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(admin, path), { revision: 999 }));
    await assertFails(deleteDoc(doc(admin, path)));
  }
  await assertSucceeds(getDoc(doc(admin, 'studioPreferenceSignals/opt-admin')));
  for (const db of [anon, other, off]) await assertFails(getDoc(doc(db, 'studioPreferenceSignals/opt-admin')));
  await assertFails(setDoc(doc(admin, 'studioPreferenceSignals/opt-admin'), { revision: 999 }));
  await testEnv.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'admins/opt-admin'), { enabled: false });
  });
  await assertFails(getDoc(doc(admin, 'administrationSignals/current')));
  await assertFails(getDoc(doc(admin, 'studioPreferenceSignals/opt-admin')));
});

test('Beta: stale client identity obeys authoritative profile status for protected reads', { timeout: 30000 }, async () => {
  const uid = 'beta-client';
  const db = dbFor(uid); // Reuse the same authenticated context through status changes.
  const profile = { id: uid, email: 'beta@example.test', name: 'Beta', role: 'client' };
  await testEnv.withSecurityRulesDisabled(async c => {
    await setDoc(doc(c.firestore(), 'bookings/beta-booking'), { ...booking, id: 'beta-booking', clientId: uid });
    await setDoc(doc(c.firestore(), 'readingSummaries/beta-summary'), { ...summary, id: 'beta-summary', clientId: uid, isSharedWithClient: true });
  });
  for (const status of ['active', undefined, 'suspended', 'deactivated', 'disabled', 'pending', null, 'missing']) {
    await testEnv.withSecurityRulesDisabled(async c => {
      const ref = doc(c.firestore(), `users/${uid}`);
      if (status === 'missing') await deleteDoc(ref);
      else await setDoc(ref, { ...profile, ...(status === undefined ? {} : { activeStatus: status }) });
    });
    const check = status === 'active' || status === undefined ? assertSucceeds : assertFails;
    await (status === 'missing' ? assertSucceeds : check)(getDoc(doc(db, `users/${uid}`))); // No document contents; onboarding existence probe.
    await check(getDoc(doc(db, 'bookings/beta-booking')));
    await check(getDocs(query(collection(db, 'bookings'), where('clientId', '==', uid))));
    await check(getDoc(doc(db, 'readingSummaries/beta-summary')));
    await assertFails(getDoc(doc(db, 'users/client2')));
    if (status !== 'missing') {
      await assertFails(updateDoc(doc(db, `users/${uid}`), { role: 'admin' }));
      await assertSucceeds(getDoc(doc(dbFor('admin1'), `users/${uid}`)));
    }
  }
});

test('Beta: restricted consent withdrawal is the only allowed client write', { timeout: 30000 }, async () => {
  for (const status of ['active', 'suspended', 'deactivated']) {
    const uid = `beta-${status}`;
    const db = dbFor(uid);
    const ref = doc(db, `users/${uid}`);
    await testEnv.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), `users/${uid}`), {
      id: uid, name: 'Beta', email: 'beta@example.test', role: 'client', activeStatus: status,
      consentGiven: true, consentWithdrawn: false,
    }));
    const withdrawal = { consentGiven: false, consentWithdrawn: true, consentUpdatedAt: serverTimestamp(), lastConsentWithdrawalAt: serverTimestamp() };
    await assertFails(updateDoc(ref, { ...withdrawal, role: 'admin' }));
    if (status !== 'active') await assertFails(updateDoc(ref, { ...withdrawal, activeStatus: 'active', name: 'Changed' }));
    await assertFails(updateDoc(ref, { ...withdrawal, lastConsentWithdrawalAt: '2020-01-01' }));
    if (status !== 'active') await assertFails(updateDoc(ref, { name: 'Changed' }));
    await assertSucceeds(updateDoc(ref, withdrawal));
    const grant = { consentGiven: true, consentWithdrawn: false, consentUpdatedAt: serverTimestamp() };
    await (status === 'active' ? assertSucceeds : assertFails)(updateDoc(ref, grant));
    if (status !== 'active') {
      await assertFails(updateDoc(ref, withdrawal)); // true -> false only, not repeated writes.
      await assertFails(getDoc(ref));
      await assertFails(deleteDoc(ref));
    }
  }
});

test('Beta: onboarding permits own first profile without self-assigned status or privilege', { timeout: 30000 }, async () => {
  const uid = 'beta-new';
  const ref = doc(dbFor(uid), `users/${uid}`);
  assert.equal((await assertSucceeds(getDoc(ref))).exists(), false);
  const profile = { id: uid, name: 'New', email: 'new@example.test', role: 'client', consentGiven: true, consentWithdrawn: false, createdAt: serverTimestamp() };
  for (const patch of [{ role: 'admin' }, { role: 'affiliate' }, { activeStatus: 'active' }, { activeStatus: 'suspended' }, { assignedAffiliateId: 'affiliate1' }, { name: 42 }]) {
    await assertFails(setDoc(ref, { ...profile, ...patch }));
  }
  await assertFails(setDoc(doc(dbFor('other-new'), `users/${uid}`), profile));
  await assertSucceeds(setDoc(ref, profile));
  await assertFails(setDoc(ref, { ...profile, role: 'admin' }));
  await assertFails(updateDoc(ref, { activeStatus: 'active' }));
});

test('Gamma: review-required summaries need admin approval bound to content', {timeout:30000}, async () => {
  const author='gamma-practitioner', client='gamma-client', id='gamma-summary';
  await testEnv.withSecurityRulesDisabled(async c=>{
    const db=c.firestore();
    await setDoc(doc(db,`users/${author}`),{id:author,role:'affiliate',activeStatus:'active',permissions:{requireAdminSummaryReview:true,canDirectMessageClients:false}});
    await setDoc(doc(db,`users/${client}`),{id:client,role:'client',activeStatus:'active',assignedAffiliateId:author,consentGiven:true});
    await setDoc(doc(db,'bookings/gamma-booking'),{clientId:client,affiliateId:author});
  });
  const practitioner=dbFor(author), consumer=dbFor(client), admin=dbFor('admin1');
  const data={...summary,id,bookingId:'gamma-booking',clientId:client,authorId:author,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),isSharedWithClient:true};
  const ref=doc(practitioner,`readingSummaries/${id}`);
  await assertFails(setDoc(ref,data));
  await assertFails(setDoc(ref,{...data,approvedBy:'admin1'}));
  await assertSucceeds(setDoc(ref,{...data,isSharedWithClient:false}));
  await assertFails(getDoc(doc(consumer,`readingSummaries/${id}`)));
  await assertSucceeds(updateDoc(doc(admin,`readingSummaries/${id}`),{isSharedWithClient:true,approvedBy:'admin1'}));
  await assertSucceeds(getDoc(doc(consumer,`readingSummaries/${id}`)));
  await assertFails(updateDoc(ref,{title:'Unreviewed edit'}));
  await assertFails(updateDoc(ref,{approvedBy:author}));
  await assertSucceeds(updateDoc(ref,{approvedBy:deleteField(),isSharedWithClient:false,title:'Draft edit'}));
  await assertFails(getDoc(doc(consumer,`readingSummaries/${id}`)));
  for (const permissions of [{}, {requireAdminSummaryReview:'false'}, {requireAdminSummaryReview:false}]) {
    await testEnv.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),`users/${author}`),{permissions}));
    await (permissions.requireAdminSummaryReview===false?assertSucceeds:assertFails)(updateDoc(ref,{isSharedWithClient:true}));
  }
  // A live permission change also hides previously self-published content.
  await testEnv.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),`users/${author}`),{permissions:{requireAdminSummaryReview:true}}));
  await assertFails(getDoc(doc(consumer,`readingSummaries/${id}`)));
  await testEnv.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),`users/${client}`),{consentWithdrawn:true}));
  await assertFails(getDoc(ref));
  await assertFails(updateDoc(ref,{isSharedWithClient:false}));
});

test('Gamma: message SDK reads recheck explicit practitioner permission', {timeout:30000}, async () => {
  const author='gamma-message-author', client='gamma-message-client';
  await testEnv.withSecurityRulesDisabled(async c=>{
    const db=c.firestore();
    await setDoc(doc(db,`users/${author}`),{role:'affiliate',activeStatus:'active'});
    await setDoc(doc(db,`users/${client}`),{role:'client',activeStatus:'active',assignedAffiliateId:author,consentGiven:true});
    await setDoc(doc(db,'messages/gamma-message'),{senderId:author,recipientId:client});
  });
  for (const permissions of [{}, {canDirectMessageClients:'true'}, {canDirectMessageClients:true}, {canDirectMessageClients:false}]) {
    await testEnv.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),`users/${author}`),{permissions}));
    for (const uid of [author,client]) await (permissions.canDirectMessageClients===true?assertSucceeds:assertFails)(getDoc(doc(dbFor(uid),'messages/gamma-message')));
  }
});

test('Epsilon: authoritative legacy profile metadata remains compatible with SDK self edits',async()=>{
  const uid='epsilon-sdk-profile';
  await testEnv.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'users/'+uid),{
    id:uid,name:'Client',email:'client@example.test',role:'client',activeStatus:'active',
    consentGiven:true,consentWithdrawn:false,consentDate:'2026-11-07',consentVersion:'v2.4',
    latitude:0,longitude:0,timezone:'Etc/UTC',
  }));
  const ref=doc(dbFor(uid),'users/'+uid);
  await assertSucceeds(updateDoc(ref,{name:'Updated'}));
  await assertFails(updateDoc(ref,{consentVersion:'forged'}));
  await assertFails(updateDoc(ref,{role:'admin'}));
});

test('Epsilon: SDK clients cannot reset intake budgets, forge aliases or seed consent audit metadata',async()=>{
  for(const uid of ['client1','admin1']){
    await assertFails(setDoc(doc(dbFor(uid),'bookingRequestBudgets/forged'),{lastCreatedAt:'reset'}));
    await assertFails(setDoc(doc(dbFor(uid),'bookingRequestKeys/forged'),{bookingId:'someone-else',digest:'forged'}));
  }
  await assertFails(setDoc(doc(dbFor('epsilon-forged-consent'),'users/epsilon-forged-consent'),{
    id:'epsilon-forged-consent',name:'Client',email:'client@example.test',role:'client',createdAt:serverTimestamp(),consentDate:'2026-01-01',consentVersion:'forged',
  }));
});


// V-001: every assignment-helper consumer must honor the target's persisted
// status. Distinct fixtures keep the Cartesian matrix independent of ordering.
for (const status of ['active', 'pending', 'suspended', 'deactivated', undefined, null, 'disabled']) {
  for (const assigned of [true, false]) {
    for (const withdrawn of [false, true]) {
      test(`V001: target=${String(status)} assigned=${assigned} withdrawn=${withdrawn}`, async () => {
        const key = `v001-${String(status)}-${assigned}-${withdrawn}`;
        const author = `${key}-author`;
        const client = `${key}-client`;
        const b = { ...booking, id: key, clientId: client, affiliateId: author };
        const n = { ...note, id: key, clientId: client, authorId: author };
        const s = { ...summary, id: key, bookingId: key, clientId: client, authorId: author, isSharedWithClient: false };
        await testEnv.withSecurityRulesDisabled(async c => {
          const db = c.firestore();
          await Promise.all([
            setDoc(doc(db, 'users', author), { id: author, role: 'affiliate', activeStatus: 'active' }),
            setDoc(doc(db, 'users', client), {
              ...clientProfile, id: client,
              ...(status === undefined ? {} : { activeStatus: status }),
              assignedAffiliateId: assigned ? author : 'other-practitioner',
              consentGiven: true, consentWithdrawn: withdrawn,
            }),
            setDoc(doc(db, 'bookings', key), b),
            setDoc(doc(db, 'practitionerNotes', key), n),
            setDoc(doc(db, 'readingSummaries', key), s),
          ]);
        });
        const db = dbFor(author);
        const allowed = (status === 'active' || status === undefined) && assigned && !withdrawn;
        const results: Record<string, boolean> = {};
        const expected: Record<string, boolean> = {};
        // Record every result before asserting, so baseline failures reproduce
        // reads AND writes rather than stopping at the first vulnerable get.
        const check = async (label: string, operation: () => Promise<unknown>, permit: boolean) => {
          expected[label] = permit;
          try { await operation(); results[label] = true; }
          catch (error) {
            assert.equal((error as { code: string }).code, 'permission-denied', label);
            results[label] = false;
          }
        };
        for (const [name, data] of [['bookings', b], ['practitionerNotes', n], ['readingSummaries', s]] as const) {
          const ref = doc(db, name, key);
          await check(`${name}:get`, () => getDoc(ref), allowed);
          const constraints = [where('clientId', '==', client), where(name === 'bookings' ? 'affiliateId' : 'authorId', '==', author)];
          await check(`${name}:list`, () => getDocs(query(collection(db, name), ...constraints)), allowed);
          await check(`${name}:create`, () => setDoc(doc(db, name, `${key}-new`), { ...data, id: `${key}-new` }), name !== 'bookings' && allowed);
          const patch = name === 'bookings' ? { status: 'completed' } : name === 'practitionerNotes' ? { text: 'Updated synthetic note' } : { title: 'Updated synthetic summary' };
          await check(`${name}:update`, () => updateDoc(ref, patch), name !== 'bookings' && allowed);
          await check(`${name}:delete`, () => deleteDoc(ref), name !== 'bookings' && allowed);
        }
        assert.deepEqual(results, expected);
      });
    }
  }
}

test('V001: same practitioner context loses access after target restriction and regains it only after activation', async () => {
  const key = 'v001-transition', author = `${key}-author`, client = `${key}-client`;
  await testEnv.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'users', author), { id: author, role: 'affiliate', activeStatus: 'active' });
    await setDoc(doc(db, 'users', client), { ...clientProfile, id: client, activeStatus: 'active', assignedAffiliateId: author });
    await setDoc(doc(db, 'bookings', key), { ...booking, id: key, clientId: client, affiliateId: author });
  });
  const db = dbFor(author);
  for (const status of ['active', 'pending', 'suspended', 'deactivated', 'active']) {
    await testEnv.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), 'users', client), { activeStatus: status }));
    await (status === 'active' ? assertSucceeds : assertFails)(getDoc(doc(db, 'bookings', key)));
  }
});

test('V001: active admins retain restricted-target access; restricted admins and practitioners cannot bypass status', async () => {
  for (const status of ['active', 'pending', 'suspended', 'deactivated']) {
    const key = `v001-admin-${status}`, client = `${key}-client`, author = `${key}-author`;
    const n = { ...note, id: key, clientId: client, authorId: author };
    const s = { ...summary, id: key, bookingId: key, clientId: client, authorId: author, isSharedWithClient: false };
    await testEnv.withSecurityRulesDisabled(async c => {
      const db = c.firestore();
      await setDoc(doc(db, 'users', client), { ...clientProfile, id: client, activeStatus: status, assignedAffiliateId: author });
      await setDoc(doc(db, 'users', author), { id: author, role: 'affiliate', activeStatus: 'active' });
      await setDoc(doc(db, 'bookings', key), { ...booking, id: key, clientId: client, affiliateId: author });
      await setDoc(doc(db, 'practitionerNotes', key), n);
      await setDoc(doc(db, 'readingSummaries', key), s);
    });
    const revokedAdmin = `${key}-revoked-admin`;
    await testEnv.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'admins', revokedAdmin), { activeStatus: 'suspended' }));
    const admin = dbFor('admin1');
    for (const name of ['bookings', 'practitionerNotes', 'readingSummaries']) {
      await assertSucceeds(getDoc(doc(admin, name, key)));
      await assertFails(getDoc(doc(dbFor(), name, key)));
      await assertFails(getDoc(doc(dbFor(revokedAdmin), name, key)));
    }
    for (const [name, data] of [['practitionerNotes', n], ['readingSummaries', s]] as const) {
      await assertFails(setDoc(doc(dbFor(revokedAdmin), name, `${key}-revoked`), { ...data, id: `${key}-revoked`, authorId: revokedAdmin }));
      await assertFails(updateDoc(doc(dbFor(revokedAdmin), name, key), name === 'practitionerNotes' ? { text: 'Denied' } : { title: 'Denied' }));
      await assertFails(deleteDoc(doc(dbFor(revokedAdmin), name, key)));
      await assertSucceeds(setDoc(doc(admin, name, `${key}-new`), { ...data, id: `${key}-new`, authorId: 'admin1' }));
      await assertSucceeds(updateDoc(doc(admin, name, key), name === 'practitionerNotes' ? { text: 'Admin correction' } : { title: 'Admin correction' }));
      // Assignment alone must never grant another author access.
      await testEnv.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), name, key), { authorId: 'other-author' }));
      await assertFails(getDoc(doc(dbFor(author), name, key)));
      await assertFails(updateDoc(doc(dbFor(author), name, key), { authorId: author }));
      await assertFails(deleteDoc(doc(dbFor(author), name, key)));
      await assertSucceeds(deleteDoc(doc(admin, name, key)));
    }
    // Revoke the caller too, including for an otherwise-active target.
    await testEnv.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), 'users', author), { activeStatus: 'suspended' }));
    await assertFails(getDoc(doc(dbFor(author), 'bookings', key)));
    await assertFails(setDoc(doc(dbFor(author), 'practitionerNotes', `${key}-blocked`), { ...n, id: `${key}-blocked` }));
    await assertFails(setDoc(doc(dbFor(author), 'readingSummaries', `${key}-blocked`), { ...s, id: `${key}-blocked` }));
  }
});
