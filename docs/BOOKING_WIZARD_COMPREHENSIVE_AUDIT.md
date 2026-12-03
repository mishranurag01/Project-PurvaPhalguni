# Booking wizard comprehensive audit — 16 November 2026

This is an implementation and local verification report, not deployment approval. Repository: `/home/anurag/Project-PurvaPhalguni`. Authorized branch: `fix/booking-ui-ux`. Baseline: `3f730ac949f38fc9a2f55ba2a980d022f9f483ea`. Existing `.codex-attachments/` and `.wrangler/` directories were preserved. No clone or worktree was created.

## A. Root causes and corrections

### Birth details: populated fields produced an ambiguous error

**Observed:** the shared wizard validator grouped missing date, impossible date, future date, missing/invalid time, empty location and overlong location into “Complete your birth date, time and birth location.” The reported `19/11/2026` is future relative to `16/11/2026`; populated fields do not make that date valid. The server independently returned an equally ambiguous date/time error. Both compared against a UTC ISO date, which disagrees with the Indian calendar date between midnight and 05:29 IST.

**Source:** baseline `src/shared/bookingWizard.ts:67–77`, `src/domain/bookingValidation.ts:37–40`, and the DOB input's UTC-derived `max`. The cited clock/navigation commits did not modify these validators.

**Correction:** `src/shared/birthValidation.ts` supplies one calendar-only parser, IST “today,” explicit birth-field issues, finite paired coordinate checks, and guarded 12-hour conversion. The wizard and backend call the same validator. Missing, impossible and future dates have different messages; native date selection has a matching maximum. Birth time is stored as `HH:mm`, never converted into a UTC instant. Appointment preferences retain their separate IST-to-UTC transformation. Inline errors use `aria-invalid`/`aria-describedby`; errors focus and center the actual invalid field. Editing the affected birth information clears stale feedback. A fast final browser run exposed a one-frame gap between error rendering and RAF-based focus; focus now runs in the layout commit, including repeated errors.

**Rejection conditions:** empty or non-ISO/impossible/year-zero birth date; date after today in IST; missing or non-`00:00`–`23:59` birth time; empty/over-120-character location; edited-but-unselected location in the UI; nonnumeric/nonfinite/out-of-range coordinates or an incomplete coordinate pair. Existing intention length, consent, account, scheduling, pricing and server identity checks remain enforced. The server retains compatibility with a named location whose coordinates have not yet been resolved; it does not fill in a fallback location.

**Evidence:** shared and server tests exercise missing/future/impossible/leap dates, valid past/today values, IST midnight, midnight/noon/23:59 conversion and invalid/partial coordinates. Browser tests submit missing/future values, assert the exact error and focused field, invalidate an edited location, explicitly reselect a result, and successfully submit valid details. The saved birth time is checked in Firestore.

### Location accuracy: Jaunapur was a postal centroid, not a verified birthplace

**Observed source row:** `public/locations/india/j.json` contains `['Jaunapur','South West Delhi','Delhi','110047',28.5724,77.0274,'1']`, and a separate Jaunapur in Samastipur, Bihar. The dataset README identifies approximate **postal-place** coordinates from a user-supplied GeoNames IN.zip, not exact birthplace geocoding.

**Verification:** the Delhi government's [Education Department directory](https://www.edudel.nic.in/welcome_folder/Directory_to_8th_servey/South/s_2.htm) lists Jaunapur under SOUTH; the [Development Department](https://development.delhi.gov.in/development/south-district) also lists the Jaunapur village hospital under South District. The [Delhi forest gazette](https://evanlekh.eforest.delhi.gov.in/downloads/GAZETTE_NOTIFICATION_SEC_20_SOUTHERN_RIDGE.pdf) identifies “Village Jaunapur, Tehsil Mehrauli, District South Delhi.” These establish the named village/district; they do not establish an exact customer birth coordinate. The gazette download could not be fully retrieved during this audit, so no numerical coordinate was inferred from it.

**Correction:** the known Delhi/PIN-110047 result uses the government district label when selected and omits its unverified postal coordinates. It explicitly says exact coordinates need practitioner review. Bihar remains a separate, explicitly labelled result. Invalid directory coordinate rows are excluded. Editing/clearing removes the previous selection immediately; blur closes the suggestions; keyboard users can move into the list. No similarly named place is selected automatically. Existing records are not rewritten.

