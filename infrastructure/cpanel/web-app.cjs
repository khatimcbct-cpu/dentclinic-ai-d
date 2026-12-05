/**
 * cPanel "Setup Node.js App" startup file for the web front-end.
 * Packaged as <release>/cpanel/web/app.cjs — use <release>/cpanel/web as the Application root.
 * Loads the Next.js standalone server from <release>/web/apps/web/server.js (Passenger sets PORT).
 */
const path = require('node:path');
process.env.NODE_ENV = 'production';
const appDir = path.resolve(__dirname, '../../web/apps/web');
process.chdir(appDir);
require(path.join(appDir, 'server.js'));
