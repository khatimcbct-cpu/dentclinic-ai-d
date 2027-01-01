/* Cron entry point: its output goes to the cron log. */
/**
 * DentClinic AI DZ — scheduled tasks (cPanel Cron Jobs or a VPS timer), every 5 minutes:
 *   cd ~/dentclinic/cpanel/app && node task.cjs >> ~/dentclinic/storage/tasks.log 2>&1
 * Runs the messaging pass (WhatsApp reminders, campaigns, follow-up rules) and the nightly
 * automatic backup, with the version chosen by current-version (in-app updates), like app.cjs.
 * Does nothing while an update is being installed.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DATA = path.resolve(__dirname, '../..');
let root = DATA;
try {
  const v = fs.readFileSync(path.join(DATA, 'current-version'), 'utf8').trim();
  if (/^\d+\.\d+\.\d+$/.test(v) && fs.existsSync(path.join(DATA, 'versions', v, 'api', 'dist'))) root = path.join(DATA, 'versions', v);
} catch {
  /* first installed version */
}
try {
  const s = JSON.parse(fs.readFileSync(path.join(DATA, 'storage', 'update', 'state.json'), 'utf8'));
  if (['downloading', 'verifying', 'backing_up', 'installing', 'restarting'].includes(s.status)) process.exit(0);
} catch {
  /* no update state */
}
process.env.DENTCLINIC_DATA_ROOT = DATA;
process.env.NODE_ENV = 'production';
import(pathToFileURL(path.join(root, 'api', 'dist', 'cli', 'messaging-run.js')).href).catch((err) => {
  console.error(new Date().toISOString(), 'task failed:', err);
  process.exitCode = 1;
});
