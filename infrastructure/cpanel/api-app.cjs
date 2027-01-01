/**
 * cPanel "Setup Node.js App" startup file for the API.
 * Packaged as <release>/cpanel/api/app.cjs — use <release>/cpanel/api as the Application root.
 * (CloudLinux's Node.js Selector refuses application roots that contain node_modules, so the
 * startup file lives in its own folder and loads the API from <release>/api.)
 * Passenger loads startup files with require(); the API is an ES module with top-level await,
 * so it is loaded through a dynamic import.
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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

import(pathToFileURL(path.join(versionRoot(DATA), 'api', 'dist', 'main.js')).href).catch((err) => {
  console.error(err);
  process.exit(1);
});