**Status:** selection handling is locally verified. **Exact Jaunapur birthplace coordinates remain unresolved** and require an authoritative geocoding/operational review. Other directory entries remain approximate postal coordinates; they are not represented as precise geocoding.

### Light theme regression

**Cause:** `git show 2a0d24ed -- src/components/public/booking.css` shows an appended “scoped matte black / champagne surfaces” section overriding the earlier light shell, headings, cards, summary and inputs, including `color-scheme: dark` and broad utility-class selectors. This followed the payment brief's explicit matte-black requirement, which conflicted with the earlier approved light reference. The three later clock/navigation commits did not restore the palette. It was not a device dark-mode preference.

**Correction:** remove the dark overrides rather than layering further `!important` rules. Keep the six-step layout and give payment components light surfaces, ivory controls, charcoal text and gold accents. Explicit light control color scheme prevents device preference changes. The shared footer is styled light only inside `.booking-shell`. Clock typography is scoped separately because its portal is outside that shell. Small payment labels use a darker gold for readable contrast.

**Evidence:** browser tests check white shell backgrounds under both light and dark preferences at every requested width; responsive captures cover all stages. The gallery includes the exact baseline stylesheet replayed on the current service DOM, clearly labelled as a theme replay, and repaired screenshots. Source history establishes the original regression independently of screenshots.

### Clock popup, gestures, focus and scroll isolation

**Cause:** `836e8804` moved the popup into a viewport portal but retained a plain `div role=dialog` without initial focus or containment. The baseline browser captured focus still on the background trigger. `3f730ac9` added overflow hiding and 22px animations, but React wheel handling did not prevent native scrolling; a large wheel event could apply many `/35` increments. Keying the entire reel remounted focused buttons on each movement. Overflow-only locking is insufficient for reliable mobile scroll isolation.

**Correction:** use a top-layer native dialog plus explicit first/last Tab wrapping; restore the trigger focus on close. Save and restore the body's previous styles and exact scroll position while fixing it in place. Wheel listeners are explicitly non-passive and prevent default scrolling; delta modes are normalized, movement is bounded to one value per accepted event with a 100ms gate, and touch swipes make one directional step. The reel animates a full measured row (56px normally, 44px in short viewports) using Web Animations without replacing its interactive nodes; reduced-motion preference bypasses movement. Cancel/Escape leave the saved value intact, reopening initializes from that value, and Set uses the shared conversion.

**Evidence:** Chromium tests check seven widths and 768×360 landscape, bounded wheel movement, moving animation, CDP touch input, arrows, Tab/Shift+Tab, Escape, Cancel, saved time, viewport containment, background wheel isolation, body-style restoration and restored focus. An initial native-dialog-only attempt failed the last-control Tab check; explicit wrapping corrected it. A final resize check exposed short-landscape action clipping; compact 44px rows/gaps keep both actions visible at 768×360, and the test waits for resized dialog geometry before asserting bounds. Physical iOS/Android behavior remains an operational verification item.

### Stage navigation and retained footer offsets

**Cause:** public views share the same URL. `1a4c06fd` reset the parent viewport while service selection and header/footer handlers still started smooth scrolling. The child reset in `3f730ac9` went to page top rather than its heading and could compete with parent/lazy-render timing. Public tabs replaced identical-URL history entries; preselected service entry bypassed the normal history path. A recovery-link transition could remove its `?booking=` parameter before the wizard read it.

**Correction:** service entry uses the normal navigation function; booking/services transitions use immediate scrolling and redundant smooth calls are removed. Public tab changes get distinct history states, refresh restores a valid public tab, and validated opaque booking references survive entry. The wizard owns heading focus and scrolling after its stage renders, with sticky-header clearance, including account-view changes. Ordinary field edits are not scroll-effect dependencies. The parent keeps responsibility for Services only.

**Evidence:** actual production-bundle App tests enter from the deeply scrolled home service carousel and Services page at 320/375/768/1440, verify visibility after a late-scroll window, exercise Back/Forward and refresh, and retain a recovery URL. Wizard checks cover Continue/Back, precise validation focus, account modes, payment/receipt transitions and interrupted-payment reloads. Unsaved sensitive consultation fields remain memory-only and reset on a full reload; only opaque submitted-booking recovery references persist.

