# Unfinished features and runtime audit

Branch: `audit/unfinished-features-runtime-errors`, based on `origin/VISION` at `c2b94ae`.

## Remediated in this session

1. About and Feedback now participate in shared route resolution and exact Cloudflare rewrites, including trailing slashes. Unknown URLs remain excluded.
2. Unsupported account deletion is disabled. The local-only confirmation, misleading purge description, and 24-hour promise were removed. No user data is deleted and no deletion-processing workflow is claimed.
3. Client profile loading and saving use `/api/client-profile` with a Firebase bearer token. The Node backend verifies revocation, derives the UID from the token, requires an active matching client record, validates a six-field allowlist, and commits the update transaction before acknowledging success. The UI loads persisted fields, blocks edits during requests, preserves drafts on failure, and reports confirmed saves. The existing staging ingress admits only GET/PATCH on the exact endpoint. Existing Firestore rules are unchanged.

Profile persistence requires the existing `STUDIO_BACKEND_ENABLED=true` backend configuration, Firebase Admin credentials, and routing to the Node API (or the configured `VITE_API_BASE_URL`). Disabled/unavailable backends fail closed. Production credentials and live user records were not exercised. Deletion persistence/processing remains unimplemented by design.

## Retained for next session — do not implement in this session

4. **Medium: client messages are local-only.** `ClientPortal.tsx:handleSendMessage` appends to `PracticeStore`, with fallback recipient `user-affiliate-1`; no durable delivery occurs. Reproduce by sending then refreshing or checking another session. Implement authorized persistent messages, delivery/failure states, and assignment validation. Complexity: medium–high.
5. **Medium: repository-subpath navigation mismatch.** Default Vite base is `/Project-PurvaPhalguni/`, while `PracticeContext.tsx:navigateTo`, footer links, and error-page home links use root URLs. Navigation can escape the repository prefix on GitHub Pages. Implement centralized base-aware navigation and asset/link handling. Complexity: medium. Deployed GitHub Pages behavior was not verified.
6. **Medium: About torch recovery.** `TorchStory.tsx` tries to acquire a 2D context after WebGL initialization when shader setup fails; the same canvas cannot supply both contexts. Context loss stops the animation without restoration. Use a separate fallback surface and context restoration handling. Complexity: medium. These failure paths were established by code inspection, not live device fault injection.

## Verification

- TypeScript check and production Cloudflare website build.
- Route, profile validation/authorization/persistence-failure, disabled deletion, and staging ingress regression tests. Profile API tests use injected identity and transactional storage fixtures, not production Firebase.
- Local browser direct loads and refreshes for About/Feedback using actual generated exact hosting rewrites; unknown route preserves HTTP 404. External providers are blocked during browser checks.
- No deployment, push, or merge authorized.
