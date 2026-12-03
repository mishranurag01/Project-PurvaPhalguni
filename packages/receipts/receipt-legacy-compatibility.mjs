/**
 * Compatibility contract for receipt data and host settings created before the
 * receipt modules were renamed to functional terminology.
 *
 * Every value below is an identifier that already exists outside this repository:
 * Firestore collection paths holding issued receipts, rate-limit counters and token
 * hashes; the AES-GCM associated data bound into stored verification-token envelopes;
 * and environment variable names still configured on deployed hosts. They are data
 * and deployment contracts, not product terminology. Renaming them without a migration
 * would orphan issued receipts and make stored verification tokens undecryptable.
 *
 * Dependency: production Firestore documents, stored token envelopes, deployed host env.
 * Owner: project maintainer.
 * Removal condition: after a verified migration that (a) rewrites the two collections,
 * (b) rewraps every stored token envelope under a new associated-data prefix, and
 * (c) moves every deployed host to the canonical RECEIPT_* environment names.
 */

export const LEGACY_ENVIRONMENT_PREFIX = 'PEPPERPOTTS_';

export const LEGACY_RECEIPT_ENVIRONMENT = Object.freeze({
  RECEIPT_SIGNING_ENABLED: 'PEPPERPOTTS_ISSUANCE_ENABLED',
  RECEIPT_VERIFICATION_ORIGIN: 'PEPPERPOTTS_VERIFICATION_ORIGIN',
  RECEIPT_SIGNING_KEY_FILE: 'PEPPERPOTTS_SIGNING_KEY_FILE',
  RECEIPT_SIGNING_CERT_FILE: 'PEPPERPOTTS_SIGNING_CERT_FILE',
  RECEIPT_SIGNING_CERT_SHA256: 'PEPPERPOTTS_SIGNING_CERT_SHA256',
  RECEIPT_TOKEN_KEY_ACTIVE: 'PEPPERPOTTS_TOKEN_KEY_ACTIVE',
  RECEIPT_TOKEN_KEYS_JSON: 'PEPPERPOTTS_TOKEN_KEYS_JSON',
  RECEIPT_RATE_LIMIT_HMAC_KEY: 'PEPPERPOTTS_RATE_LIMIT_HMAC_KEY',
  RECEIPT_TRUSTED_PROXY_HOPS: 'PEPPERPOTTS_TRUSTED_PROXY_HOPS',
  RECEIPT_TRUSTED_PROXY_PEERS: 'PEPPERPOTTS_TRUSTED_PROXY_PEERS',
});

export const LEGACY_ISSUANCE_COLLECTION = 'pepperpottsIssuances';
export const LEGACY_TOKEN_HASH_COLLECTION = 'pepperpottsTokenHashes';
export const LEGACY_RATE_LIMIT_COLLECTION = 'pepperpottsRateLimits';
export const LEGACY_TOKEN_AAD_PREFIX = 'pepperpotts-token:v1:';
