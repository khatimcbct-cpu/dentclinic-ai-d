import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp, API_PREFIX } from './bootstrap.js';
import { loadConfig } from './config/env.js';
import { loadEnvFiles } from './load-env.js';

loadEnvFiles();
const config = loadConfig();
const app = await createApp(config);
// cPanel (Phusion Passenger) provides PORT; otherwise API_PORT is used.
const port = Number(process.env['PORT'] ?? config.API_PORT);
await app.listen(port, config.API_HOST);
const logger = new Logger('Bootstrap');
logger.log(`API listening on http://${config.API_HOST}:${port}/${API_PREFIX}`);
if (config.SWAGGER_ENABLED) logger.log(`Swagger UI: http://${config.API_HOST}:${port}/api/docs`);
