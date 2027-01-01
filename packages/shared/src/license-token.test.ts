import { describe, expect, it } from 'vitest';
import {
  generateSigningKeyPair,
  publicKeyFromPrivate,
  signData,
  signLicenseToken,
  verifyData,
  verifyLicenseToken,
} from './license-token.js';
import { compareVersions, licenseKeySchema, normalizeLicenseKey, type LicensePayload } from './schemas/system.js';

const payload: LicensePayload = {
  v: 1,
  lid: 'lic_1',
  inst: '0b6f2a4e-6c1d-4f7e-9b1a-2c3d4e5f6a7b',
  clinic: 'Clinique El Amel',
  plan: 'LIFETIME',
  features: ['whatsapp', 'ai'],
  maxUsers: 10,
  maxBranches: null,
  expiresAt: null,
  maintenanceUntil: '2028-01-01T00:00:00.000Z',
  iat: 1_800_000_000,
  exp: 1_802_592_000,
};

describe('licence tokens', () => {
  const keys = generateSigningKeyPair();

  it('round-trips a signed token', () => {
    const token = signLicenseToken(payload, keys.privateKeyPem);
    expect(verifyLicenseToken(token, keys.publicKey)).toEqual({ ok: true, payload });
    expect(publicKeyFromPrivate(keys.privateKeyPem)).toBe(keys.publicKey);
  });

  it('rejects a token signed by another key', () => {
    const other = generateSigningKeyPair();
    const token = signLicenseToken(payload, other.privateKeyPem);
    expect(verifyLicenseToken(token, keys.publicKey)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rejects a tampered payload', () => {
    const token = signLicenseToken(payload, keys.privateKeyPem);
    const [p, , s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...payload, features: ['whatsapp', 'ai', 'telephony', 'marketing'] })).toString('base64url');
    expect(verifyLicenseToken(`${p}.${forged}.${s}`, keys.publicKey).ok).toBe(false);
  });

  it('rejects malformed tokens and invalid keys without throwing', () => {
    expect(verifyLicenseToken('nope', keys.publicKey)).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyLicenseToken(signLicenseToken(payload, keys.privateKeyPem), 'not-a-key').ok).toBe(false);
  });

  it('signs arbitrary data (release manifests)', () => {
    const sig = signData('{"version":"1.0.1"}', keys.privateKeyPem);
    expect(verifyData('{"version":"1.0.1"}', sig, keys.publicKey)).toBe(true);
    expect(verifyData('{"version":"1.0.2"}', sig, keys.publicKey)).toBe(false);
  });
});

describe('licence keys and versions', () => {
  it('normalises keys typed with spaces, lower case or missing dashes', () => {
    expect(normalizeLicenseKey(' dcl-abcd efgh-jkmn-pqrs ')).toBe('DCL-ABCD-EFGH-JKMN-PQRS');
    expect(licenseKeySchema.parse('dclabcdefghjkmnpqrs')).toBe('DCL-ABCD-EFGH-JKMN-PQRS');
    expect(licenseKeySchema.safeParse('DCL-ABCD-EFGH-JKMN').success).toBe(false);
    expect(licenseKeySchema.safeParse('DCL-ABCD-EFGH-JKMN-PQRI').success).toBe(false); // I is not Crockford
  });

  it('compares versions numerically', () => {
    expect(compareVersions('1.0.10', '1.0.9')).toBeGreaterThan(0);
    expect(compareVersions('0.9.0', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
  });
});
