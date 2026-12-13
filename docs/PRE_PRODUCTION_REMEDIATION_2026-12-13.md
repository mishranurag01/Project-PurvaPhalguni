# Pre-production remediation record — 2026-12-13

Baseline: `d9c584fc644cc4c5de53bd47faabb27b3a56018c` (`pre-production`).
This record separates what was changed and verified in code from what is
owner-gated and from what was deliberately not performed.

## Status overview

| Area | Status |
| --- | --- |
| Firebase release config separation (P0-B) | **Code complete and verified** |
| CI coverage for `pre-production`/`production` (P0-H) | **Code complete and verified** |
| Dependency and supply-chain audit (P1-J) | **Verified; no fix needed** |
| Production backend/runtime (P0-A) | Owner-gated; not deployed |
| Booking wizard live acceptance (P0-C) | Not performed (no emulator/live run in this pass) |
| Backup/restore production readiness (P0-D) | Code and tests reviewed; credentials owner-gated |
| Payment/receipt live readiness (P0-E) | Config owner-gated; unchanged |
| Deletion/retention (P2) | Design + inventory only; hold by default |
| Production deployment | **Not performed** |
| Live acceptance | **Not performed** |

## Changes

### `f1535d3` — fix(firebase): separate release config from the development project

- Added `src/shared/firebasePublicConfig.ts`: resolves the public Firebase Web
  config from `VITE_FIREBASE_CONFIG` (complete replacement) or individual
  `VITE_FIREBASE_*` fields over the tracked development config; validates the
  project ID and auth hostname; rejects non-public fields and credential-shaped
  values.
- A production build that still resolves `purvaphalguni092` now fails closed
  with an actionable message. A documented opt-in exists only for non-release
  smoke builds.
- `vite.config.ts` uses the resolved config for the client bundle, the CSP
  `authDomain` and `release.json`, so the artifact, headers and release record
  cannot disagree. The build can now take its public API key from
  `VITE_FIREBASE_CONFIG` as well as `VITE_FIREBASE_API_KEY`.
- `src/services/firebase.ts` consumes the build-resolved config before falling
  back to the tracked development project.
- `studio/vite.config.ts` compares the Studio release against the resolved
  website project instead of the hard-coded development project.
- `.env.example` documents the release variables.
- `src/tests/firebasePublicConfig.test.ts` covers local resolution, full and
  per-field overrides, production rejection/acceptance, the explicit opt-in,
  non-public fields, invalid IDs/domains and invalid JSON.

### `791b13d` — ci: gate pre-production and production with the full verification suite

- `validate.yml` now runs on pushes to `pre-production` and on PRs targeting
  `pre-production` (production was already covered).
- `verify-coordinated-admin.yml` now runs on pushes to `pre-production` and
  `production`; PRs were already covered.
- The manual production deploy and the coordinated release-candidate job pass
  `VITE_FIREBASE_CONFIG` through, so the new fail-closed guard receives the
  owner's production config instead of silently using the development one.
- No workflow gained automatic deployment; production remains manual-only.

### Documentation

- `docs/ENVIRONMENT_VARIABLE_MATRIX.md`
- `docs/API_ROUTE_INVENTORY.md`
- `docs/BOOKING_AND_PAYMENT_STATE_MACHINE.md`
- `docs/PERSONAL_DATA_RETENTION.md`
- `docs/RELEASE_AND_ROLLBACK.md`
- `docs/TESTING_GUIDE.md`
- `docs/OWNER_HANDOFF.md`
- `docs/PRE_PRODUCTION_AUDIT_2026-12-13.md` (status appended)

## Verification evidence

