# Coordinated administration architecture and release

## Audit (2026-10-31)

Local source started clean at 0b1bb18 on feature/studio-phase5-mobile. Fetch found
bb4509a on the remote source branch, containing the previously missing coordinated
verification workflow. The implementation preserves that source history.

Both shells already use UnifiedAdminWorkspace, AdminPortal, ADMIN_FEATURES,
AdminSync, the trusted Studio API, and the same production Firebase default
database. Studio's ordinary build deliberately uses loopback demo emulators.
PracticeStore is a synchronized in-memory view, not a second persistent database.
Bookings/inbox use listeners; generic resources poll every five seconds. Resource
writes use transactional revision comparisons and administrator checks; public
pricing/contact projections publish atomically. The existing browser integration
runner exercises separate origins, both directions, revision conflicts and layout.

Identified gaps: shared foundation styling was implicit in shared feature markup;
website had no embedded release metadata; existing CI only stamped revision files;
no frontend/backend compatibility check; failed generic saves lost attempted values;
worker update checks happened only on startup. No Cloudflare account, project IDs,
DNS configuration, production backend deployment manifest or credentials are stored
as a verifiable hosting contract in this checkout. The legacy static.yml publishes
only the website to GitHub Pages; it is not a coordinated Cloudflare release path.
Its automatic main-branch trigger is now disabled, dependencies are locked, and
manual publication requires paired verification. Do not use that legacy action
for the Cloudflare production release.

## Implemented boundaries

Shared Admin styling lives in src/shared/adminFoundation.css, imported by the
shared workspace. It defines scoped typography, color, surface, spacing, radius,
shadow, focus, minimum control size, numeric-table and reduced-motion conventions.
Existing feature components (forms, dialogs, lists and tables) remain shared through
AdminPortal. Website public styling and Studio navigation remain independently owned.
This is an incremental foundation, not a replacement of all existing Tailwind styles.

Failed central writes retain attempted records and their draft revisions only in
session memory. The recovery panel lets the administrator copy needed values before
reload. It never retries conflicted changes automatically or persists private drafts
in browser storage. Closing the workspace clears recovery state. Dedicated booking
and payment transactions remain their existing separate authority.

adminThemes.ts defines a future versioned theme contract: global brand is separate
from website theme and Studio template selection. It introduces no active templates,
backend resource or theme activation UI. Future implementation must validate/save
through a trusted revisioned resource, retain history, preview locally and activate
or roll back with a fresh expected revision. Changing Studio selection must never
write website selection. No claim of a working Template Library is made.

Every build emits release.json with application, full source revision, release ID,
environment, Firebase project and Admin API contract. verifyRelease.ts compares
paired artifacts and verifies shared foundation CSS exists in both. Production and
preview verification reject a demo Studio build or mismatched Firebase projects.
Both Admin gates require the backend contract returned by the authenticated session
probe. Deploy this additive backend field before either new frontend. Keep contract
1 available during rollback; a future breaking version needs an overlap period.

## Environments

- Local: studio:local and default build:studio use demo-purvaphalguni, loopback-only.
  The normal website build still uses its existing public Firebase config; use the
  supplied emulator browser runner for isolated two-shell acceptance. Local paired
  artifacts are explicitly labelled verification-only and must never be published.
- Preview: use ADMIN_RELEASE_ENV=preview, CF_PAGES=1, a common ADMIN_RELEASE_ID,
  and explicit public ADMIN_PREVIEW_FIREBASE_CONFIG_JSON for an approved, separate
  staging project. Build Studio with --mode release and STUDIO_FIREBASE_CONFIG_JSON
  matching that preview project. Both shells reject an implicit preview config;
  preview cannot use the production or a demo project. Provisioning the staging
  project/backend and matching Auth domains remains an operator prerequisite.
- Production: same commands with ADMIN_RELEASE_ENV=production and public
  STUDIO_FIREBASE_CONFIG_JSON. Do not include firestoreDatabaseId or Admin SDK keys.

verify-coordinated-admin.yml runs verify:admin on PRs and feature pushes, and checks
paired artifacts. A dependent browser job installs pinned Playwright and tests the built
PWA plus both real shells against demo emulators; responsive screenshots are retained
as review evidence (there is no committed pixel-diff baseline). Manual dispatch can build production candidates after verification
through the coordinated-release environment. Set its public
STUDIO_FIREBASE_CONFIG_JSON variable. Configure required reviewers and restrict
release branches in GitHub; YAML cannot enforce those account settings. The workflow
uploads one paired candidate; it does not deploy or provision anything.

## Production release gate and order

1. Verify the reviewed SHA and test results; retain the previous paired artifact,
   backend image/version, rules source and actual Cloudflare deployment IDs.
2. Confirm existing Cloudflare account and distinct Pages projects for
   purvaphalguni.com and studio.purvaphalguni.com, DNS records, custom domain status,
   Auth authorized domains, API proxy origins, backend project/database, secrets and
   active administrator membership. Static hosting alone cannot run Express.
3. Confirm /api/studio/* on BOTH origins reaches the same trusted backend, with
   Authorization forwarded and no caching. Website also needs the public projection
   and compatibility routes. /api/* must not fall through to SPA HTML.
4. Deploy additive compatible backend first, run authenticated session/contract
   and authorization checks, then validated rules. For any future stricter rule
   migration, move old clients to the trusted API before removing direct access.
   Never weaken default-deny rules to bridge a rollout.
5. Publish the two verified artifacts from the same SHA to confirmed targets under
   a serialized, owner-approved deployment. Disable independent Cloudflare Git
   auto-builds and the legacy GitHub Pages path if these serve production. GitHub
   branch protection must require coordinated verification.
6. Check release.json on both origins, session contract/project, service pricing
   reads and authorized read-only views. Do not alter real bookings or payment data
   for acceptance. Use disposable data in staging for writes and conflicts.
7. Check installed Studio update banner, save drafts, close all windows and reopen.

Required account values remain unknown: Cloudflare account/project/deployment IDs,
verified DNS/custom domains, backend origin and deployment mechanism, production
secret readiness, approved rollback artifacts, and GitHub environment protections.
No production deployment, paid provisioning, external messages or payment operations
were performed. Production synchronization remains unverified.

## Rollback and PWA behavior

Restore BOTH artifacts from the previous paired release, not independent rebuilds.
Verify release.json pair and supported API contract before publishing. Retain the
additive backend while old and new installed PWAs coexist; avoid destructive data
migration. Restore backend/rules only after checking compatibility with both clients
and existing records. This repository cannot test Cloudflare rollback without known
targets and authorization.

The worker precaches only explicit public build assets. Navigation and private APIs
are not cached; offline opens the reconnect page. Cache identity hashes all public
assets, including shared CSS, and activation removes obsolete shell caches. Worker
checks occur at startup, return to foreground and reconnect. Waiting updates are
announced; no skipWaiting or forced reload is used. Save drafts, close all Studio
windows and reopen to activate. No manual browser-storage clearing is needed.
Serve sw.js and asset-manifest.js revalidated, index/navigation no-store, and private
API responses no-store. Existing Studio _headers provides these policies.

## Verification record

Final command results and browser limits are recorded after validation below.
