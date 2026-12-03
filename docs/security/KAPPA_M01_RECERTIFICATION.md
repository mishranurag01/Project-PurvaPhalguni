# KAPPA-M01 — remediation and re-certification

**Repository security: PASS. Production readiness: NOT VERIFIED.**

Remaining confirmed repository findings in the reviewed Alpha–Kappa scope:
**Critical 0 / High 0 / Medium 0 / Low 0**. KAPPA-M01 is closed. This supersedes
only the open-finding/current-verdict portion of the original Kappa review;
its original reproduction, limitations and deployment checklist are preserved.
No production readiness or deployment authorization is implied.

## Root cause and fix

The live dispatcher matched `/charts/generate` exactly, while Express also
accepted case variants and one trailing slash. Missed requests reached a handler
that trusted stale `PracticeStore` assignments and consent.

- `src/server/legacyRoutePolicy.ts`: one shared, case-insensitive route policy
  with optional trailing slash, single decoding, explicit methods and preserved
  case-sensitive IDs. Chart, client/profile/notes/consent, booking and practitioner
  aliases all use it. Malformed encoding produces controlled 400.
- `src/server/authoritativeLegacy.ts`: consumes that policy and retains the
  existing transactional Firestore identity/ownership/status/assignment/consent
  checks. Supported HEAD requests use the GET authorization path. Unsupported
  methods return 405 without reaching prototype data.
- `src/server/api.ts`: a terminal live-mode fallback barrier rejects a recognized
  migrated route with 503 if authoritative dispatch ever continues downstream.
  It is tested independently with dispatch omitted and a sentinel prototype
  handler: zero prototype hits. The existing legacy booking-creation gate is
  deliberately delegated and preserves **503 / SECURE_CHECKOUT_NOT_CONFIGURED**;
  payment-sensitive status transitions preserve their existing **409**.
- `src/tests/legacyRouteSecurity.test.ts`, registered in `package.json`: focused
  HTTP regressions and route-policy/fallback tests. Fixtures restore pre-existing
  profile, membership and booking data, preserving other integration suites.

No Firebase rules, dependencies, payment/lifecycle semantics, frontend code or
production configuration changed. Isolated development prototype behavior remains
available outside live mode.

## Before / after

Fresh local demo Auth/Firestore emulators reproduced the original results before
editing. After results are asserted against valid Firebase identities with
persisted reassignment and consent withdrawal tested independently:

| Route | Before (both restrictions) | After reassignment | After withdrawal |
| --- | ---: | ---: | ---: |
| `/api/charts/generate` | 403 | 403 | 403 |
| `/api/charts/generate/` | 200 | 403 | 403 |
| `/api/CHARTS/GENERATE/` | 200 | 403 | 403 |
| `/api/ch%61rts/%67enerate/` | Not re-probed before | 403 | 403 |
| `/api/charts/generate%2f` | Not re-probed before | 403 | 403 |

All five variants also return 401 without authentication and 403 for a different
client. All five succeed for the authorized assigned practitioner, owning client
and administrator; assertions verify persisted chart fields and response envelopes.
Suspended practitioner access is denied. No response/credential values were printed.

## Other legacy endpoint audit

| Surface | Variant / method result |
| --- | --- |
| Client profiles, notes, consent, booking detail | Trailing slash, case and encoded IDs preserve authoritative denial after reassignment/withdrawal or cross-client access. |
| Own profile/bookings and practitioner client/booking aliases | Same centralized policy; unauthenticated variants denied. HEAD booking reads preserve ownership. |
| Summary routes | Existing Express-mounted transactional summary workflow handles case/trailing slash/encoded IDs. Reassignment remains denied; review/approval regression suite passes. Existing unsupported-method behavior is preserved. |
| Invalid/alternate methods | Chart GET/HEAD/PUT/PATCH/DELETE and unsupported note/profile/consent/booking/alias methods return 405, with no prototype access. OPTIONS remains the existing bodyless CORS 204. |
| Encoded/unmatched paths | Invalid percent encoding → 400; extra suffixes and nonexistent routes deny. Double encoding stays an opaque ID and returns 404 on read; it is not decoded twice into a notes route. |
| Auth/admin prototypes | Existing live-mode 410 gates still apply to trailing/case variants; no new quarantine introduced. |
| Practitioner payouts | Unchanged owner-only read, with current Firebase role authentication. Assignment/consent is not an authorization input for a practitioner's own payout. It is not covered by the chart migration and no cross-owner bypass was found. |
| Public settings/services | Remain public authoritative projections, outside protected-client routing. |

## Verification and evidence reuse

**48 distinct affected tests passed; 0 remaining failures, cancellations or skips:**

| Suite | Final passed | Evidence |
| --- | ---: | --- |
| New route policy, barrier and emulator regressions | 10 | `/tmp/kappa-m01-route-final.log` |
| Studio booking/payment/admin integration | 21 | `/tmp/kappa-m01-final.log` — every Studio case passed |
| Epsilon concurrency/idempotency/legacy authorization | 8 | `/tmp/kappa-m01-verified.log` — every Epsilon case passed |
| Summary review/approval/ownership | 1 | Same verified run |
| API resilience/JWT/rejected middleware | 8 | Same verified run |

The earlier mixed logs retain failures; they are not relabeled as full passes.
Initial direct `node --import tsx --test` execution had emulator RPC setup/deadline
failures (12 passed, 21 failed, 2 cancelled). The established `tsx` CLI resolved
that execution issue. Its first run had 45 passed / 3 failed: a new assertion used
an unsupported POST where it intended an opaque-ID GET check (child plus parent
failure), and a later Studio save correctly rejected the suspended fixture left
behind. Fixture restoration fixed that interference. The next run had 29 passed /
2 failed (one child plus parent): the new checkout assertion incorrectly expected
409 instead of the unchanged 503 contract. Corrected to assert 503 **and its
existing error code**, without altering the production gate. Final route file is
10/10, and all 21 Studio cases in that preceding run passed.

Lint/typecheck and `git diff --check` pass. Offline supply-chain guard verifies
476 package entries and 17 immutable Actions, zero failures. Focused Semgrep:
four changed security files, then two updated policy/test files, **zero findings
or parsing errors**. Targeted redacted Gitleaks on all four fix files: **zero
candidates**. No source upload, ZAP, production call or dependency upgrade.

Iota's 427-test full-suite, 49 browser checks, 14 original probe checks and
public/Studio builds remain evidence for unaffected areas. The 38 affected
existing cases were rerun; the ten new cases were added. No claim is made that
all 437 current tests were rerun together. Rules, CSP/browser code and dependency
locks are unchanged, so their passing evidence was reused. Prior scanner findings,
explicit exclusions and historical classifications remain unchanged; no fresh
full-repository clean scan is claimed.

## Release and integration gates

Production readiness remains **NOT VERIFIED**. The original Kappa checklist
still requires practitioner permission/summary migration and legacy-data review,
deployed rules/index attestation, coordinated release artifacts, Cloudflare
routing/CSP/TLS/cache verification, Auth/IAM/App Check/Storage decisions, isolated
backups/restore/rollback evidence and real-provider/device verification. Android
USB/LAN remains unverified with no attached device in Iota. Do not infer immediate
SDK-token revocation from Auth disablement; persisted status enforcement remains.

A proposed combined commit/PR plan targeting `VISION` is in
`KAPPA_COMMIT_PR_PLAN.md`. Nothing is staged or committed. All Alpha–Iota and
original Kappa evidence remains present. Stop after re-certification; no commit,
push, merge, deployment or production/infrastructure action was performed.
