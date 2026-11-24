# Signed receipt integration

The signed acknowledgement engine originated on Lemonade's `Pepperpotts` branch. Its package name, directory, letterhead asset, token formats, persisted collection names and historical verification URLs remain unchanged for compatibility. Current application modules use receipt terminology.

## Runtime status

The Node API mounts owner-authenticated status and issuance under `/api/bookings/:id/acknowledgement`, and privacy-limited public token verification at `/api/pepperpotts/verify`. `src/server/receiptServices.ts` constructs the Firestore adapter, shared limiter, signing adapter and token protector. Issuance remains disabled unless `RECEIPT_SIGNING_ENABLED=true` and every required configuration value is valid.

The booking wizard and customer booking history expose acknowledgement controls only after authoritative eligibility confirmation. The bank-verified payment receipt is a separate workflow: its Download PDF / Print controls do not issue or imply a signed acknowledgement. The acknowledgement carries no added tax charge.

The static `/pepperpotts-verification.html` page retains its historical URL. Before deployed QR use, verify that the Cloudflare/Render ingress forwards the existing verification endpoint to Node. Local route mounting does not prove deployed proxy configuration.

## Protected configuration

Use the preferred `RECEIPT_*` names in [the signing migration guide](../RECEIPT_SIGNING_MIGRATION.md). Legacy `PEPPERPOTTS_*` aliases remain accepted only when both spellings agree. Do not remove historical token-key versions or enable issuance during a naming migration.

Required settings are `RECEIPT_SIGNING_ENABLED`, `RECEIPT_VERIFICATION_ORIGIN`, `RECEIPT_SIGNING_KEY_FILE`, `RECEIPT_SIGNING_CERT_FILE`, `RECEIPT_SIGNING_CERT_SHA256`, `RECEIPT_TOKEN_KEY_ACTIVE`, `RECEIPT_TOKEN_KEYS_JSON`, and `RECEIPT_RATE_LIMIT_HMAC_KEY`. Supply protected values through the server's secret manager; no production values belong in this repository.

## Shared rate limiting

`src/server/receiptRateLimit.ts` implements the mounted Firestore-backed limiter. Verification is limited to 15 operations/minute and PDF operations to 3/minute. Keys are HMAC digests; unavailable shared storage denies the operation. PDF limits use a Firebase-verified UID plus booking ID.

Configure `RECEIPT_TRUSTED_PROXY_PEERS` as exact direct peer IPs and `RECEIPT_TRUSTED_PROXY_HOPS` from the verified ingress chain. Without trusted peers, only the socket IP is used. Untrusted peers and incomplete forwarded chains are rejected. `TRUSTED_PROXY_CIDRS` is not a supported setting. Confirm ingress replacement of `X-Forwarded-For` before configuring trust.

The limiter preserves `pepperpottsRateLimits` documents and their `expiresAt` field. Validate deployed expiry policy separately; local tests do not establish that Firestore TTL is active.

## Signing and historical verification

`src/server/receiptSigningService.ts` checks certificate expiry, matching keys, signature integrity and the configured SHA-256 fingerprint. Key and certificate files must have service-account-only permissions (`0600`). A pinned self-signed certificate is not publicly CA-trusted.

The compatibility export `createPepperpottsTokenProtector` uses versioned AES-256-GCM envelopes with 32-byte keys. Keep old versions until stored tokens have been rewrapped. Certificate rotation needs a reviewed historical verification/rollback strategy; a future multi-certificate verifier is separate work.

## Local checks

Install the existing locked dependencies with `npm ci` and `npm ci --prefix packages/pepperpotts`. Run `npm run test:all` for the application and Firestore-rule suites, then `npm run test:pepperpotts` for the PDF/token package and mounted-route integration tests. Check configuration and shared limiting with `npx tsx --test src/tests/receiptEnvironment.test.ts src/tests/pepperpottsDistributedRateLimit.test.ts`.

These checks do not configure Render, Cloudflare, Firebase TTL, production signing credentials or production issuance.
