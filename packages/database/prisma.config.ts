import { config } from 'dotenv';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Environment variables already set (cPanel, systemd, CI) take precedence;
// otherwise the repository-root .env is used.
config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node dist/src/seed.js',
  },
  datasource: {
    url: process.env['DATABASE_URL'] ?? '',
    shadowDatabaseUrl: process.env['SHADOW_DATABASE_URL'],
  },
});
