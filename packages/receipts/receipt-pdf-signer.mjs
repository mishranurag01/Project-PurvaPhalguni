import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createPrivateKey, createPublicKey, X509Certificate } from 'node:crypto';
import { SignPdf } from '@signpdf/signpdf';
import { P12Signer } from '@signpdf/signer-p12';
import { receiptVerifyPdfIntegrity } from './receipt-pdf-integrity.mjs';
import { LEGACY_ENVIRONMENT_PREFIX } from './receipt-legacy-compatibility.mjs';

function signingEnvironmentValue(key) {
  const current = process.env['RECEIPT_' + key];
  const previous = process.env[LEGACY_ENVIRONMENT_PREFIX + key];
  if (current !== undefined && previous !== undefined && current !== previous)
    throw new Error('Conflicting receipt signing configuration');
  return current ?? previous;
}

function runOpenSsl(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.OPENSSL_BIN || 'openssl', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const stdout = []; let stderr = ''; let size = 0;
    child.stdout.on('data', b => { size += b.length; if (size > 4 * 1024 * 1024) child.kill(); else stdout.push(b); });
    child.stderr.on('data', b => { stderr += b.toString().slice(0, 2048); });
    const timer = setTimeout(() => child.kill(), 15_000);
    child.on('error', () => { clearTimeout(timer); reject(new Error('Signing configuration could not be loaded')); });
    child.on('close', code => { clearTimeout(timer); if (code !== 0) reject(new Error('Signing operation failed')); else resolve(Buffer.concat(stdout)); });
    child.stdin.end(input);
  });
}

const readSecretFile = async path => {
  const stat = await fs.stat(path);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0) throw new Error('Signing secret file permissions must be owner-only');
  return fs.readFile(path);
};
const readCertificateFile = async path => fs.readFile(path);

/** Backend-only PKCS#12 signing. Config supplies secret file paths and explicit self-signed certificate trust. */
export async function receiptSignPdf(pdfBytes, options = {}) {
  const keyPath = options.keyPath || signingEnvironmentValue('SIGNING_KEY_FILE');
  const certPath = options.certPath || signingEnvironmentValue('SIGNING_CERT_FILE');
  if (!keyPath || !certPath) throw new Error('Receipt signing is not configured');
  let stage = 'credential-loading';
  try {
    const [key, cert] = await Promise.all([readSecretFile(keyPath), readCertificateFile(certPath)]);
    stage = 'certificate-validation';
    const certInfo = (await runOpenSsl(['x509', '-noout', '-checkend', '0', '-fingerprint', '-sha256', '-subject'], cert)).toString();
    const fingerprint = /Fingerprint=([A-F0-9:]+)/i.exec(certInfo)?.[1]?.replaceAll(':', '').toLowerCase();
    if (!fingerprint || !/subject=/i.test(certInfo)) throw new Error();
    // OpenSSL rejects a non-matching key/certificate pair before the key is used.
    stage = 'key-certificate-match';
    const privateKey = createPrivateKey(key);
    const certificate = new X509Certificate(cert);
    if (!createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).equals(certificate.publicKey.export({ type: 'spki', format: 'der' }))) throw new Error();
    // P12 is generated in memory and its temporary passphrase is not logged or persisted.
    stage = 'p12-preparation';
    const p12 = await runOpenSsl(['pkcs12', '-export', '-inkey', keyPath, '-in', certPath, '-passout', 'pass:'], Buffer.alloc(0));
    stage = 'pdf-signing';
    const signed = Buffer.from(await new SignPdf().sign(Buffer.from(pdfBytes), new P12Signer(p12, { passphrase: '' })));
    stage = 'integrity-verification';
    await receiptVerifyPdfIntegrity(signed);
    // Legacy signer callers remain compatible. When an issuer pin is configured, enforce exact match.
    const trustedFingerprint = options.trustedFingerprint || signingEnvironmentValue('SIGNING_CERT_SHA256');
    stage = 'issuer-fingerprint';
    if (trustedFingerprint && fingerprint !== trustedFingerprint.replaceAll(':', '').toLowerCase())
      throw new Error();
    return signed;
  } catch { throw new Error(`Receipt signing failed closed at ${stage}`); }
}

export async function receiptVerifySignerIdentity(pdfBytes, options = {}) {
  const certPath = options.certPath || signingEnvironmentValue('SIGNING_CERT_FILE');
  const fingerprint = options.trustedFingerprint || signingEnvironmentValue('SIGNING_CERT_SHA256');
  if (!certPath || !fingerprint) return false;
  try {
    await receiptVerifyPdfIntegrity(pdfBytes);
    const cert = await readCertificateFile(certPath);
    const info = (await runOpenSsl(['x509', '-noout', '-checkend', '0', '-fingerprint', '-sha256'], cert)).toString().toLowerCase();
    return info.replace(/[^a-f0-9]/g, '').includes(fingerprint.toLowerCase().replace(/[^a-f0-9]/g, ''));
  } catch { return false; }
}

/** Strict runtime adapter: requires an explicit certificate pin; isolated legacy tests may use the compatible signer directly. */
export function createReceiptProductionSigner(config = {}) {
  const keyPath = config.keyPath || signingEnvironmentValue('SIGNING_KEY_FILE');
  const certPath = config.certPath || signingEnvironmentValue('SIGNING_CERT_FILE');
  const trustedFingerprint = config.trustedFingerprint || signingEnvironmentValue('SIGNING_CERT_SHA256');
  if (!keyPath || !certPath || !trustedFingerprint) throw new Error('Receipt production signer configuration is incomplete');
  return Object.freeze({
    signPdf: bytes => receiptSignPdf(bytes, { keyPath, certPath, trustedFingerprint }),
    verifySignerIdentity: bytes => receiptVerifySignerIdentity(bytes, { certPath, trustedFingerprint }),
  });
}
