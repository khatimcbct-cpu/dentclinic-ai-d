import { randomBytes } from 'node:crypto';
import { randomToken, safeEqual, SecretBox, sha256 } from './crypto.js';

describe('crypto utilities', () => {
  it('generates unique url-safe tokens', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('hashes deterministically', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('compares in constant time and handles different lengths', () => {
    expect(safeEqual('token', 'token')).toBe(true);
    expect(safeEqual('token', 'tokem')).toBe(false);
    expect(safeEqual('token', 'token-longer')).toBe(false);
  });
});

describe('SecretBox', () => {
  const key = randomBytes(32).toString('base64');

  it('round-trips and uses a random IV', () => {
    const box = new SecretBox(key);
    const a = box.encrypt('sk-secret-value');
    expect(a).not.toContain('sk-secret');
    expect(box.encrypt('sk-secret-value')).not.toBe(a);
    expect(box.decrypt(a)).toBe('sk-secret-value');
  });

  it('rejects tampering, wrong key and wrong associated data', () => {
    const box = new SecretBox(key);
    const payload = box.encrypt('secret', 'integration:whatsapp');
    const parts = payload.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => box.decrypt(parts.join('.'), 'integration:whatsapp')).toThrow();
    expect(() => new SecretBox(randomBytes(32).toString('base64')).decrypt(payload, 'integration:whatsapp')).toThrow();
    expect(() => box.decrypt(payload, 'integration:other')).toThrow();
  });

  it('requires a 32-byte key', () => {
    expect(() => new SecretBox(randomBytes(16).toString('base64'))).toThrow();
  });
});
