import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { config as dotenv } from 'dotenv';
import { z } from 'zod';

/**
 * Configuration of the licence server.
 *
 * Development: LICENSE_* variables from the repository .env.
 * Release package (folder with dist/, migrations/, public/): config.env in the package root,
 * edited in cPanel's File Manager (DB_NAME, DB_USER, DB_PASSWORD, PUBLIC_URL), like the clinic
 * package. Variables already set in the environment always win.
 */
export const PACKAGE_ROOT = findRoot(import.meta.dirname);

/** Folder holding package.json: src/ in development, dist/src/ in a build or release. */
function findRoot(from: string): string {
  let dir = from;
  while (!existsSync(path.join(dir, 'package.json')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return dir;
}

export function isReleasePackage(root = PACKAGE_ROOT): boolean {
  return existsSync(path.join(root, 'migrations')) && !existsSync(path.join(root, 'prisma'));
}

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LICENSE_DATABASE_URL: z.string().min(1, 'LICENSE_DATABASE_URL (or DB_NAME, DB_USER, DB_PASSWORD) is required'),
  LICENSE_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  LICENSE_HOST: z.string().default('127.0.0.1'),
  /** Public address of this server, e.g. https://licences.example.dz (cookies, origin checks). */
  LICENSE_PUBLIC_URL: z.url().default('http://localhost:4100'),
  LICENSE_STORAGE_DIR: z.string().default(path.join(PACKAGE_ROOT, 'storage')),
  /** How long an installation keeps working without reaching this server (token validity). */
  LICENSE_GRACE_DAYS: z.coerce.number().int().min(3).max(90).default(30),
  LICENSE_COOKIE_SECURE: bool,
  LICENSE_SESSION_HOURS: z.coerce.number().int().min(1).max(72).default(8),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
});

export type LicenseServerConfig = z.infer<typeof schema>;

/** KEY=VALUE lines, # comments, value kept verbatim (same rules as the clinic's config.env). */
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

export function loadConfig(env: NodeJS.ProcessEnv = process.env, root = PACKAGE_ROOT): LicenseServerConfig {
  if (isReleasePackage(root)) {
    const file = path.join(root, 'config.env');
    if (existsSync(file)) {
      for (const [k, v] of Object.entries(parseConfigEnv(readFileSync(file, 'utf8')))) env[k] ??= v;
      try {
        chmodSync(file, 0o600);
      } catch {
        /* not the owner */
      }
    }
    env['NODE_ENV'] ??= 'production';
    env['LICENSE_COOKIE_SECURE'] ??= 'true';
    if (env['PUBLIC_URL']) env['LICENSE_PUBLIC_URL'] ??= env['PUBLIC_URL'];
    if (!env['LICENSE_DATABASE_URL'] && env['DB_NAME'] && env['DB_USER']) {
      const enc = encodeURIComponent;
      env['LICENSE_DATABASE_URL'] =
        `mysql://${enc(env['DB_USER'])}:${enc(env['DB_PASSWORD'] ?? '')}@${env['DB_HOST'] || 'localhost'}:${env['DB_PORT'] || '3306'}/${enc(env['DB_NAME'])}`;
    }
    const missing = [];
    if (!env['LICENSE_PUBLIC_URL'] || /votre-domaine|example\./.test(env['LICENSE_PUBLIC_URL'])) missing.push('PUBLIC_URL');
    if (!env['LICENSE_DATABASE_URL']) missing.push('DB_NAME, DB_USER, DB_PASSWORD');
    if (missing.length) throw new Error(`Configuration incomplete: fill ${missing.join(' and ')} in ${file}`);
  } else {
    dotenv({ path: path.resolve(root, '../../.env'), quiet: true });
  }
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid licence server configuration:\n${details}`);
  }
  if (parsed.data.NODE_ENV === 'production' && !parsed.data.LICENSE_COOKIE_SECURE) {
    throw new Error('LICENSE_COOKIE_SECURE must be true in production (HTTPS is required)');
  }
  return parsed.data;
}

export function randomKey(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
