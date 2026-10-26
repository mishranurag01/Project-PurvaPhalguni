# Peter booking — production integration checklist

The five-step booking wizard is UI-only until this checklist is complete. Do not accept real clients yet.

## Existing implementation boundaries
- The public wizard is in `src/components/public/BookingWizard.tsx`.
- Cartomancy seed pricing is in `src/services/demoData.ts`. Existing browser-persisted service settings can override seed prices; migrate the persisted service catalog and validate the final price on the server.
- Place suggestions use Open-Meteo geocoding; coverage and usage terms must be checked. Do not treat returned timezone identifiers as historical UTC offsets.
- The schedule currently shows *preferred* times, not real availability.
- Booking submission is intentionally disabled: no fake confirmations or charges.

## Backend recommended for the existing Firebase project
1. Enable Firebase Authentication (Google and email/password) and use the signed-in UID as the booking owner. Never accept a clientId supplied by the browser.
2. Use Cloud Firestore for `services`, `practitionerAvailability`, `bookings`, `consents`, and `notificationOutbox`. Validate Firestore rules with emulator tests. Keep server-only booking and payment state changes behind privileged functions.
3. Implement authenticated server endpoints or Cloud Functions for availability lookup and booking creation. On creation, use a Firestore transaction to atomically reserve the slot and prevent duplicate bookings. Separate online from in-person capacity. Assign a qualified active practitioner based on availability.
4. Store consultation mode, time zone, UTC appointment instant, service snapshot and server-calculated INR price. Cartomancy must be ₹0 in authoritative server pricing. Do not trust client-side totals.
5. Store the exact consent version, text/policy reference, server timestamp, user UID, service, and explicit checkbox acknowledgments. Consent must be recorded before any booking/payment authorization.
6. For ₹0 sessions, confirm only after server-side availability and consent checks. For paid sessions, create a payment order server-side, verify signed provider webhooks and amount/currency, then transition to confirmed. Never store card number, CVC, or expiration in Firestore or browser storage.
7. Send email and WhatsApp notifications via approved providers from the backend after confirmation. Do not expose a private practice address publicly. Keep address in protected server configuration; send it only to the confirmed recipient. Collect appropriate WhatsApp opt-in and comply with template and messaging requirements. Until configured, do not claim notifications were sent.
8. Resolve historical birth timezone using a reliable timezone database and date-aware conversion. Geocoding alone does not provide historical birth-time offsets. Offer a manual verification path for missing places.
9. Test authentication, privacy rules, slot collisions, ₹0 bookings, paid success/failure/refunds, notifications, and responsive accessibility. Run `npm run build` and repository test suites in CI before merging Peter to J.A.R.V.I.S.

## Configuration needed from the owner
- Approved consultation locality and private in-person address (server-side only)
- In-person/online working hours, practitioner skills, holidays and capacity
- Payment provider account and server-side credentials (never share secrets in chat or commit them)
- WhatsApp Business messaging provider, sender and approved templates
- Email delivery provider/domain verification
- Final consent/privacy policy and data retention decisions

## Release gates
Do not deploy the current wizard as production-ready. Keep the booking-submit action disabled until server integration, verification and end-to-end testing are complete.
