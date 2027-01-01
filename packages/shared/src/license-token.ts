/// <reference types="node" />
/**
 * Signed licence tokens and release manifests (Node.js only: import from
 * '@dentclinic/shared/license-token', never from the web app).
 *
 * Token: `dcl1.<base64url(JSON payload)>.<base64url(Ed25519 signature of "dcl1.<payload>")>`.
 * Public keys travel as base64 DER (SubjectPublicKeyInfo), e.g. "MCowBQYDK2VwAyEA…".
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from 'node:crypto';
import { licensePayloadSchema, type LicensePayload } from './schemas/system.js';

const PREFIX = 'dcl1';

export function generateSigningKeyPair(): { privateKeyPem: string; publicKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  };
}

export function publicKeyFromPrivate(privateKeyPem: string): string {
  return createPublicKey(createPrivateKey(privateKeyPem)).export({ type: 'spki', format: 'der' }).toString('base64');
}

/** Parses a base64 DER Ed25519 public key; throws when it is not one. */
export function parsePublicKey(base64Der: string): KeyObject {
  const key = createPublicKey({ key: Buffer.from(base64Der.trim(), 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Not an Ed25519 public key');
  return key;
}

export function signData(data: string, privateKeyPem: string): string {
  return sign(null, Buffer.from(data, 'utf8'), createPrivateKey(privateKeyPem)).toString('base64url');
}

export function verifyData(data: string, signature: string, publicKey: KeyObject | string): boolean {
  try {
    const key = typeof publicKey === 'string' ? parsePublicKey(publicKey) : publicKey;
    return verify(null, Buffer.from(data, 'utf8'), key, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

export function signLicenseToken(payload: LicensePayload, privateKeyPem: string): string {
  const body = `${PREFIX}.${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;
  return `${body}.${signData(body, privateKeyPem)}`;
}

export type TokenCheck =
  | { ok: true; payload: LicensePayload }
  | { ok: false; reason: 'malformed' | 'signature' | 'payload' };

/** Verifies the signature and the payload shape. Expiry and installation are checked by the caller. */
export function verifyLicenseToken(token: string, publicKey: KeyObject | string): TokenCheck {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX || !parts[1] || !parts[2]) return { ok: false, reason: 'malformed' };
  const body = `${parts[0]}.${parts[1]}`;
  if (!verifyData(body, parts[2], publicKey)) return { ok: false, reason: 'signature' };
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'payload' };
  }
  const parsed = licensePayloadSchema.safeParse(json);
  return parsed.success ? { ok: true, payload: parsed.data } : { ok: false, reason: 'payload' };
}
