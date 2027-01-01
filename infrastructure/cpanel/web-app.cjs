/**
 * cPanel "Setup Node.js App" startup file for the web front-end.
 * Packaged as <release>/cpanel/web/app.cjs — use <release>/cpanel/web as the Application root.
 * Loads the Next.js standalone server from <release>/web/apps/web/server.js (Passenger sets PORT).
 */
const path = require('node:path');
process.env.NODE_ENV = 'production';
// Follows <install>/current-version after an in-app update (versions/<x.y.z>), like cpanel/app/app.cjs.
function versionRoot(data) {
  try {
    const v = require('node:fs').readFileSync(path.join(data, 'current-version'), 'utf8').trim();
    const dir = path.join(data, 'versions', v);
    if (/^\d+\.\d+\.\d+$/.test(v) && require('node:fs').existsSync(path.join(dir, 'api', 'dist'))) return dir;
  } catch {
    /* first installed version */
  }
  return data;
}
const DATA = path.resolve(__dirname, '../..');
process.env.DENTCLINIC_DATA_ROOT = DATA;
const appDir = path.join(versionRoot(DATA), 'web', 'apps', 'web');
process.chdir(appDir);
require(path.join(appDir, 'server.js'));
