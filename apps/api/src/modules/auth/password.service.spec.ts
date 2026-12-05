import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes with Argon2id and verifies', async () => {
    const hash = await service.hash('Tlemcen2026!');
    expect(hash.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true);
    expect(await service.verify(hash, 'Tlemcen2026!')).toBe(true);
    expect(await service.verify(hash, 'tlemcen2026!')).toBe(false);
  });

  it('returns false for malformed hashes instead of throwing', async () => {
    expect(await service.verify('not-a-hash', 'x')).toBe(false);
  });

  it('salts each hash', async () => {
    expect(await service.hash('SamePassword1')).not.toBe(await service.hash('SamePassword1'));
  });
});
