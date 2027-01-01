import path from 'node:path';
import { runMigrations } from '@dentclinic/database/migrate';
import { testDatabaseUrl } from './helpers.js';

export default async function setup(): Promise<void> {
  await runMigrations({ url: testDatabaseUrl(), dir: path.resolve(import.meta.dirname, '../prisma/migrations'), mode: 'deploy' });
}
