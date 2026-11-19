# Integration booking review — 17 November 2026

Scope: `integration/booking-ui-ux-into-vision`. This is an independent source, browser and emulator review of the merged implementation. No production data, payment destination, security rule, retention policy or protected branch was changed. Local fixtures use the demo Firebase project. This report distinguishes implementation checks from live-service certification.

## Findings and corrections

| Finding before review | Classification / severity | Correction |
| --- | --- | --- |
| Phone entry removed letters and truncated long numbers, potentially changing the intended contact | Broken / major | Preserve the entered value within the server's draft field limit; validate and focus an inline error instead of transforming it |
| Birth-time numeric editor silently reverted invalid values | Broken / major | Keep the invalid entry visible, explain its range and block Set time until corrected or explicitly cancelled |
| Draft persistence failure during conversion was labelled an account-refresh failure | Broken / major | Keep the actual draft error and block conversion following save failure |
| Open tabs showed neither a definitive saved state nor live draft expiry | Partial / major | Explicit saved, saving, failed and expired states; expiry disables conversion and autosave; recovery control explains unsaved changes will be lost |
| Draft reference lacked a copy control; missing Clipboard API could throw in payment reference copying | Partial / minor | Copy controls with accessible status and manual-copy fallback |
| Account changes could leave the previous recovery list visible while fetching the new one | Partial / major | Clear the list and birth-time dialog on identity change; reject payment responses arriving for a different account |
| Payment action waited for an artificial 1.6-second animation | Visually/behaviorally inconsistent / minor | Show actual request progress immediately; retain request locking and server idempotency |
| Payment page copy implied its second Continue action started the payment window | Misleading / major | Explain that the persisted deadline began at Save Booking; display the exact deadline for paid bookings |
| Free bookings passed through a Payment screen and payment-oriented acknowledgement wording | Partial / moderate | Save Free Booking leads directly to a free acknowledgement; no UPI or paid receipt |
| Summary stopped sticking in desktop windows below 800px tall; payment summary never stuck | Partial / moderate | Both summaries remain sticky and scroll internally within desktop viewport height |
| Dark draft notice dominated the otherwise quiet ivory booking form | Visually inconsistent / minor | Use an ivory status panel with champagne borders, inside the form column; center QR within its payment panel |
| 1024px header navigation split words into fragments despite passing overflow checks | Visually inconsistent / moderate | Use the existing compact menu for booking at 1024–1279px; preserve the shared header and prevent desktop word wrapping |
| Pending UTR view exposed a duplicate disabled acknowledgement action during this review | Broken / minor | Hide the redundant payment-start action after instructions or a claim are available |
| Full-App browser tests targeted an obsolete cookie button | Broken test harness | Use the current reject-optional and Consultations & Plans controls and assert the real shared footer colors at all seven widths |

## Requirements coverage

“Working” means inspected implementation plus relevant local automated/browser coverage, not a claim that live configuration or real bank operations were exercised.

| Requirements | Assessment after corrections | Evidence / qualification |
| --- | --- | --- |
| 1–3, 5–10 | Working locally | Six-stage flow, responsive form/summary, practitioner, editing/navigation, shared header/footer. Browser checks cover 320, 360, 375, 430, 768, 1024, 1440px. Footer must compute to #090909 with #D9A87B headings. Screenshots are inspected separately from assertions. |
| 4 | Working as an appointment **request** | Catalog controls price/duration/enabled services. Times are labelled preferences, subject to administrator availability confirmation; the system does not pretend to provide live slot reservations. |
| 11–16 | Working locally | Shared birth validation and server validation; inline birth/contact/date errors, preserved invalid phone/time input, accessible dialog and step focus, preserved back-navigation values. Phone is optional unless WhatsApp follow-up is selected. |
| 17, 19, 21–22 | Working locally | Email registration/sign-in, profile and consent gates, verification, explicit disabled Apple control, owner checks, account-change isolation. |
| 18 | Implemented; live verification outstanding | Google popup/provisioning and error handling inspected. No real Google account was used. |
| 20 | Working within documented limits | Authenticated drafts recover from the server. Anonymous form details are held in memory; refresh before registration or before a save commits can lose unsaved data. No additional anonymous sensitive persistence was added. |
| 23–30 | Working locally | Public-reference reservation, replay and legacy-repair paths; no internal-ID display fallback; draft/payment copy; persisted/cached reference recovery on payment failure. Legacy collisions fail for administrator review rather than rebinding records. |
| 31–40 | Working locally | One-second debounce, serialized saves, revision conflicts, immutable initial 24-hour deadline, TTL tombstones, atomic conversion, uncertain-response recovery. Live expiry feedback added. Failed/conflicting saves require recovery; they never overwrite a newer draft. |
| 41 | Working | No new browser persistence for anonymous contact/birth/intention fields. |
| 42–50 | Working locally | Explicit save, same-reference transactional conversion and retries, persisted 30-day payment deadline, expired/failed-refresh instruction removal. Free action is labelled separately. |
| 51 | Partially verified | Existing exact-₹9 QR asset and desktop/mobile control distinction tested; real mobile OS/UPI-app handoff still requires device testing. For other amounts the existing safety rule uses the exact-amount UPI URI/manual destination instead of displaying the mismatched ₹9 QR. |
| 52–54 | Working locally | Pending UTR preservation, replay protection, independent bank evidence, administrator reconciliation and verified HTML/PDF receipt references. No real payment or bank import performed. |
| 55 | Working locally | Free booking acknowledgement bypasses payment; appointment approval remains separate. |
| 56–59, 63 | Working locally | Authenticated GET/PUT routing, configured API base, ownership, consent, schema checks, budgets and transactions retained. No security controls weakened. |
| 60 | Configured in repository; deployment verification outstanding | `firestore.indexes.json` already includes recovery index and `bookingDrafts.expireAt` TTL. Production index readiness and ACTIVE TTL policy must be checked during deployment. |
| 61–62 | Working by design | TTL applies only to drafts; financial records, unresolved claims/disputes and audit evidence are not automatically deleted. No retention-policy change. |
| 64 | Working failure behavior locally; live wake-up unverified | Bounded network requests, explicit retry/recovery and unchanged idempotency. Local network-failure tests cannot certify Render cold starts. |
| 65–71 | See verification results below | Automated checks plus actual screenshots, including payment and receipt states. Live-provider limitations remain explicit. |
| 72 | Branch corrections completed; release checks remain | No merge into VISION or deployment performed. External configuration/device checks below remain release gates. |

