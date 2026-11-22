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
- First-pass review kept the booking audit screenshots. This second pass found that the 104-image set duplicated viewport/state captures; 14 representative images are now retained and the gallery, report, verification counts, and checksum manifest distinguish original captures from retained evidence.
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

## Cleanup pass 2

- Pass-2 baseline: 45,536,990 tracked bytes across 811 files; public and Studio build outputs were 23,809,734 and 1,458,014 bytes. Timed `npm run build:admin` completed in 16.91 seconds.
- Image inventory outside `public/`: 104 historical booking screenshots, four newer pricing-reconciliation screenshots, three Studio PWA raster icons, and one Studio SVG icon. The Studio icons and recent reconciliation captures remain because active app metadata or current audit evidence uses them.
- Removed 90 redundant booking screenshots (8,165,741 bytes) and seven confirmed unreferenced UI/hooks (27,099 bytes): 8,192,840 bytes of removed files total. The gallery retains 14 examples and the verification metadata records 104 originally captured / 14 retained.
- Temporary artifact scan found six archived booking-audit logs and no tracked `.tmp`, `.bak`, `.old`, or standalone temporary directories. The logs remain because the audit report links them as test evidence; the synthetic receipt PDFs also remain as signing/print fixtures.
- Removed the stale About page/section, orphaned auth/developer preview components and hooks, and abandoned Three.js About scene; also removed `three` and `@types/three`. The active About route, auth service, booking/payment APIs, Observatory, Jagannath Hora utilities, Firebase files, and application assets stay in place.
- Replaced the `%BASE_URL%` font link with Vite's public-root `/fonts/public-fonts.css` reference. The production output still points to `/Project-PurvaPhalguni/fonts/public-fonts.css`, and `dist/fonts/public-fonts.css` exists; the font-path warning is gone.
- After cleanup: 37,329,415 tracked bytes across 714 files (8,207,575 bytes less than baseline); public build 23,807,757 bytes; Studio build 1,458,014 bytes. Timed `npm run build:admin` completed in 5.25 seconds.
- Validation: typecheck passed; 105 focused app tests and 29 Pepperpotts tests passed; public/Studio builds passed; all 24 current gallery manifest checksums passed with zero broken links; `git diff --check` passed. No path under `public/` changed.
