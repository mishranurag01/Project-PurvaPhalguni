# Pepperpotts integration candidate

This directory contains an isolated acknowledgement engine integrated from Lemonade's `Pepperpotts` branch. The package preserves the original `PurvaPhalguni Letterhead.pdf`, A4 PDF rendering, embedded CMS signing and byte-integrity verification, QR token verification contracts, authoritative booking adapters, and receipt access controls.

## Status

The Node API mounts owner-authenticated status/issuance and public token verification. Issuance remains disabled unless `PEPPERPOTTS_ISSUANCE_ENABLED=true` and every required configuration value is valid. The final booking stage and owner-scoped customer booking history show acknowledgement controls only after authoritative status confirms eligibility. The static `/pepperpotts-verification.html` page calls the public privacy-limited endpoint. No route is added to the Cloudflare Worker; existing API proxy policy must explicitly forward `/api/pepperpotts/verify` to Node before deployed QR use.

The booking wizard's final stage continues to use the existing bank-verified payment receipt workflow. Its compact Download PDF / Print controls are shown only from the server payment view when a verified receipt is ready. They do not issue or imply a Pepperpotts acknowledgement.

The Firestore adapter projects reconciled bank evidence, validates explicit service acceptance against its audit event, and reads ledger dates only from imported bank evidence. Missing evidence remains ineligible. The acknowledgement carries no added tax charge. The backend runtime uses the configured OpenSSL certificate and AES-GCM token key ring; issuance is still an explicit deployment feature gate.

### Node runtime configuration

Required protected environment: `PEPPERPOTTS_ISSUANCE_ENABLED` (must be `true` to activate), `PEPPERPOTTS_VERIFICATION_ORIGIN` (approved HTTPS origin), `PEPPERPOTTS_SIGNING_KEY_FILE`, `PEPPERPOTTS_SIGNING_CERT_FILE`, `PEPPERPOTTS_SIGNING_CERT_SHA256`, `PEPPERPOTTS_TOKEN_KEY_ACTIVE`, `PEPPERPOTTS_TOKEN_KEYS_JSON` (version to base64url 32-byte key map), and `PEPPERPOTTS_RATE_LIMIT_HMAC_KEY` (32+ random bytes). Configure `PEPPERPOTTS_TRUSTED_PROXY_PEERS` as exact direct peer IPs and `PEPPERPOTTS_TRUSTED_PROXY_HOPS` from the verified ingress chain; absent peers means socket IP only, and an untrusted peer/invalid chain is rejected. Never use wildcard peers. Configure Firestore TTL on `pepperpottsRateLimits.expiresAt` using `firestore.indexes.json`.

The deployed Cloudflare/Render proxy must be verified to replace `X-Forwarded-For`, preserve the actual client chain, and route the verification path before trusted peer values are configured. Do not enable issuance until these values, certificate pin, secret rotation, API proxy path, and customer-facing disclosure have been reviewed. No production values are included here.

## Shared rate-limit component (not yet wired to Pepperpotts routes)

`src/server/pepperpottsDistributedRateLimit.ts` exports a Firestore transaction-backed rolling-window store and route helper. Policies are fixed at 15/minute for verification and 3/minute for PDF operations; keys are HMAC digests and each bucket expires after its window. Supply `PEPPERPOTTS_RATE_LIMIT_HMAC_KEY` through protected server configuration (minimum 32 characters) when constructing the store. Missing/failed shared storage denies the operation. Callers must pass a Firebase-verified UID plus booking ID for PDF operations.

IP policy intentionally ignores forwarded headers by default and uses the socket peer. To honor a proxy-supplied `X-Forwarded-For`, configure exact trusted ingress peer addresses in `PEPPERPOTTS_TRUSTED_PROXY_CIDRS` and the correct `trustedProxyHops`; do not configure broad/unverified peers. Cloudflare/Render ingress addresses and header behavior must be confirmed for the deployed topology before use. This code is not mounted and does not change current route behavior.

## Signing and token protection adapters (not activated)

Backend signing reads `PEPPERPOTTS_SIGNING_KEY_FILE`, `PEPPERPOTTS_SIGNING_CERT_FILE`, and `PEPPERPOTTS_SIGNING_CERT_SHA256`. Key and certificate files must be readable only by the service account (`0600`); the adapter checks certificate expiry, key/certificate matching, PDF signature integrity, and exact configured SHA-256 certificate fingerprint. A self-signed certificate is trusted only when its fingerprint is explicitly pinned; this does not make it publicly CA-trusted. Rotation: deploy the new key/certificate and fingerprint together, then retain the previous fingerprint for verification of historical PDFs via a future multi-certificate verifier; never overwrite credentials without a rollback copy in a secret manager.

Token protection uses `createPepperpottsTokenProtector({activeVersion, keys})` with 32-byte base64url AES keys supplied by a secret manager. Envelopes use AES-256-GCM and versioned AAD. Keep old version keys available for recovery until all stored tokens have been rewrapped, then remove them. For local tests only, create temporary material outside the repository with `openssl req -x509 -newkey rsa:2048 -nodes -keyout "$TMPDIR/pepperpotts-test-key.pem" -out "$TMPDIR/pepperpotts-test-cert.pem" -days 2 -subj '/CN=Pepperpotts Test'`; restrict permissions to `0600` and delete afterward. Never commit generated credentials. These adapters are not wired into issuance.

## Tests

Install the package's dependencies, then run:

```sh
npm --prefix packages/pepperpotts install
npm --prefix packages/pepperpotts test
```

The test suite covers contract validation, authoritative eligibility, server-evidence projection, access authorization, QR privacy and lifecycle records, PDF signing integrity, and tamper detection. Test keys are generated in temporary directories and are not stored in the repository.

## Production gate

Do not enable issuance until all of these are established and reviewed:

- Fresh Firebase identity verification and explicit owner/admin authorization policy.
- Independently reconciled payment evidence plus an explicit service-acceptance event and authoritative ledger date.
- Transactional issuance/token-hash persistence, protected token recovery, append-only audit history, and distributed abuse controls.
- Managed signing key and certificate trust/rotation policy, with operational monitoring.
- Approved acknowledgement wording, public QR disclosure, retention policy, and safe HTTPS routes.

Never use a customer-submitted payment reference as payment evidence, infer acceptance or ledger dates, expose signing material, or use the development adapter/certificate for production.
