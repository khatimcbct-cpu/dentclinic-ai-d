import 'reflect-metadata';
import path from 'node:path';
import { Logger, type INestApplication } from '@nestjs/common';
import { runMigrations } from '@dentclinic/database/migrate';
import { createApp } from './bootstrap.js';
import { loadConfig, type AppConfig } from './config/env.js';
import { dataRoot, loadEnvFiles, migrationsDir, releaseRoot } from './load-env.js';
import { completeUpdate, handleUpdateStateAtBoot } from './modules/updates/update-boot.js';
import { UpdateFiles } from './modules/updates/update-files.js';
import { UpdatesService } from './modules/updates/updates.service.js';
import { MaintenanceService } from './modules/license/maintenance.service.js';

/**
 * Loads the configuration and builds the Nest application, without listening. In a release
 * package it also explains a missing config.env entry in plain words, finishes or rolls back an
 * in-app update (see modules/updates) and applies pending migrations (AUTO_MIGRATE, default
 * true), so that an install needs no terminal.
 * Used by main.ts (own HTTP port) and handler.ts (mounted inside the single application).
 */
export async function prepareApi(): Promise<{ app: INestApplication; config: AppConfig }> {
  loadEnvFiles();
  const root = releaseRoot();
  const data = dataRoot(root);
  if (root && data) {
    const missing = [];
    if (!process.env['APP_URL'] || /votre-domaine|example\./.test(process.env['APP_URL'])) missing.push('APP_URL');
    if (!process.env['DATABASE_URL']) missing.push('DB_NAME, DB_USER, DB_PASSWORD');
    if (missing.length) {
      throw new Error(`Configuration incomplete: fill ${missing.join(' and ')} in ${path.join(data, 'config.env')}`);
    }
  }
  const config = loadConfig();
  const logger = new Logger('Bootstrap');
  const files = root && data ? new UpdateFiles(data, path.resolve(config.STORAGE_DIR)) : null;
  let newVersion = false;
  if (files) {
    newVersion = await handleUpdateStateAtBoot(files, {
      databaseUrl: config.DATABASE_URL,
      migrationsDir: migrationsDir(),
      log: (l) => logger.warn(l),
    });
  }
  if (root && process.env['AUTO_MIGRATE'] !== 'false') {
    const { applied } = await runMigrations({
      url: config.DATABASE_URL,
      dir: migrationsDir(),
      mode: 'deploy',
      lockTimeout: 120, // several processes may start at once: the others wait
      log: (l) => logger.log(l),
    });
    if (applied.length) logger.log(`${applied.length} database migration(s) applied`);
  }
  const app = await createApp(config);
  if (files && newVersion) {
    // Nest modules must initialise too (database connection checks run in onModuleInit).
    await app.init();
    completeUpdate(files);
    // Writes the audit entry and the history line now rather than at the next start.
    await app.get(UpdatesService).onApplicationBootstrap();
    app.get(MaintenanceService).end('update');
    logger.log('Update completed');
  }
  return { app, config };
}
