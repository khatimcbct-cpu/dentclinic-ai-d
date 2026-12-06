import { Logger } from '@nestjs/common';
import { API_PREFIX } from './bootstrap.js';
import { prepareApi } from './start.js';

const { app, config } = await prepareApi();
// cPanel (Phusion Passenger) provides PORT; otherwise API_PORT is used.
const port = Number(process.env['PORT'] ?? config.API_PORT);
await app.listen(port, config.API_HOST);
const logger = new Logger('Bootstrap');
logger.log(`API listening on http://${config.API_HOST}:${port}/${API_PREFIX}`);
if (config.SWAGGER_ENABLED) logger.log(`Swagger UI: http://${config.API_HOST}:${port}/api/docs`);
