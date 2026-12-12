# Signed receipt configuration migration

Signed service acknowledgements remain disabled unless an operator explicitly sets `RECEIPT_SIGNING_ENABLED=true` (or its legacy alias). No environment example activates issuance. The normal manual UPI payment receipt is a separate workflow.

## Render environment migration

| Preferred protected variable | Existing alias |
| --- | --- |
| `RECEIPT_SIGNING_ENABLED` | `PEPPERPOTTS_ISSUANCE_ENABLED` |
| `RECEIPT_VERIFICATION_ORIGIN` | `PEPPERPOTTS_VERIFICATION_ORIGIN` |
| `RECEIPT_SIGNING_KEY_FILE` | `PEPPERPOTTS_SIGNING_KEY_FILE` |
| `RECEIPT_SIGNING_CERT_FILE` | `PEPPERPOTTS_SIGNING_CERT_FILE` |
| `RECEIPT_SIGNING_CERT_SHA256` | `PEPPERPOTTS_SIGNING_CERT_SHA256` |
| `RECEIPT_TOKEN_KEY_ACTIVE` | `PEPPERPOTTS_TOKEN_KEY_ACTIVE` |
| `RECEIPT_TOKEN_KEYS_JSON` | `PEPPERPOTTS_TOKEN_KEYS_JSON` |
| `RECEIPT_RATE_LIMIT_HMAC_KEY` | `PEPPERPOTTS_RATE_LIMIT_HMAC_KEY` |
| `RECEIPT_TRUSTED_PROXY_HOPS` | `PEPPERPOTTS_TRUSTED_PROXY_HOPS` |
| `RECEIPT_TRUSTED_PROXY_PEERS` | `PEPPERPOTTS_TRUSTED_PROXY_PEERS` |

The backend reads either spelling. If both are present, values must match exactly or the receipt operation fails closed. Migration order: add the preferred names with identical values, verify receipt status and historical token lookup in a non-production environment, then remove the old names. Preserve every prior token-key version in `RECEIPT_TOKEN_KEYS_JSON` while issued receipts depend on it. Do not rotate certificate files, fingerprint, keys, or verification origin as part of a naming change. The optional `RECEIPT_LIBERATION_SERIF_*` font override also accepts its old prefix with the same conflict rule.

## Compatibility identifiers

The persisted receipt identifiers that remain unchanged are: the `pepperpottsTokenHashes` collection, the AES-GCM token envelope and its `pepperpotts-token:v1:` AAD prefix, the reference-number format, and the `PEPPERPOTTS_*` variable aliases above. The current distributed rate-limit counter collection is `rateLimits`; the former `pepperpottsRateLimits` collection is no longer used. The public service catalog also retains its existing Firestore document path `publicCatalog/vision` and persisted service pricing property `visionPricing`; these are read and written by booking, administration, and catalog code. Renaming either requires a coordinated Firestore migration and compatibility period, so they are intentionally unchanged in this refactor. They are bound to stored data and deployed configuration, so they are documented compatibility values rather than product names; `packages/receipts/receipt-legacy-compatibility.mjs` is the single place that names them. Routes, static pages, packages, exports and tests use receipt terminology: `/api/receipt/verify`, `/api/bookings/:id/receipt/status`, `/api/bookings/:id/receipt/issuance`, `/receipt-verification.html` and `packages/receipts`. Cloudflare must forward `/api/receipt/verify` if that feature is activated later.

No production keys, certificates, Firebase records, or infrastructure were changed by this migration.
