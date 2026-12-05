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

import(pathToFileURL(path.resolve(__dirname, '../../api/dist/main.js')).href).catch((err) => {
  console.error(err);
  process.exit(1);
});
