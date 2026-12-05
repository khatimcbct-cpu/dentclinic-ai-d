import { describe, expect, it } from 'vitest';
import { formatAlgerianPhone, normalizeAlgerianPhone } from './phone.js';

describe('normalizeAlgerianPhone', () => {
  it.each([
    ['0550123456', '+213550123456', 'mobile'],
    ['0661 23 45 67', '+213661234567', 'mobile'],
    ['07-71-23-45-67', '+213771234567', 'mobile'],
    ['+213 550 12 34 56', '+213550123456', 'mobile'],
    ['00213550123456', '+213550123456', 'mobile'],
    ['213550123456', '+213550123456', 'mobile'],
    ['021234567', '+21321234567', 'landline'],
    ['+213 21 23 45 67', '+21321234567', 'landline'],
    ['038 86 12 34', '+21338861234', 'landline'],
  ])('normalises %s', (input, e164, type) => {
    expect(normalizeAlgerianPhone(input)).toMatchObject({ e164, type });
  });

  it.each([
    '',
    '12345',
    '0150123456', // invalid mobile prefix
    '055012345', // too short
    '05501234567', // too long
    '+33612345678', // foreign number
    '0550abc456',
    '0812345678',
  ])('rejects %s', (input) => {
    expect(normalizeAlgerianPhone(input)).toBeNull();
  });
});

describe('formatAlgerianPhone', () => {
  it('formats mobile and landline numbers', () => {
    expect(formatAlgerianPhone('+213550123456')).toBe('0550 12 34 56');
    expect(formatAlgerianPhone('+21321234567')).toBe('021 23 45 67');
  });
  it('returns invalid input unchanged', () => {
    expect(formatAlgerianPhone('abc')).toBe('abc');
  });
});