| Check | Result |
| --- | --- |
| `npm run lint` (`tsc --noEmit`) | Passed, exit 0 |
| `node --import tsx --test src/tests/firebasePublicConfig.test.ts` | 8/8 passed |
| Local build with `VITE_FIREBASE_API_KEY` | Passed |
| `ADMIN_RELEASE_ENV=production` build without production config | **Failed closed** with the development-project message |
| Production build with explicit `VITE_FIREBASE_CONFIG` | Passed; `dist/release.json` and CSP `connect-src` name `purvaphalguni-production`; bundle contains the production project |
| Workflow YAML (`yaml.safe_load` on every file) | Parsed |
| `npm run test:firestore-backup` | 22/22 passed |
| `npm audit --audit-level=moderate` | 0 vulnerabilities |
| `node scripts/checkSupplyChain.mjs` | 548 packages, 25 actions, 0 failures |
| `npm run test:all` (emulators, see caveat below) | 688 tests passed, 0 failed (513 + 53 + 122 across `npm test`, `test:rules`, `test:security`) |
| `npm run build` | Passed with an explicit release `VITE_FIREBASE_CONFIG`; fails closed (exit 1) without it |
| `npm run build:studio` | Passed, exit 0 |
| `npm run test:supply-chain` | Passed, 0 failures |
| `npm run scan:security -- --output …` | `npm audit` scanner CLEAN; semgrep, gitleaks and trivy are not installed in this workspace, so those three report `ERROR`, not clean |

Two environment caveats for this sandbox, not project defects:

- `npm test` alone fails only inside the emulator-gated suites, which stop with
  “Authentication tests require Firebase Auth and Firestore emulators. Run
  `npm run test:all`”. That is the designed split; `npm run test:all` is the gate.
- The workspace routes outbound traffic through an HTTP proxy and sets
  `NODE_USE_ENV_PROXY=1`. Node then rewrites loopback requests through the proxy
  and rejects a spoofed `Host` header (`developmentAccess.test.ts`). Adding
  `127.0.0.2` to `NO_PROXY`/`no_proxy` makes the suite green: that was the only
  failure in the first `test:all` run (512/513), and it passed 9/9 after the fix.

## Corrections made after the first verification pass

- `src/services/firebase.ts`: the header comment now states the precedence the
  code implements — Studio config, then the build-time release config, then the
  tracked development project. The comment added with the release-config change
  stated the reverse order. No behaviour changed.
- `npm run test:all`: the single failure in the first run was the proxy caveat
  above, not code. With `127.0.0.2` in `NO_PROXY` the suite is 688/688.

## In-browser check

Checked against the production bundle (`CF_PAGES=1`, explicit release config,
`NODE_ENV=production PORT=3000`): home, `/about`, `/login`, `/policy/privacy`,
`/audio-library` at phone, tablet and desktop widths. No horizontal scroll,
broken images, small tap targets, overlays or serious axe findings; older 404
behaviour for `/booking` is correct, booking starts from the home page or
`?booking=`. Three advisory axe notes remain: duplicated/contained `main`
landmarks on `/login`, and a skipped heading level plus content outside
landmarks on `/policy/privacy`.

The managed preview in this workspace is a different story: it runs the
development server, which binds loopback and denies every Host that
`DEV_ALLOWED_HOSTS` does not name, so the preview proxy gets a 403 and the page
stays blank. That guard is the point of `scripts/developmentAccess.ts` (it
stops DNS-rebinding against a dev server), so it was left alone. To preview from
a phone, run the production server (`NODE_ENV=production`, binds `0.0.0.0`) or
set `DEV_REMOTE=true` with `DEV_ALLOWED_HOSTS`/`DEV_ALLOWED_ORIGINS` for the
exact preview host.

## Residual risks (highest first)

1. **No production backend exists yet.** Render, the production Firebase
   project, the payment Worker and their credentials are owner-gated. Production
   builds now fail closed rather than shipping a development-bound bundle.
2. **Booking wizard usability is not proven.** The prior owner report stands
   until the browser suites run against emulators and a live staging stack.
3. **No automated retention/erasure.** Nothing is deleted automatically; the
   policy questions are open (`docs/PERSONAL_DATA_RETENTION.md`).
4. **No automated production Firestore restore.** Only the emulator restore is
   scripted and tested; production restore needs an approved procedure.
5. **Booking expiry is not automated.** Stale unpaid bookings are retained and
   surfaced; releasing them is an operational task.
6. **`isValidBooking` remains defined but unused in `firestore.rules`.** It is
   inert and does not weaken the deny-by-default posture; removing it should be
   done with the rules emulator available.

## Explicitly not performed

- No production or staging deployment.
- No Firebase project, IAM, Security Rules deployment, billing or quota change.
- No DNS, Cloudflare, Render or Backblaze configuration change.
- No payment provider call, refund, or real customer data access.
- No live acceptance test.
