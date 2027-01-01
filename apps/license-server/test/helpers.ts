import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config as dotenv } from 'dotenv';
import { generateSigningKeyPair } from '@dentclinic/shared/license-token';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDb, type Db } from '../src/db.js';

export function testDatabaseUrl(): string {
  dotenv({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });
  const url = process.env['LICENSE_TEST_DATABASE_URL'];
  if (!url || !/_test\b/.test(url)) throw new Error('LICENSE_TEST_DATABASE_URL must point to a *_test database');
  return url;
}

export const PUBLIC_URL = 'http://licences.test';
export const ADMIN_HEADERS = { 'X-Requested-With': 'dcl-admin', Origin: PUBLIC_URL };

export async function createTestServer() {
  const url = testDatabaseUrl();
  const storage = mkdtempSync(path.join(os.tmpdir(), 'dcl-license-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    LICENSE_DATABASE_URL: url,
    LICENSE_PUBLIC_URL: PUBLIC_URL,
    LICENSE_STORAGE_DIR: storage,
    LICENSE_GRACE_DAYS: '30',
  });
  const db: Db = createDb(url);
  for (const t of ['audit_logs', 'installations', 'releases', 'licenses', 'clinics', 'admin_sessions', 'admins', 'system_state']) {
    await db.$executeRawUnsafe(`DELETE FROM \`${t}\``);
  }
  const keys = generateSigningKeyPair();
  return { app: createApp({ config, db, keys }), db, keys, storage, config };
}
