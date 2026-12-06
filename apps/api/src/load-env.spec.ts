import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyReleaseDefaults, parseConfigEnv } from './load-env.js';
import { loadConfig } from './config/env.js';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'dc-release-'));

describe('release defaults (install without a terminal)', () => {
  it('applies production defaults and builds DATABASE_URL with encoded credentials', () => {
    const root = tmp();
    const env: NodeJS.ProcessEnv = {
      APP_URL: 'https://clinique.dz',
      DB_NAME: 'cp_dc',
      DB_USER: 'cp_user',
      DB_PASSWORD: 'p@ss:w/rd$#1%',
    };
    applyReleaseDefaults(root, env);
    expect(env['NODE_ENV']).toBe('production');
    expect(env['COOKIE_SECURE']).toBe('true');
    expect(env['STORAGE_DIR']).toBe(path.join(root, 'storage'));
    const url = new URL(env['DATABASE_URL']!);
    expect(decodeURIComponent(url.password)).toBe('p@ss:w/rd$#1%');
    expect(url.hostname).toBe('localhost');
    expect(url.pathname).toBe('/cp_dc');
    // The resulting environment passes the production validation.
    expect(() => loadConfig(env)).not.toThrow();
  });

  it('generates the encryption key once, stores it with mode 600 and reuses it', () => {
    const root = tmp();
    const a: NodeJS.ProcessEnv = { DATABASE_URL: 'mysql://u:p@localhost/db' };
    applyReleaseDefaults(root, a);
    const file = path.join(root, 'storage', 'encryption.key');
    expect(Buffer.from(a['APP_ENCRYPTION_KEY']!, 'base64')).toHaveLength(32);
    expect(readFileSync(file, 'utf8').trim()).toBe(a['APP_ENCRYPTION_KEY']);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const b: NodeJS.ProcessEnv = { DATABASE_URL: 'mysql://u:p@localhost/db' };
    applyReleaseDefaults(root, b);
    expect(b['APP_ENCRYPTION_KEY']).toBe(a['APP_ENCRYPTION_KEY']);
  });

  it('never overrides explicit values', () => {
    const root = tmp();
    const key = Buffer.alloc(32, 7).toString('base64');
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: 'production',
      DATABASE_URL: 'mysql://x:y@db/explicit',
      DB_NAME: 'ignored',
      DB_USER: 'ignored',
      APP_ENCRYPTION_KEY: key,
      STORAGE_DIR: '/srv/storage',
    };
    applyReleaseDefaults(root, env);
    expect(env['DATABASE_URL']).toBe('mysql://x:y@db/explicit');
    expect(env['APP_ENCRYPTION_KEY']).toBe(key);
    expect(env['STORAGE_DIR']).toBe('/srv/storage');
  });
});

describe('config.env parser', () => {
  it('keeps #, $, spaces and = inside values and skips comments and empty values', () => {
    const env = parseConfigEnv(
      '# comment\r\nAPP_URL=https://c.dz\nDB_PASSWORD= P@ss:w/rd$#1%x = ok \nDB_NAME=\n  # indented comment\nDB_USER="cp user"\nbad line\nlower=x\n',
    );
    expect(env).toEqual({ APP_URL: 'https://c.dz', DB_PASSWORD: 'P@ss:w/rd$#1%x = ok', DB_USER: 'cp user' });
  });
});
