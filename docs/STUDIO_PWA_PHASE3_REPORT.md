# Phase 3 Studio PWA implementation report

Base: reviewed Phase 2 commit `95f842561e5b7286f25a285d5b92690041603f76`.
Branch/worktree: `feature/studio-pwa`, `/tmp/purvaphalguni-studio-pwa`.

## Changes

- Separate Vite entry/output, install manifest, native PNG icons, scoped public-asset worker and local emulator stack under `studio/` and `scripts/studio*` / `scripts/seedStudioEmulators.ts`.
- Admin-only shell, server-verified session, identity race handling, sign-out, membership invalidation and offline/backend failure lock. Dashboard, booking management, message templates, notification inbox and settings reuse Phase 2 read models and management APIs.
- `StudioManagementPanel.tsx` supports separate screen modes and booking deep links without changing its default combined public-admin view. Linked records outside the latest 100 refresh after actions.
- `src/server/studio.ts` adds minimal no-store session verification and denies inactive admin membership. `studioApi.ts` uses no-store and reports authorization failures to the protected shell.
- `firebase.ts` accepts explicit Studio build configuration with loopback-only default demo emulators; ordinary website configuration is retained.
- `firestore.rules` applies active membership/profile checks to Studio booking and notification read models. Existing public catalog and general website rule behavior is preserved; broader changes to non-Studio admin permissions are outside this implementation.
- `package.json` adds separate Studio commands and regression suite; `.gitignore` excludes Studio output. No deployment configuration or production Firebase changes are applied.

## Verification

Final validation: TypeScript lint, public build and separate Studio build passed. The complete emulator suite passed 204 tests (134 application/API, 70 Firestore rules), zero failures. Because npm registry resolution was unreliable, the final run invoked the cached Firebase CLI with the same emulator arguments and `npm test && npm run test:rules` payload used by `test:all`. Run `npm run lint`, `npm run build`, `npm run build:studio` and `npm run test:all` to reproduce. Tests include existing payment, free-service, scheduling, consent and access regression coverage plus Studio identity/sign-out races, failure/denied/offline states, UI rendering, cache policy/runtime and config guards. Rule coverage includes suspended membership and deactivated admin profile. A local preview smoke test also passed: disposable seed, password sign-in, server-verified session, anonymous denial, static PWA assets and the preview API proxy. Staged credential-signature/sensitive-path scan and diff whitespace checks passed across all 37 changed files.

Initial failures corrected: new session test depended on a fixture deliberately revoked by an earlier test; a global admin-check expansion exceeded the catalog rules expression budget, so the new active-status checks were scoped to Studio read models and the catalog validator was preserved; a test fixture needed an explicit partial-model cast. Network-restricted tooling initially could not resolve npm registry; cached/escalated tooling was used for emulator runs.

Changed-file credential-signature inspection excludes generated artifacts and checks private keys, AWS/GitHub credential patterns and accidental environment files. The documented demo password is a synthetic emulator-only fixture. `.aws` was neither read nor copied into this worktree. Original source work was preserved.

## Remaining acceptance and decisions

See [Studio README](../studio/README.md) for architecture diagram, security notes, commands, manual Android/browser QA and future deployment plan. No browser is available in the execution environment; real browser layout and Android installation are unverified release gates. Test rendering is not a substitute for device acceptance.

No deployment, DNS, cloud provisioning, production data update, payment activation or merge is performed. Owner approval is required before selecting/provisioning backend hosting and billing, configuring staging/production Firebase or DNS, or changing confirmed-appointment cancellation/rescheduling business rules. Existing APIs support pending-request review/cancellation. Dashboard counts are bounded, UTC-labelled and not financial totals. Firebase contributes a large initial bundle; builds warn about chunk size.

Security scope: inactive status now blocks Studio APIs and Studio booking/notification read models. Other legacy website collections retain their Phase 2 membership-based admin rules; remove the admin membership document to revoke all legacy admin privileges. A broader inactive-status migration needs a separate reviewed rules change.
