import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from 'dotenv';

/**
 * Root of a release package (the folder holding api/, web/, cpanel/), or undefined when running
 * from the monorepo. A release is recognised by its bundled api/migrations folder.
 */
export function releaseRoot(): string | undefined {
  const root = path.resolve(import.meta.dirname, '../..');
  return existsSync(path.join(root, 'api', 'migrations')) ? root : undefined;
}

/**
 * Folder holding config.env, license.json and storage/ in a release: the release root itself for
 * the first installed version, or the parent of versions/ for versions installed by an update
 * (<data root>/versions/<x.y.z>). The launcher also passes it in DENTCLINIC_DATA_ROOT.
 */
export function dataRoot(root = releaseRoot()): string | undefined {
  if (!root) return undefined;
  const fromEnv = process.env['DENTCLINIC_DATA_ROOT'];
  if (fromEnv && existsSync(fromEnv)) return path.resolve(fromEnv);
  const parent = path.dirname(root);
  return path.basename(parent) === 'versions' ? path.dirname(parent) : root;
}

/**
 * Loads .env files when present. Variables already defined in the process
 * environment (cPanel, systemd, CI) always win. Search order: the current
 * working directory, the repository root (apps/api/dist → ../../../), then the
 * release root of a packaged build (api/dist → ../../). In a release, `config.env` (a visible
 * file edited in cPanel's File Manager, see parseConfigEnv) is read after them.
 * In a release package, production defaults are then applied (see applyReleaseDefaults).
 */
export function loadEnvFiles(): void {
  config({
    path: [
      path.resolve(process.cwd(), '.env'),
      path.resolve(import.meta.dirname, '../../../.env'),
      path.resolve(import.meta.dirname, '../../.env'),
    ],
    quiet: true,
  });
  const root = dataRoot();
  if (root) {
    const file = path.join(root, 'config.env');
    if (existsSync(file)) {
      for (const [k, v] of Object.entries(parseConfigEnv(readFileSync(file, 'utf8')))) process.env[k] ??= v;
    }
    applyLicenseFile(path.join(root, 'license.json'), process.env);
    applyReleaseDefaults(root, process.env);
  }
}

/**
 * license.json, filled by the software provider: {"serverUrl": "https://…", "publicKey": "MCow…"}.
 * Empty values (the template shipped in a package) leave licensing off. Invalid JSON is reported
 * at start-up rather than silently ignored.
 */
export function applyLicenseFile(file: string, env: NodeJS.ProcessEnv): void {
  if (!existsSync(file)) return;
  let data: { serverUrl?: unknown; publicKey?: unknown };
  try {
    data = JSON.parse(readFileSync(file, 'utf8')) as typeof data;
  } catch {
    throw new Error(`license.json is not valid JSON (${file})`);
  }
  if (typeof data.serverUrl === 'string' && data.serverUrl.trim()) env['LICENSE_SERVER_URL'] ??= data.serverUrl.trim();
  if (typeof data.publicKey === 'string' && data.publicKey.trim()) env['LICENSE_PUBLIC_KEY'] ??= data.publicKey.trim();
}

/**
 * Parser for config.env, which people edit by hand in a web file manager: KEY=VALUE per line,
 * lines starting with # are comments, and the value is everything after the first '=' (trimmed,
 * optional surrounding quotes removed). Unlike .env syntax, '#', '$' and spaces inside a value are
 * kept, so a password can be typed as is. Empty values are ignored.
 */
export function parseConfigEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Z_][A-Z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    const q = value[0];
    if (value.length >= 2 && (q === '"' || q === "'") && value.endsWith(q)) value = value.slice(1, -1);
    if (value) out[key] = value;
  }
  return out;
}

/**
 * Makes a release package installable without a terminal (shared hosting):
 * - NODE_ENV=production, COOKIE_SECURE=true and STORAGE_DIR=<root>/storage unless set;
 * - DATABASE_URL built from DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD when not given,
 *   with the credentials URL-encoded (so any character can be used in the password);
 * - APP_ENCRYPTION_KEY, when not given, is read from <storage>/encryption.key, or generated once
 *   (32 random bytes) and written there with mode 600. Nothing is ever logged or sent anywhere.
 * Explicit values always win, so .env-based installs behave exactly as before.
 */
export function applyReleaseDefaults(root: string, env: NodeJS.ProcessEnv): void {
  env['NODE_ENV'] ??= 'production';
  if (!env['COOKIE_SECURE']) env['COOKIE_SECURE'] = 'true';
  if (!env['STORAGE_DIR'] || env['STORAGE_DIR'] === './storage') env['STORAGE_DIR'] = path.join(root, 'storage');

  const configFile = path.join(root, 'config.env');
  if (existsSync(configFile)) {
    try {
      chmodSync(configFile, 0o600); // it holds the database password
    } catch {
      /* not the owner: leave it */
    }
  }

  if (!env['DATABASE_URL'] && env['DB_NAME'] && env['DB_USER']) {
    const enc = encodeURIComponent;
    const host = env['DB_HOST'] || 'localhost';
    const port = env['DB_PORT'] || '3306';
    env['DATABASE_URL'] =
      `mysql://${enc(env['DB_USER'])}:${enc(env['DB_PASSWORD'] ?? '')}@${host}:${port}/${enc(env['DB_NAME'])}`;
  }

  if (!env['APP_ENCRYPTION_KEY']) {
    const storage = env['STORAGE_DIR'];
    const keyFile = path.join(storage, 'encryption.key');
    if (existsSync(keyFile)) {
      env['APP_ENCRYPTION_KEY'] = readFileSync(keyFile, 'utf8').trim();
    } else {
      mkdirSync(storage, { recursive: true, mode: 0o700 });
      const key = randomBytes(32).toString('base64');
      // 'wx' fails if another process created it meanwhile: then use that one.
      try {
        writeFileSync(keyFile, `${key}\n`, { mode: 0o600, flag: 'wx' });
        env['APP_ENCRYPTION_KEY'] = key;
      } catch {
        env['APP_ENCRYPTION_KEY'] = readFileSync(keyFile, 'utf8').trim();
      }
    }
  }
}

/** SQL migrations folder: api/migrations in a release package, packages/database in the monorepo. */
export function migrationsDir(): string {
  const root = releaseRoot();
  return root ? path.join(root, 'api', 'migrations') : path.resolve(import.meta.dirname, '../../../packages/database/prisma/migrations');
}