### Free booking exposed inconsistent demo pricing

**Observed:** the new free-service browser flow returned “Service pricing requires administrator review.” `DEMO_SERVICES` displayed Cartomancy at ₹0 but omitted `activeTier`; the trusted pricing function therefore selected discounted ₹399. Prior paid-only submission testing missed this mismatch.

**Correction:** explicitly select the existing festive ₹0 tier in the fictional demo catalog. No live catalog, service locks or pricing validation was changed. A unit test checks both requestable demo prices against server pricing. The complete free browser flow now reaches the zero-value acknowledgement without creating a paid receipt or offering UPI payment.

### Optional field was displayed but never submitted

The existing Gender control and review row were backed only by local component state; neither the request payload nor accepted server schema contained this field. Keeping it implied that entered data would be used even though it was discarded. The unsupported optional control/review row was removed, matching the requested birth-date/time/location/intention form and avoiding unnecessary collection of personal data. No required field or stored record was removed. Browser coverage verifies that this unsupported input is absent.

### Current implementation reference points

| Concern | File and line |
| --- | --- |
| Calendar/date/time and birth issues | `src/shared/birthValidation.ts:2`, `:7`, `:15`, `:21` |
| Server birth validation | `src/domain/bookingValidation.ts:34` |
| Bounded wheel listener | `src/components/public/BookingWizard.tsx:94` |
| Modal/body/focus lifecycle | `src/components/public/BookingWizard.tsx:270` |
| Stage heading scroll | `src/components/public/BookingWizard.tsx:385` |
| Invalid-field focus in layout commit | `src/components/public/BookingWizard.tsx:415` |
| Directory validation and location selection | `src/components/public/IndiaBirthLocation.tsx:27`, `:106` |
| Light surfaces and short-viewport clock | `src/components/public/booking.css:495`, `:672` |
| History/recovery and service entry | `src/context/PracticeContext.tsx:116`, `:366` |
| Free demo tier | `src/services/demoData.ts:232` |

## B. Files changed

- `src/shared/birthValidation.ts`: shared calendar, time conversion and field-level birth validation.
- `src/shared/bookingWizard.ts`: reuse birth validation and retain selected-location/coordinate state.
- `src/domain/bookingValidation.ts`: matching server rules and coordinate-pair rejection.
- `src/components/public/BookingWizard.tsx`: error focus, native modal, gesture isolation/animation, focus restoration and stage heading navigation.
- `src/components/public/IndiaBirthLocation.tsx`: stale-selection/blur/keyboard handling, directory-row checks and explicit unresolved Jaunapur coordinates.
- `src/components/public/booking.css`: remove dark regression, unify light payment/footer/modal surfaces and modal sizing.
- `src/context/PracticeContext.tsx`: consistent service navigation, tab history/refresh and retained opaque recovery links.
- `src/App.tsx`: avoid parent/child competing booking scroll resets.
- `src/components/public/PublicHeader.tsx`, `PublicFooter.tsx`: remove redundant smooth scrolling from booking/services entry.
- `src/services/demoData.ts`: make the existing zero-price demo tier explicit.
- `src/tests/bookingWizard.test.ts`, `bookingValidation.test.ts`: shared/server edge cases and demo pricing regression.
- `src/tests/renderWake.test.tsx`: verify the new delegated wake/navigation path and preserve the disabled-service gate.
- `scripts/testBookingWizardBrowser.ts`: seven-width and landscape checks, modal interaction/focus, birth errors and successful free/paid flows.
- `scripts/testBookingNavigationBrowser.ts`: actual built-App navigation/history/recovery checks.
- `package.json`: runnable navigation browser check.
- `docs/BOOKING_WIZARD_COMPREHENSIVE_AUDIT.md`: root causes, results, limits and delivery information.
- `docs/booking-audit/GALLERY.md`, `verification.json`, `MANIFEST.sha256`, `logs/*`, `pdf/*`, `screenshots/*`: the original 104-capture matrix, six logs, two PDFs and review metadata. Fourteen representative screenshots are retained; the manifest lists every current gallery artifact and checksum.

Payment handlers, receipt authorization/PDF implementation, gateway scaffolding and Firestore rules were **not modified**. Existing trusted-price, owner, admin, bank-evidence, idempotency and replay controls are tested as part of the full suite.

## C. Verification results

