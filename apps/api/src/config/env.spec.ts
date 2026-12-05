import { randomBytes } from 'node:crypto';
import { loadConfig } from './env.js';

const base = { DATABASE_URL: 'mysql://u:p@localhost:3306/db' };

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c.API_PORT).toBe(4000);
    expect(c.COOKIE_SECURE).toBe(false);
    expect(c.SESSION_MAX_HOURS).toBe(12);
  });

  it('refuses insecure production settings', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/APP_ENCRYPTION_KEY[\s\S]*COOKIE_SECURE/);
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true', APP_ENCRYPTION_KEY: randomBytes(32).toString('base64') }),
    ).not.toThrow();
  });

  it('validates the encryption key length and setup token length', () => {
    expect(() => loadConfig({ ...base, APP_ENCRYPTION_KEY: randomBytes(16).toString('base64') })).toThrow(/32 bytes/);
    expect(() => loadConfig({ ...base, SETUP_TOKEN: 'short' })).toThrow(/SETUP_TOKEN/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