## Verification results

- Full emulator-backed `npm run test:all`: **401 application + 53 security + 121 Firestore rules tests passed**, zero failures/skips. Log: `/tmp/booking-audit-tests.log`.
- Focused booking/validation/payment/receipt rerun after input changes: **28 passed**, zero failures/skips. Log: `/tmp/booking-audit-focused-final.log`.
- Final lint, build and browser results are appended below. Logs and screenshots are local artifacts; they contain only synthetic test records.

Failure history: the initial full-App run failed on the obsolete “Necessary Only” cookie selector, then on the renamed “Services & Plans” footer selector. Both harness selectors were updated to the current controls. The first authenticated run passed validation, recovery, save-failure, expiry, QR/device and network-failure checks, then caught two “View acknowledgement” controls after UTR submission. The redundant disabled action was removed in the product; the test was not weakened to choose an arbitrary duplicate. Subsequent screenshots also exposed fragmented 1024px header labels, now corrected with the existing compact menu.

## Remaining release checks

1. Verify the recovery composite index is ready and the draft TTL policy is ACTIVE in the intended Firebase project. The emulator does not execute the production TTL worker. Follow the existing lifecycle-audit deployment notes; do not add TTL to payment or audit collections.
2. Exercise Google sign-in, verification-email delivery and reauthentication on the deployed allowed domains with a designated test account.
3. Verify the unchanged merchant configuration and real Android/iOS UPI-app handoff. Scanning or submitting a UTR must never mark payment paid; use approved test evidence for reconciliation.
4. Exercise a deployed API cold start/outage and receipt business/font configuration. Do not issue a paid receipt without independently verified evidence.

No unresolved local test failure should be represented as a pass; failure history and final results are appended below.

Resume verification: restored the prior WIP stash onto the authorized integration branch without dropping the backup stash or modifying VISION. The final authenticated browser run passed (exit 0), including receipts, reconciliation and free bookings (`/tmp/booking-audit-auth-browser-final.log`). The additional runtime test failed during Firebase emulator account creation with a network timeout, before exercising the browser. A later navigation rerun exposed an autoplay-sensitive carousel locator; the harness now hovers the gallery and explicitly focuses Cartomancy before booking. Its rerun is recorded in `/tmp/booking-resume-navigation.log`. Do not treat the runtime timeout as a passing check.

Fresh resume build passed. Corrected full-App navigation rerun passed all seven widths, zero failures/skips, including footer colors, overflow, history and refresh. Additional full-stack runtime verification remains outstanding after the emulator account-creation timeout; no live-provider certification or merge is claimed.

## Final commit review (GPT-6.1 Sol)

Reviewed the preserved source/test diff on `integration/booking-ui-ux-into-vision`; no additional confirmed product defect required a change. Fresh `npm run lint`, the 28 focused booking/validation/payment/receipt tests, and `git diff --check` passed. The earlier full application/security/rules suites, authenticated browser lifecycle and seven-width navigation checks were retained as evidence and not unnecessarily repeated. The additional runtime browser test is not certified: its prior attempt timed out creating a local emulator account before browser execution. This does not supersede the passing authenticated lifecycle test.

Ready for human UI review. Production recovery-index readiness/TTL activation, Google sign-in and email delivery, Render cold starts, real-device UPI handoff, and deployed receipt configuration remain release checks. Commit scope contains only booking source, related browser tests and this report; attachments, Wrangler state, generated files and logs are excluded. No push, merge or deployment was performed.
