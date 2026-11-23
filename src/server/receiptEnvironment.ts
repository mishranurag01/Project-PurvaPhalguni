/** Legacy names remain readable until every deployed receipt issuer has migrated.
 * Conflicting values fail closed so key rotation cannot select an unintended key.
 */
const legacy = {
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
} as const;
export type ReceiptEnvironmentKey = keyof typeof legacy;

export function receiptEnvironmentValue(env: NodeJS.ProcessEnv, key: ReceiptEnvironmentKey): string | undefined {
  const current = env[key];
  const previous = env[legacy[key]];
  if (current !== undefined && previous !== undefined && current !== previous)
    throw new Error(`Conflicting receipt configuration: ${key}`);
  return current ?? previous;
}

export function receiptSigningEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return receiptEnvironmentValue(env, 'RECEIPT_SIGNING_ENABLED') === 'true';
}
