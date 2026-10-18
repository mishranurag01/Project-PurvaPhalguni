# Firestore Security Specification - PurvaPhalguni Sanctuary

## 1. Data Invariants
1. **Default-Deny Catch-All**: All root documents and unmatched paths deny read and write unconditionally (`match /{document=**} { allow read, write: if false; }`).
2. **Identity Integrity**: Users can never forge their own `id` or `uid`. On document creation or update, `incoming().id` or `authorId` must match `request.auth.uid`.
3. **Role Elevation Immunity**: Non-admin users cannot alter their own `role` or write to the `/admins/` collection. User profile updates by self restrict affected keys to personal non-privilege fields.
4. **Practitioner Note Privacy**: `practitionerNotes` are strictly confidential clinical observations. They can never be read or listed by clients, even if the client is the subject of the note.
5. **Client Private Isolation**: A client may only read their own profile, their own bookings, and reading summaries where `clientId == request.auth.uid && isSharedWithClient == true`.
6. **Practitioner Assignment Rule**: An affiliate practitioner can only read or manage bookings and summaries for clients explicitly assigned to them or where `affiliateId == request.auth.uid`.
7. **Reading Summary Access Gate**: Unshared reading summaries (`isSharedWithClient == false`) are strictly hidden from clients.
8. **Direct Message Integrity**: Only participants (`senderId == request.auth.uid || recipientId == request.auth.uid`) may read messages. Messages cannot have their sender forged.
9. **No Blanket Reads**: Every list operation must evaluate `resource.data` against `request.auth.uid` or an admin authorization document.

---

## 2. The "Dirty Dozen" Malicious Payloads

1. **Payload 1: Identity Spoofing in User Creation**
   - Attempt: User `attacker-uid` attempts to create `/users/victim-uid` with `{ id: "victim-uid", email: "victim@example.com", role: "client" }`.
   - Expected: PERMISSION_DENIED.

2. **Payload 2: Self-Promotion to Admin**
   - Attempt: Client `client-1` attempts to update `/users/client-1` with `{ role: "admin" }` or insert into `/admins/client-1`.
   - Expected: PERMISSION_DENIED.

3. **Payload 3: Client Snooping on Other Client Profile**
   - Attempt: Client `client-1` attempts `get` or `list` on `/users/client-2`.
   - Expected: PERMISSION_DENIED.

4. **Payload 4: Client Attempting to Read Practitioner Private Notes**
   - Attempt: Client `client-1` attempts `get` or `list` on `/practitionerNotes/note-1` where `clientId == "client-1"`.
   - Expected: PERMISSION_DENIED (Practitioner notes are strictly internal).

5. **Payload 5: Practitioner Reading Unassigned Client Bookings**
   - Attempt: Affiliate `practitioner-2` attempts to get booking `/bookings/booking-1` assigned to `practitioner-1`.
   - Expected: PERMISSION_DENIED.

6. **Payload 6: Client Accessing Unshared Reading Summary**
   - Attempt: Client `client-1` attempts to read `/readingSummaries/summary-1` where `isSharedWithClient: false`.
   - Expected: PERMISSION_DENIED.

7. **Payload 7: Forged Direct Message Sender**
   - Attempt: User `attacker-uid` creates a direct message with `senderId: "dr-ananya"`.
   - Expected: PERMISSION_DENIED.

8. **Payload 8: Shadow Field Injection (Denial of Wallet / Schema Pollution)**
   - Attempt: User writes a booking with undeclared shadow field `{ evilPayload: "x".repeat(500000) }`.
   - Expected: PERMISSION_DENIED (Validation helper rejects non-conforming keys).

9. **Payload 9: Unauthenticated Read Attempt**
   - Attempt: Anonymous or unauthenticated request to `/users/client-1` or `/bookings/booking-1`.
   - Expected: PERMISSION_DENIED.

10. **Payload 10: State Bypass on Cancelled Booking**
    - Attempt: Non-admin modifies a completed or cancelled booking.
    - Expected: PERMISSION_DENIED.

11. **Payload 11: Direct Message Interception by Third-Party**
    - Attempt: User `user-3` attempts to get `/messages/msg-between-1-and-2`.
    - Expected: PERMISSION_DENIED.

12. **Payload 12: Admin Document Tampering**
    - Attempt: Non-admin writes to `/admins/attacker-uid`.
    - Expected: PERMISSION_DENIED.
