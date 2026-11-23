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

The existing `/api/pepperpotts/verify`, booking-scoped `/:id/pepperpotts/status` and `/:id/pepperpotts/issuance` paths, static verification page, `pepperpottsTokenHashes` and `pepperpottsRateLimits` collections, token format, reference numbers, and package exports remain unchanged. They are externally or historically bound identifiers. Server factories use receipt-oriented names; the package exports retain their old names for callers and historical tests. A later route migration must first add aliases and test issued QR URLs before any retirement. The current release does not require Firebase or Cloudflare configuration changes; Cloudflare must continue to forward the existing verification path if that feature is activated later.

No production keys, certificates, Firebase records, or infrastructure were changed by this migration.
