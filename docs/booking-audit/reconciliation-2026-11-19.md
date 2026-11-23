# Booking / VISION reconciliation — 19 November 2026

Status: **PAUSED FOR APPROVAL — D-004 persisted financial configuration discrepancy**. Candidate merge commit f62626edeec5115fed2434725eac15f74079a988 is on the reconciliation branch only. VISION remains unchanged.

## Provenance and authorization

Fresh fetch: target `01f1a94d25d817cb1f6e64adce9d9f15223a6ac3`, source `7cf5712cd04abd7280bc7c2682a2bf69d10574c7`, common ancestor `f811b1cc228ccab5e1b392ab7264f51bbaf081f2`. VISION has 82 unique commits and integration 93. The source checkout has no tracked edits and retains untracked `.codex-attachments/` and `.wrangler/`. Work occurs in an isolated worktree on `integration/booking-vision-reconciliation`, created from current origin/VISION. Main and J.A.R.V.I.S are untouched.

The user approved D-001 and D-003 as progressive three-tier promotional pricing, superseding both proposed single-reference policies; approved D-002 as booking-only typography; and authorized a final merge only after all required checks pass and no new substantive discrepancies remain. No production Firebase configuration/data changes or deployment is authorized.

Full histories and three-way file manifests are in `reconciliation-file-manifest.json`. That manifest records the original 19 November merge snapshot, not the current asset inventory; subsequent screenshot curation is documented in `GALLERY.md` and `MANIFEST.sha256`. The merge has one conflicted file, `PublicHeader.tsx`, containing three conflict regions. App.tsx and SixfoldJourney.tsx merge textually; their resulting behavior still requires review and tests.

## Pricing investigation and policy

Actual integration App reproduction at 1440px showed no `<s>` elements in the carousel. The local API was unavailable (503) and the bundled fallback catalog has both reference flags disabled for all six services. Rendering cannot legitimately override saved false visibility flags. Public projection allowlists preserve activeTier and both flags, and the public subscription hydrates the in-memory PracticeStore; Studio writes the same versioned backend catalog. No localStorage pricing cache or catalog rewrite is introduced.

VISION's bundled Cartomancy has `price:0` but omits activeTier, so tier calculation defaults to discounted ₹399. Integration's existing explicit festive tier selects the configured ₹0. The reconciliation preserves that source fix, all original/discounted/festive amounts, and all flags. A subsequent anonymous read of the public persisted catalog found different live values; see D-004 below. No persisted record was overwritten.

The source ServicePrice used service.price for payable, but the utility's independently chosen reference for OFF; other renderers duplicated tier/reference conditions and could show two reference amounts with a percentage calculated from the lower one. These confirmed source defects are corrected using a single model, visionPriceDisplay:

- Original active: payable original only.
- Discounted active: original comparison only when enabled and greater than payable.
- Festive active: enabled original and discounted comparisons above payable, deduplicated and sorted descending.
- OFF uses the highest visible eligible reference and existing visionDiscountPercent/visionRoundPercent. No visible references means no OFF label. Custom rounding intentionally yields **37%**, not conventional 38%, for ₹799 → ₹499; this policy was explicitly preserved.
- Zero is valid and can yield 100% OFF. Invalid payable amounts display unavailable; they never fall back to another configured tier. Missing configuration displays the recorded amount without fabricated references; checkout remains unavailable. Disagreement between recorded price and active tier is visibly flagged and blocks frontend progression as well as existing backend intake validation.
- Invalid/non-descending configurations are reported as “Pricing requires review”; configured values are not rewritten. Only valid, unique references above payable are eligible.

The reusable ServicePrice applies to the homepage six-service carousel, service details, wizard service choices/review/summary, and ClientPortal current-catalog offerings. The current homepage source contains a six-service carousel (with surrounding cards visible), not an independent additional three-card pricing component; every underlying service is covered. Transaction/payment UI uses server snapshots, and receipts continue to reflect independently verified actual payment only. Promotional discounts are not added to financial records.

Pricing amount styles use the existing refund reader's local `Liberation Serif`, Times New Roman, Nimbus Roman, Georgia, serif convention; no external download. Original .8em, intermediate .9em, bold payable 1em, and secondary green OFF wrap naturally. Styles are confined to `.service-price` and its children.

## Three-way reconciliation decisions

