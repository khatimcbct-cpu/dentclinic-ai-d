/* Startup script: its output is the Passenger log. */
/**
 * DentClinic AI DZ — LAUNCHER (cPanel "Setup Node.js App" startup file, and the VPS service).
 *
 * cPanel: create ONE application with Application root <install>/cpanel/app, Application URL =
 * the domain root, startup file app.cjs. VPS: `node <install>/cpanel/app/app.cjs` with PORT set.
 *
 * It starts the installed version chosen by <install>/current-version (versions/<x.y.z>), or the
 * version unpacked at <install> itself when that file does not exist (first installation).
 * After an in-app update it watches the first start of the new version: if the new version fails
 * to start (error, 3 crashed attempts, or not ready within 5 minutes), it switches back to the
 * previous version and restarts; the previous version then restores the database backup taken
 * just before the update if needed. See documentation/UPDATES.md.
 *
 * This file is not replaced by ordinary updates: keep it small and its state format stable.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DENTCLINIC_LAUNCHER_VERSION = 1;
const DATA = path.resolve(__dirname, '../..');
const STATE_FILE = path.join(DATA, 'storage', 'update', 'state.json');
const POINTER = path.join(DATA, 'current-version');
const READY_TIMEOUT_MS = 5 * 60_000;

function log(message) {
  const line = `${new Date().toISOString()} [launcher ${DENTCLINIC_LAUNCHER_VERSION}] ${message}`;
  console.error(line);
  try {
    fs.mkdirSync(path.join(DATA, 'storage'), { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(DATA, 'storage', 'app.log'), `${line}\n`, { mode: 0o600 });
  } catch {
    /* best effort */
  }
}

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return s && s.v === 1 ? s : null;
  } catch {
    return null;
  }
}

function writeState(s) {
  const tmp = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, STATE_FILE);
}

function readPointer() {
  try {
    const v = fs.readFileSync(POINTER, 'utf8').trim();
    return /^\d+\.\d+\.\d+$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

function writePointer(v) {
  if (!v) return fs.rmSync(POINTER, { force: true });
  fs.writeFileSync(`${POINTER}.tmp`, `${v}\n`);
  fs.renameSync(`${POINTER}.tmp`, POINTER);
}

function rootFor(version) {
  if (version) {
    const dir = path.join(DATA, 'versions', version);
    if (fs.existsSync(path.join(dir, 'cpanel', 'server.cjs'))) return dir;
    log(`versions/${version} is missing or incomplete: starting the version at ${DATA}`);
  }
  return DATA;
}

/** Switches back to the previous version after a failed update. True when it did. */
function rollback(reason) {
  const s = readState();
  if (!s || s.status !== 'restarting') return false;
  writePointer(s.fromPointer || null);
  writeState({
    ...s,
    status: 'rolled_back',
    error: String(reason).slice(0, 1000),
    finishedAt: new Date().toISOString(),
    dbRestore: 'pending',
    audited: false,
  });
  log(`update ${s.from} → ${s.to} rolled back: ${reason}`);
  return true;
}

// First start of a just-installed version: count the attempts (a crash loop rolls back).
let state = readState();
if (state && state.status === 'restarting' && state.to === readPointer()) {
  state.attempts = (state.attempts || 0) + 1;
  writeState(state);
  if (state.attempts > 3) rollback('the new version did not start after 3 attempts');
}

const version = readPointer();
const root = rootFor(version);
state = readState();
const trial = !!state && state.status === 'restarting' && state.to === version && root !== DATA;
let ready = false;

function onApiFailed(err) {
  if (!trial || ready) return false;
  if (!rollback((err && err.message) || err)) return false;
  // Restart on the previous version (Passenger starts a new process at the next request;
  // systemd restarts the service).
  try {
    fs.mkdirSync(path.join(__dirname, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'tmp', 'restart.txt'), new Date().toISOString());
  } catch {
    /* not Passenger */
  }
  setTimeout(() => process.exit(1), 1000);
  return true;
}

process.env.DENTCLINIC_DATA_ROOT = DATA;
if (trial) {
  log(`first start of version ${version} (attempt ${state.attempts || 1})`);
  setTimeout(() => {
    if (!ready) onApiFailed(new Error('the new version was not ready after 5 minutes'));
  }, READY_TIMEOUT_MS).unref();
}

let server;
try {
  server = require(path.join(root, 'cpanel', 'server.cjs'));
} catch (err) {
  log(`cannot load ${path.join(root, 'cpanel', 'server.cjs')}: ${(err && err.stack) || err}`);
  if (!onApiFailed(err)) throw err;
}
if (server) {
  server.start({
    root,
    dataRoot: DATA,
    onApiReady: () => {
      ready = true;
    },
    onApiFailed,
  });
}
