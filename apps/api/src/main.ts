import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp, API_PREFIX } from './bootstrap.js';
import { loadConfig } from './config/env.js';
import path from 'node:path';
import { runMigrations } from '@dentclinic/database/migrate';
import { loadEnvFiles, releaseRoot } from './load-env.js';

loadEnvFiles();
const root = releaseRoot();
if (root) {
  // Release package: explain a missing config.env entry in plain words (cookies and the Origin
  // check depend on APP_URL) instead of a schema error.
  const missing = [];
  if (!process.env['APP_URL'] || /votre-domaine|example\./.test(process.env['APP_URL'])) missing.push('APP_URL');
  if (!process.env['DATABASE_URL']) missing.push('DB_NAME, DB_USER, DB_PASSWORD');
  if (missing.length) {
    throw new Error(`Configuration incomplete: fill ${missing.join(' and ')} in ${path.join(root, 'config.env')}`);
  }
}
const config = loadConfig();
const logger = new Logger('Bootstrap');

if (root) {
  // Apply pending migrations, so that an install needs no terminal.
  // Disable with AUTO_MIGRATE=false to run ./migrate.sh by hand instead.
  if (process.env['AUTO_MIGRATE'] !== 'false') {
    const { applied } = await runMigrations({
      url: config.DATABASE_URL,
      dir: path.join(root, 'api', 'migrations'),
      mode: 'deploy',
      lockTimeout: 120, // Passenger may start several processes at once: the others wait.
      log: (l) => logger.log(l),
    });
    if (applied.length) logger.log(`${applied.length} database migration(s) applied`);
  }
}

const app = await createApp(config);
// cPanel (Phusion Passenger) provides PORT; otherwise API_PORT is used.
const port = Number(process.env['PORT'] ?? config.API_PORT);
await app.listen(port, config.API_HOST);
logger.log(`API listening on http://${config.API_HOST}:${port}/${API_PREFIX}`);
if (config.SWAGGER_ENABLED) logger.log(`Swagger UI: http://${config.API_HOST}:${port}/api/docs`);
