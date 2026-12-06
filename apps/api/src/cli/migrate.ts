/**
 * Applies pending database migrations without the Prisma CLI (used by release packages):
 *   node dist/cli/migrate.js            apply pending migrations
 *   node dist/cli/migrate.js status     report only
 * Reads DATABASE_URL from the environment or .env. Migrations are read from MIGRATIONS_DIR, else
 * <api>/migrations (release layout), else packages/database/prisma/migrations (monorepo).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { runMigrations } from '@dentclinic/database/migrate';
import { loadEnvFiles } from '../load-env.js';

loadEnvFiles();
const mode = process.argv[2] === 'status' ? 'status' : 'deploy';
const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('DATABASE_URL is not set (export it or create .env in the installation folder).');
  process.exit(1);
}
const dir = [
  process.env['MIGRATIONS_DIR'],
  path.resolve(import.meta.dirname, '../../migrations'),
  path.resolve(import.meta.dirname, '../../../../packages/database/prisma/migrations'),
].find((d): d is string => !!d && existsSync(d));
if (!dir) {
  console.error('Migrations folder not found (set MIGRATIONS_DIR).');
  process.exit(1);
}

try {
  const { applied, plan } = await runMigrations({ url, dir, mode, log: (l) => console.log(l) });
  if (mode === 'deploy') {
    console.log(applied.length ? `${applied.length} migration(s) applied.` : 'No pending migrations.');
    console.log('Database schema is up to date!');
  } else if (plan.pending.length) {
    console.log(`${plan.pending.length} pending migration(s): ${plan.pending.map((m) => m.name).join(', ')}`);
    process.exitCode = 1;
  } else {
    console.log('Database schema is up to date!');
  }
  if (plan.unknown.length) console.log(`note: applied migrations not in this package: ${plan.unknown.join(', ')}`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
