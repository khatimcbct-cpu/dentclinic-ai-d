import { execSync } from 'node:child_process';
import path from 'node:path';
import { testDatabaseUrl } from './helpers.js';

/** Applies all migrations to the dedicated test database before the suite. */
export default function setup(): void {
  const url = testDatabaseUrl();
  execSync('pnpm exec prisma migrate deploy', {
    cwd: path.resolve(import.meta.dirname, '../../../packages/database'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
