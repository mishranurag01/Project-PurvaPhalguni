import crypto from 'node:crypto';
import { LEGACY_TOKEN_AAD_PREFIX } from './receipt-legacy-compatibility.mjs';

const decodeKey = value => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Receipt token protection configuration is invalid');
  const key = Buffer.from(value, 'base64url');
  const requiredKeyBytes = crypto.getCipherInfo('aes-256-gcm')?.keyLength;
  if (!requiredKeyBytes || key.length !== requiredKeyBytes) throw new Error('Receipt token protection configuration is invalid');
  return key;
};

/** AES-256-GCM envelope. Keep every referenced version key until stored tokens are rewrapped. */
export function createReceiptTokenProtector({ activeVersion, keys }) {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(activeVersion || '') || !keys || !Object.hasOwn(keys, activeVersion))
    throw new Error('Receipt token protection configuration is invalid');
  const decoded = new Map(Object.entries(keys).map(([version, key]) => [version, decodeKey(key)]));
  for (const version of decoded.keys()) if (!/^[A-Za-z0-9_-]{1,32}$/.test(version)) throw new Error('Receipt token protection configuration is invalid');
  return Object.freeze({
    protect(token) {
      if (typeof token !== 'string' || token.length < 32 || token.length > 512) throw new Error('Invalid verification token');
      const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', decoded.get(activeVersion), iv);
      cipher.setAAD(Buffer.from(LEGACY_TOKEN_AAD_PREFIX + activeVersion));
      const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
      return `v1.${activeVersion}.${iv.toString('base64url')}.${ciphertext.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}`;
    },
    recover(envelope) {
      try {
        const [format, version, ivText, bodyText, tagText, extra] = String(envelope).split('.');
        if (format !== 'v1' || extra !== undefined || !decoded.has(version)) throw new Error();
        const iv = Buffer.from(ivText, 'base64url'), body = Buffer.from(bodyText, 'base64url'), tag = Buffer.from(tagText, 'base64url');
        if (iv.length !== 12 || tag.length !== 16 || body.length < 32) throw new Error();
        const decipher = crypto.createDecipheriv('aes-256-gcm', decoded.get(version), iv);
        decipher.setAAD(Buffer.from(LEGACY_TOKEN_AAD_PREFIX + version)); decipher.setAuthTag(tag);
        const token = Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
        if (token.length < 32 || token.length > 512) throw new Error();
        return token;
      } catch { throw new Error('Verification token recovery failed'); }
    },
  });
}