All final commands completed successfully. Counts below are from archived logs, not inferred from compilation.

| Verification | Pass | Fail | Skip / cancelled | Evidence |
| --- | ---: | ---: | ---: | --- |
| `npm run lint` (repository TypeScript `tsc --noEmit`) | successful | 0 diagnostics | 0 | [Type check](booking-audit/logs/type-check.log) |
| Public `npm run build` | successful | 0 | 0 | [Public build](booking-audit/logs/public-build.log) |
| Admin `npm run build:studio` | successful | 0 | 0 | [Admin build](booking-audit/logs/admin-build.log) |
| Main `npm test` Node tests | 384 | 0 | 0 / 0 | [Full tests](booking-audit/logs/full-tests.log) |
| Security suite, invoked by `npm test` | 53 | 0 | 0 / 0 | Same full log |
| `npm run test:rules` | 121 | 0 | 0 / 0 | Same full log |
| Full wizard Chromium scenario groups | 14 | 0 | 0 | [Wizard browser](booking-audit/logs/wizard-browser.log) |
| Actual built-App navigation groups | 4 | 0 | 0 | [Navigation browser](booking-audit/logs/navigation-browser.log) |

**558 automated tests and 18 browser scenario groups passed.** The earlier focused 25-test run and repeated targeted/browser runs are subsets and are not added again. The repository has no separate ESLint script; its `lint` command performs TypeScript checking. Expected `PERMISSION_DENIED` and rule-evaluation-denied messages in negative security tests are not failed assertions. Existing build chunk-size warnings remain documented.

**Browser matrix:** 320, 360, 375, 430, 768, 1024 and 1440px portrait widths (950px height), every stage and account/payment variants; clock additionally at 768×360 landscape. Actual App entry/history checks run at 320/375/768/1440×900, with reduced motion at 320/768 and normal motion at 375/1440. Both light and dark color preferences retain the light booking shell. The clock tests exercise real Chromium wheel, keyboard and CDP touch input, inspect animation, verify reduced-motion suppression, and check that background element geometry stays stationary. Landscape checks include both action bounds. Focus errors, field correction, no reset while editing, stage transitions, pending/verified payment reloads, PDF download and print all run in the authenticated emulator flow.

**Payment coverage:** tests include existing QR availability/hash/destination, exact ₹9 matching, other-price mismatch prevention, URI encoding, mobile fallback copy, durable initiation/retry, claim idempotency, duplicate booking prevention, unauthorized verification, mismatched amount/reference, independent bank reconciliation, rejected/expired recovery, pending versus verified receipts, free acknowledgements, owner-only PDF/print, disabled gateway and webhook replay/attempt binding. The browser deliberately uses ₹499 frontend catalog data and a ₹9 trusted backend promotion to verify that payment follows server pricing.

**Execution environment:** official Firebase Auth and Firestore emulators, `demo-purvaphalguni`, isolated loopback ports 19099/18080. Existing local services on 9099/8080 were preserved. The local wrapper used the cached official emulator implementations, credential guards, a 512MB Java heap and two active processors; the test command was `npm test && npm run test:rules && node --import tsx scripts/testBookingWizardBrowser.ts --emulators`. Type checking used `GOMEMLIMIT=384MiB GOGC=50 GOMAXPROCS=2`; builds/tests used `GOMAXPROCS=2`, one Node test file at a time and one Chromium worker. Builds, type checks and browser suites ran sequentially. Memory/disk were monitored; the machine has about 4GB RAM and 81GB disk available. No production Firebase project or live payment was used. Standard reproduction can use the repository's demo-only Firebase emulator tooling with `npm test`, `npm run test:rules`, `npm run test:booking:browser -- --emulators`, and `npm run test:booking:navigation:browser` after building.

**Non-green attempts, all investigated:** an early browser process terminated with exit 143 (cause unestablished, not counted as passing); initial local authentication needed a setup retry; the native-modal-only Tab check failed and led to explicit wrapping; the free flow exposed the demo-tier mismatch; the first full suite had **383 pass / 1 fail / 0 skip out of 384**, because its wake-wiring assertion expected the old direct call. That assertion now verifies the delegated path and the disabled-service guard, and the full suite was rerun successfully. A navigation test initially expected service selection for a recovery URL, but the product correctly opens sign-in; its expectation was corrected. Final fast checks also exposed RAF focus timing and transient/short-landscape geometry, which led to layout-commit focus, settled-geometry assertions and compact clock sizing. None of those incomplete runs is presented as the final green result.

