import { prepareServer } from './server.js';

const { app, config } = await prepareServer();
// cPanel (Passenger) provides PORT.
const port = Number(process.env['PORT'] ?? config.LICENSE_PORT);
const server = process.env['PORT'] ? app.listen(port) : app.listen(port, config.LICENSE_HOST);
server.on('listening', () => process.stdout.write(`Licence server listening on port ${port} (${config.LICENSE_PUBLIC_URL})\n`));