| Files / relevant commits | VISION behavior | Source behavior | Combined behavior / risk |
|---|---|---|---|
| App.tsx; target 760ef32, 93d0b4a; source 74588f4, 8614e02 | Dedicated About/resources/legal routes, home anchor restoration, standalone shared navigation | Booking recovery query, Services prefetch, six-stage skeleton, booking shell | Retain both sets of routes/effects and original error boundaries; no wholesale replacement. Compatible (B). |
| PublicHeader.tsx; target 01f1a94, 1629b0c, a5c80d5; source 8614e02 | 2xl navigation, measured arrow, short head/neck, curved shaft/light trail, hero visibility/return and instrument avoidance | Four booking CSS hooks on older header | Resolve each of three conflict regions retaining VISION markup/refs/breakpoints; add hooks only. Add explicit heading null guard required by TypeScript. All arrow logic retained. Approved compatible resolution. |
| SixfoldJourney.tsx; target heading changes; source ca20bed | Services We Offer; tier-based amount | Shared ServicePrice | Keep heading, animations, availability and callbacks; use corrected model/component. Approved D-001/D-003. |
| src/index.css; source 57cbcbe | Existing global fonts/spacing | Unscoped desktop rules, including intro #name/#sub | Global additions removed; booking element line height/wrapping/step tracking moved under .booking-page in booking.css. Intro/global overrides not retained. Approved D-002. |
| BookingWizard.tsx, booking.css, IndiaBirthLocation.tsx, shared validation; source a772bfc, 770df0c, 71296da, 8614e02 | Older unpaid request form | Six-stage flow, IST preferences with legacy UTC support, optional location coordinates, auth/contact/consent, draft recovery and expiry, payment/acknowledgement | Source lifecycle retained with shared promotional prices; no competing post-divergence VISION backend changes. Missing/inconsistent catalog cannot proceed. |
| bookingDrafts.ts, bookingRequests.ts, studio clients; source 71296da | Authenticated idempotent requests | Owner-bound revisioned drafts, reference reservations, atomic conversion, immutable deadline and retry recovery | Preserve source transaction guards. Existing user identity, active status, consent, reference ownership and idempotency are not relaxed. Stale open clients may require reload. |
| customerPayments.ts, manualReconciliation.ts, paymentReceipt.ts, gateway contracts; source 2a0d24e, 71296da | Manual bank-evidence reconciliation | Customer UTR claims, pending preservation, durable deadline/attempts, evidence-based receipt, disabled gateway foundation | Claims never grant paid status. Expiry hides instructions, does not delete financial records. Free flow produces acknowledgement, not paid receipt. Actual verified amount remains server-authoritative. |
| deploy/staging/policy.ts, proxy.ts | Strict route/method/content-type forwarding | Draft/payment routes and authenticated, marked receipt HTML/PDF forwarding | Keep exact path/method/marker/type checks, body limits and authorization forwarding; verify denial tests. |
| firestore.indexes.json | Existing indexes; no TTL configuration | Recovery composite index and draft-only expireAt TTL/index exemptions | Repository declaration retained; NO index deployment, TTL activation, rules deployment or data migration. Financial collections have no TTL. |
| package/lock, tsconfig, scripts/tests | Existing build/security scripts | PDFKit receipt dependency; QR test dependencies; booking browser scripts; excludes for generated dirs | Retain additions; restore omitted publicAuthNavigation test in main script. No unrelated dependency upgrades. |
| VISION-only features (manifest) | About, footer, resource/gallery/audio/legal routes, social drag behavior, hero/Observatory changes | No post-divergence changes | Preserve VISION blobs unchanged; no replacement by older source files. |

Other validation changes include a 13-digit total international-phone limit, shared future-birth-date checks, and matching client/server error messages from the approved booking source. Existing consent version and service locks remain. No service amount or saved reference flag is changed by this reconciliation.

## Verification and failure history

Historical reports read: integration-review-2026-11-17.md, lifecycle-audit.md, local-runtime-reference-fix.md, verification.json. Their varying counts describe earlier snapshots, not this candidate. The historical extra runtime account-creation timeout remains a failed historical attempt until a fresh candidate runtime check succeeds.

Fresh logs and captures are under `/tmp/purva-reconciliation-audit/`. Initial focused run: 36/37; new Studio projection test supplied one service to a six-service schema. Fixed the fixture, without relaxing schema. Final new pricing component suite: 17/17. Initial lint exposed an existing nullable-heading access in VISION's header; explicit null guard added. Public and Studio builds pass with pre-existing extensionless-config, runtime font CSS path and chunk-size warnings.

Browser harness corrections retained in history: keyboard cookie acceptance avoids stability timing; exact carousel names disambiguate Cartomancy from Medicine + Cartomancy; wait for public catalog hydration; normalize whitespace around screen-reader labels. None changes product behavior or expected price values. Baseline and candidate are served from actual production builds with the same synthetic public API and external services blocked; this avoids the earlier unsupported development-port setup. External provider failures/images are not certified by these isolated runs.

Initial full suite found a stale VISION refund footer source assertion expecting literal appHref('/refund-policy'), while the current VISION footer maps its links through appHref(target). The assertion now checks the route data and the navigation mechanism, preserving the footer. Affected test rerun is required.

Final suite counts, seven-width results, authenticated lifecycle/runtime outcomes and final branch status will be appended after execution. No unfinished check is a pass.

## Operational release limits

Production recovery index readiness and draft TTL ACTIVE state; Google popup sign-in and verification email delivery; Render cold start; real-device UPI handoff; receipt business/font configuration; and any legacy draft/reference migration remain release checks. No real payment, notification, production customer record write or production migration is part of this verification. Financial retention/holds require an approved records policy. Visibility flags intentionally remain saved configuration: administrators must enable comparison prices if desired; code does not turn disabled promotions on.


## D-004 — persisted catalog differs from approved local/testing offers

