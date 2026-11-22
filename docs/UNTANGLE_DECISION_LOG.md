# Codebase untangling decision log

Branch: `clean-code` (started from the same commit as `VISION`).

## Baseline

- Tracked working tree: 45,542,889 bytes across 811 files.
- Public production output: 23,809,734 bytes (`dist/`).
- Studio production output: 1,458,014 bytes (`dist-studio/`).
- Public JavaScript chunks: largest are `firebase` at 574.54 kB and the app entry at 400.37 kB.
- Studio JavaScript chunks: largest are the app entry at 887.71 kB and `UnifiedAdminWorkspace` at 248.86 kB.
- Both builds complete. Vite reports existing native-config extension warnings, a missing `/Project-PurvaPhalguni/fonts/public-fonts.css` build-time path, and large-chunk warnings.

## Decisions

- Remove `@google/genai` and `dotenv`: neither is imported or invoked by tracked application, server, script, or build code. Environment configuration is supplied through the existing runtime/build environment.
- Remove `autoprefixer`: no project config invokes it; Tailwind 4 is integrated through `@tailwindcss/vite` in both builds.
- Remove `@types/scrypt-js`: `scrypt-js` declares its own `scrypt.d.ts`; retain the runtime dependency used by `src/utils/cryptoAuth.ts`.
- Remove `src/features/about/index.ts`: repository search found no imports of this barrel; the page and scene modules are imported directly by their consumers.
- Keep the booking audit screenshots: `docs/booking-audit/GALLERY.md` links to them and the audit manifest records their checksums.
- Keep `DRAFT_firestore.rules`: historical scanner evidence refers to it, and Firestore rules are protected scope.
- Keep the add/edit affiliate forms separate: they share fields, but creation and code generation differ from persisted permission/status editing and confirmation behavior. Extraction would increase coupling without a clear shared change boundary.
- Keep Studio re-exports, server adapters, and remaining apparent standalone scripts: tracked tests, scripts, app entry points, and documentation consume them.
- No generated build output, local Wrangler state, or untracked files were selected for removal. `.agents/` and `skills-lock.json` remain untouched.

## Results

- Tracked working tree after cleanup: 45,536,990 bytes across 811 files (5,899 bytes smaller than baseline). `.agents/` and `skills-lock.json` remain untracked and untouched.
- Public production output after cleanup: 23,809,734 bytes, unchanged.
- Studio production output after cleanup: 1,458,014 bytes, unchanged.
- `npm run lint`: passed.
- Focused route, Jagannath Hora, booking validation/wizard, and receipt tests: 42 passed.
- `npm --prefix packages/pepperpotts test`: 29 passed, including PDF signing, tamper detection, verification, and token protection.
- `npm test`: exited 1 because the suite includes Firebase Auth/Firestore emulator tests and no emulator hosts were configured. Its failure explicitly requests `npm run test:all`; the full emulator/security integration run is deferred to J.A.R.V.I.S. as requested.
- `npm run build:admin`: public and Studio builds passed. Existing Vite config extension, font-path, and large-chunk warnings remain.
- `git diff --check`: passed.

Manual browser flows and comprehensive integration/security testing are deferred to J.A.R.V.I.S.
