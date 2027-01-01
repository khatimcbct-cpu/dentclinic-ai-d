import path from 'node:path';
import { runMigrations } from '@dentclinic/database/migrate';
import { AdminAuth } from './admin-auth.js';
import { createApp } from './app.js';
import { PACKAGE_ROOT, isReleasePackage, loadConfig } from './config.js';
import { createDb } from './db.js';
import { loadSigningKeys } from './keys.js';

/**
 * Loads the configuration, applies pending migrations (release package), loads or creates the
 * signing key and the setup code, and returns the Express application.
 */
export async function prepareServer(log: (line: string) => void = (l) => process.stdout.write(`${l}\n`)) {
  const config = loadConfig();
  if (isReleasePackage()) {
    const { applied } = await runMigrations({
      url: config.LICENSE_DATABASE_URL,
      dir: path.join(PACKAGE_ROOT, 'migrations'),
      mode: 'deploy',
      lockTimeout: 120,
      log,
    });
    if (applied.length) log(`${applied.length} migration(s) applied`);
  }
  const db = createDb(config.LICENSE_DATABASE_URL);
  const keys = loadSigningKeys(config.LICENSE_STORAGE_DIR);
  await new AdminAuth(db, config.LICENSE_STORAGE_DIR, config.LICENSE_SESSION_HOURS).ensureSetupToken(log);
  return { app: createApp({ config, db, keys }), config, db };
}