**Severity:** High. **Type:** D (financial) and E (public publication availability). **Approval required:** Yes. Pipeline stopped immediately on discovery; no target merge, push or deployment.

**Files / records:** `src/services/demoData.ts`, `scripts/seedStudioEmulators.ts`, `src/services/adminPublic.ts`, `src/services/visionServiceCatalog.ts`, `src/server/adminResources.ts`, `src/server/bookingRequests.ts`, `src/domain/bookingValidation.ts`; persisted public `publicCatalog/vision` and public-read path `publicAdministration/services` in the application's configured project. Relevant history: VISION `01f1a94`, integration `7cf5712`, bundled free-tier fix `770df0c`, public feed architecture `6d4e099`, reconciliation `f62626e`.

**Verified read-only evidence:** An anonymous Firestore REST GET returned publicCatalog/vision with updateTime `2026-10-25T15:59:14.443206Z`. The price-only snapshot is `reconciliation-public-catalog-pricing.json`. No administrative credentials were used. An anonymous GET of publicAdministration/services returned HTTP 403; this does not establish whether the document exists or why it is denied. No authorization bypass was attempted.

| Service | Persisted recorded amount | Original | Discounted | Festive | activeTier | Flags |
|---|---:|---:|---:|---:|---|---|
| Cartomancy | ₹299 | ₹399 | ₹299 | ₹0 | absent (utility defaults discounted) | both true |
| Astrology | ₹499 | ₹799 | ₹499 | ₹499 | absent (utility defaults discounted) | both false |

**VISION behavior:** Bundled Cartomancy is recorded ₹0 but defaults to discounted ₹399 for display. Its live public catalog instead records a consistent discounted ₹299. Existing frontend subscription consumes publicAdministration documents/API fallback, while intake pricing reads publicCatalog/vision. The legacy subscribeVisionCatalog helper is not the active PracticeContext subscription.

**Integration/candidate behavior:** Bundled Cartomancy explicitly selects festive ₹0. Disposable emulator seeding tests a festive Astrology ₹9 offer; the production persisted festive Astrology price is ₹499. Synthetic enabled-flag browser fixtures correctly demonstrate the approved three-tier component. They do not prove that the deployed catalog contains those offers.

**Why they conflict / consequences:** Advertising bundled ₹0 while backend quotes persisted ₹299 can lead to an unexpected paid flow; pretending the persisted offer is free would misstate actual financial authority. A frontend-only adjustment or automatic catalog rewrite is prohibited. Public publication access also needs investigation before claiming deployed hydration matches intake. HTTP 403 alone is not proof of a missing publication or a rules defect.

**Recommended resolution:** Confirm whether ₹0/₹9 are local-only offers or intended deployed offers. Preserve production records while preparing a reviewed plan to align public publication and backend catalog authority. If the deployed offer is intended to change, obtain separate approval for exact catalog edits (and any publication repair) before writing production data. Do not weaken rules or bypass backend validation.

**Alternative:** Retain the existing ₹299/₹499 deployed amounts, explicitly limit ₹0/₹9 to demo emulators, and approve a compatible public-read recovery/publication fix so deployed advertisements match backend quotes. Do not silently choose this alternative.

### Verification completed before this gate

- Public and Studio production builds passed before and after price-visibility refinements. TypeScript/lint passed before the latest test-harness-only width parameter; final complete verification remains required.
- New rendered pricing suite: 17/17 passed. Earlier combined focused run: 36/37 before correcting the one-service fixture; corrected new suite is the 17/17 result.
- Actual production-build browser groups passed at 320, 360, 375, 430, 768, 1024 and 1440px, with no uncaught page errors in the generated results. Actual six carousel cards, service details, wizard selection/summary, tier switching, standalone routes, overflow and paired VISION computed typography were checked. The overall command returned termination status 143 despite writing all seven passing groups; **the command is not certified as a clean pass**. The separate 1440px shutdown rerun had completed successfully with exit 0 by the time this gate was recorded. The other six widths retain passing group evidence but no separate clean command exit certification. Representative screenshots clearly show ₹499/₹399/₹0 with 100% OFF and ₹799/₹499/₹9 with 99% OFF at 320px. External providers and external images were deliberately blocked.
- First full emulator attempt was interrupted after failures: stale refund-link source assertion (fixed), draft fixture setup/account-creation timeout and resulting dependent failures, plus development server tests. Cancellations after interruption are not product passes/failures. An isolated rerun is still required; no clean full-suite/security/rules result is claimed.
- Fresh authenticated complete browser lifecycle and the extra full-stack runtime account-creation regression have **not** been certified on this candidate. Historical results do not count.
- No indexes, TTL, rules, financial records or service configurations were changed in production. Main/J.A.R.V.I.S and VISION pointers remain unchanged. Original root checkout and user untracked directories are preserved.

Next work requires the D-004 decision, then remaining isolated full-suite, rules, authenticated browser/runtime, final static/build checks and target-ref revalidation. The user's conditional merge authorization has not become effective because the verification and discrepancy gates are not satisfied.

Representative captures and browser group results are committed in `reconciliation-evidence/`; synthetic test prices are not a snapshot of production pricing.