## D. Screenshots

[Open the curated screenshot gallery](booking-audit/GALLERY.md). The original Chromium run generated 104 captures covering every stage and all seven widths, plus the landscape clock. Fourteen representative images remain; redundant viewport/state PNGs were removed while the original verification counts and logs were retained. Images use fictional emulator customers and synthetic bank evidence. No real transaction was made. The baseline theme image replays the `3f730ac` stylesheet; baseline clock focus was captured before its functional repair. Raw local captures are in `/tmp/booking-wizard-browser/`.

## E. Outstanding operational risks

- Exact Jaunapur coordinates require authoritative review; the known postal centroid is deliberately omitted. Directory-wide geocoding accuracy has not been certified.
- Headless Chromium does not emulate the physical Android/iOS virtual keyboard, native date picker, browser chrome, accessibility services or installed UPI apps. Real devices/Safari need final touch, keyboard-resize and app-cancellation acceptance checks.
- Emulator bank evidence is synthetic. No real UPI payment, merchant configuration, bank import, live reconciliation or tax/business configuration was activated or verified.
- Merchant and receipt business environment values must be configured privately: `BOOKING_UPI_ID`, `BOOKING_UPI_MERCHANT_NAME`, authorized `STUDIO_UPI_ACCOUNT_IDS`, `RECEIPT_BUSINESS_NAME`, `RECEIPT_BUSINESS_ADDRESS`, `RECEIPT_TAX_DETAILS`, optional `RECEIPT_FONT_PATH`, trusted Firebase Admin identity and the existing backend enablement. The approved QR destination remains unchanged. No credentials were invented or committed.
- Google/Apple operational authentication depends on external provider configuration. Apple remains accurately unavailable; no provider was enabled.
- Gateway infrastructure remains disabled. Neither UTR submission nor app launch/return verifies a payment. Paid receipts still require independent matching bank evidence; payment does not confirm an appointment.
- Build chunk-size warnings are existing performance observations, not hidden test failures. No unrelated dependency or site-theme migration was attempted.

## F. Final issue classification

| Issue | Classification | Practical limit |
| --- | --- | --- |
| Precise birth validation, calendar/AM-PM handling and error focus | **Fixed and verified** | Shared/server tests and Chromium progression |
| Stale/cleared selection and invalid coordinates | **Fixed and verified** | Explicit named selection; finite paired coordinates |
| Exact Jaunapur coordinates | **Unresolved** | Known low-confidence coordinates withheld; authoritative geocoding review required |
| Light booking theme | **Fixed and verified** | Both browser color preferences and all requested widths |
| Clock animation, focus, scroll isolation and landscape controls | **Fixed but awaiting operational verification** | Chromium checks pass; physical Android/iOS/Safari and virtual keyboard still need acceptance |
| Public entry, stage navigation, Back/Forward and payment refresh | **Fixed and verified** | Actual App and authenticated fixture browser evidence |
| Unsupported optional Gender input | **Fixed and verified** | Removed discarded-only field; required details retained |
| Free and paid six-stage workflow | **Fixed and verified** | Demo Firebase/backend; no real money moved |
| Payment/receipt authorization and disabled gateway | **Fixed and verified** (preserved controls) | 558-test suite and synthetic-bank browser evidence |
| Live UPI/bank/provider/receipt configuration | **Fixed but awaiting operational verification** | Existing infrastructure requires real configuration and bank operating process |

The local implementation is verified within these limits. This is **not an unconditional production-readiness sign-off** while exact location and physical-device/live-service verification remain outstanding.

## G. Git delivery

Branch: `fix/booking-ui-ux`. No push, merge or deployment authorized or performed. Implementation commit: `770df0c793f9286d54a3e9111472ebb9aeb73e49`.

The separate audit/evidence commit is identified in the delivery response (and by `git log -1 --format=%H -- docs/BOOKING_WIZARD_COMPREHENSIVE_AUDIT.md`). After delivery, tracked source and evidence are clean. The original untracked `.codex-attachments/` and `.wrangler/` directories remain preserved. No temporary browser fixture is left in the repository. Nothing was pushed, merged or deployed.
