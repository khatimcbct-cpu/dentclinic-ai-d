import 'reflect-metadata';
import path from 'node:path';
import { Logger, type INestApplication } from '@nestjs/common';
import { runMigrations } from '@dentclinic/database/migrate';
import { createApp } from './bootstrap.js';
import { loadConfig, type AppConfig } from './config/env.js';
import { loadEnvFiles, releaseRoot } from './load-env.js';

/**
 * Loads the configuration and builds the Nest application, without listening. In a release
 * package it also explains a missing config.env entry in plain words and applies pending
 * migrations (AUTO_MIGRATE, default true), so that an install needs no terminal.
 * Used by main.ts (own HTTP port) and handler.ts (mounted inside the single cPanel application).
 */
export async function prepareApi(): Promise<{ app: INestApplication; config: AppConfig }> {
  loadEnvFiles();
  const root = releaseRoot();
  if (root) {
    const missing = [];
    if (!process.env['APP_URL'] || /votre-domaine|example\./.test(process.env['APP_URL'])) missing.push('APP_URL');
    if (!process.env['DATABASE_URL']) missing.push('DB_NAME, DB_USER, DB_PASSWORD');
    if (missing.length) {
      throw new Error(`Configuration incomplete: fill ${missing.join(' and ')} in ${path.join(root, 'config.env')}`);
    }
  }
  const config = loadConfig();
  if (root && process.env['AUTO_MIGRATE'] !== 'false') {
    const logger = new Logger('Bootstrap');
    const { applied } = await runMigrations({
      url: config.DATABASE_URL,
      dir: path.join(root, 'api', 'migrations'),
      mode: 'deploy',
      lockTimeout: 120, // several processes may start at once: the others wait
      log: (l) => logger.log(l),
    });
    if (applied.length) logger.log(`${applied.length} database migration(s) applied`);
  }
  return { app: await createApp(config), config };
}
