# Booking audit screenshots

The original authenticated Chromium audit generated 104 PNG captures across seven portrait widths, booking stages, account/payment states, clock viewports, and production navigation. This gallery keeps 14 representative images; the other 90 repeated development captures were removed after the matrix results were recorded in the report and logs.

All customer accounts, consultation data, bank evidence, and receipt details are fictional emulator fixtures. No real payment was made. The ₹499 frontend Astrology catalog and ₹9 backend promotion intentionally exercise server-authoritative pricing. A paid receipt does not confirm the appointment.

## Before and after

The dark baseline replays the exact `3f730ac` stylesheet on the service DOM. It is a stylesheet comparison, not a fresh historical checkout.

| Baseline theme replay | Repaired desktop service page | Repaired mobile service page |
| --- | --- | --- |
| <a href="screenshots/before-theme-replayed.png"><img src="screenshots/before-theme-replayed.png" width="320" alt="Baseline dark stylesheet replay"></a> | <a href="screenshots/1440-service.png"><img src="screenshots/1440-service.png" width="320" alt="Repaired service page at 1440 pixels"></a> | <a href="screenshots/375-service.png"><img src="screenshots/375-service.png" width="180" alt="Repaired service page at 375 pixels"></a> |

## Representative booking stages at 375 pixels

| Stage | Capture |
| --- | --- |
| Preferred appointment | [Date](screenshots/375-date.png) |
| Account creation | [Registration](screenshots/375-register.png) |
| Details and consent | [Validated details](screenshots/375-details-valid.png) |
| Manual UPI payment | [Payment](screenshots/375-payment.png) |
| Verified receipt | [Receipt](screenshots/375-receipt-verified.png) |

The full seven-width matrix and all booking variants remain summarized in [the audit report](../BOOKING_WIZARD_COMPREHENSIVE_AUDIT.md), [verification counts](verification.json), and archived logs below. Individual redundant viewport captures are not retained.

## Error, clock, and production navigation

- [Specific future-date error](screenshots/future-birth-date-error.png)
- Clock baseline captured before functional repair: [before](screenshots/before-clock.png)
- Compact landscape clock with both actions visible: [768×360](screenshots/768x360-clock.png)
- Actual production App navigation: [home entry](screenshots/1440-app-home-entry.png) · [services entry](screenshots/1440-app-services-entry.png)

## Receipt verification

[Verified receipt actions](screenshots/verified-receipt-actions.png) · [Downloaded emulator PDF](pdf/verified-emulator-receipt.pdf) · [A4 print fixture PDF](pdf/receipt-print.pdf)

## Archived verification evidence

[Full tests](logs/full-tests.log) · [Wizard browser](logs/wizard-browser.log) · [Actual App browser](logs/navigation-browser.log) · [Type check](logs/type-check.log) · [Public build](logs/public-build.log) · [Studio build](logs/admin-build.log)

[Complete artifact filename/hash manifest](MANIFEST.sha256)

Manual acceptance is still required for the native OS calendar, physical-device virtual keyboard, and real UPI provider/app behavior. The browser captures use synthetic emulator data only.
