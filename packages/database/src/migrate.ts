/**
 * Lightweight migration runner for production installs.
 *
 * It applies the SQL files in prisma/migrations/<name>/migration.sql exactly like
 * `prisma migrate deploy`, and records them in the same `_prisma_migrations` table with the same
 * checksum (SHA-256 of the file). A database migrated with this runner is therefore seen as up to
 * date by the Prisma CLI, and the other way round. It exists so that release packages do not have
 * to ship the Prisma CLI and its engines (about 370 MB), which matters on shared cPanel hosting.
 *
 * Development keeps using `prisma migrate dev` to create migrations.
 */
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import mariadb, { type ConnectionConfig } from 'mariadb';

export interface LocalMigration {
  name: string;
  sql: string;
  checksum: string;
}

export interface AppliedMigration {
  migration_name: string;
  checksum: string;
  finished_at: Date | null;
  rolled_back_at: Date | null;
}

export interface MigrationPlan {
  pending: LocalMigration[];
  /** Started but never finished (and not rolled back): must be resolved by hand. */
  failed: string[];
  /** Applied, but the local file has changed since. */
  modified: string[];
  /** Applied in the database but absent from the package (e.g. an older package). */
  unknown: string[];
}

export function checksum(sql: string): string {
  return createHash('sha256').update(sql, 'utf8').digest('hex');
}

export function readMigrations(dir: string): LocalMigration[] {
  return readdirSync(dir)
    .filter((n) => statSync(path.join(dir, n)).isDirectory())
    .sort()
    .map((name) => {
      const sql = readFileSync(path.join(dir, name, 'migration.sql'), 'utf8');
      return { name, sql, checksum: checksum(sql) };
    });
}

/** Pure decision logic, shared by `status` and `deploy`. */
export function planMigrations(local: LocalMigration[], applied: AppliedMigration[]): MigrationPlan {
  const active = applied.filter((a) => a.rolled_back_at === null);
  const done = new Map(active.filter((a) => a.finished_at !== null).map((a) => [a.migration_name, a]));
  const failed = [...new Set(active.filter((a) => a.finished_at === null).map((a) => a.migration_name))];
  const localNames = new Set(local.map((m) => m.name));
  return {
    pending: local.filter((m) => !done.has(m.name) && !failed.includes(m.name)),
    failed,
    modified: local.filter((m) => done.has(m.name) && done.get(m.name)!.checksum !== m.checksum).map((m) => m.name),
    unknown: [...done.keys()].filter((n) => !localNames.has(n)),
  };
}

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS \`_prisma_migrations\` (
  \`id\` VARCHAR(36) NOT NULL,
  \`checksum\` VARCHAR(64) NOT NULL,
  \`finished_at\` DATETIME(3) NULL,
  \`migration_name\` VARCHAR(255) NOT NULL,
  \`logs\` TEXT NULL,
  \`rolled_back_at\` DATETIME(3) NULL,
  \`started_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  \`applied_steps_count\` INTEGER UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;

export function connectionOptions(url: string): ConnectionConfig {
  const u = new URL(url);
  if (u.protocol !== 'mysql:' && u.protocol !== 'mariadb:') {
    throw new Error('DATABASE_URL must be a mysql:// connection string');
  }
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, '')),
    charset: 'utf8mb4',
    timezone: 'Z',
    multipleStatements: true,
    allowPublicKeyRetrieval: u.searchParams.get('allowPublicKeyRetrieval') !== 'false',
    ssl: u.searchParams.get('ssl') === 'true' ? { rejectUnauthorized: true } : undefined,
  };
}

export interface MigrateResult {
  applied: string[];
  plan: MigrationPlan;
}

/**
 * `deploy` applies pending migrations in order; `status` only reports. Throws (and applies
 * nothing more) on a failed migration, so the error can be fixed before retrying.
 */
export async function runMigrations(opts: {
  url: string;
  dir: string;
  mode: 'deploy' | 'status';
  log?: (line: string) => void;
  /** How long to wait for another runner to finish, in seconds (default 10). */
  lockTimeout?: number;
}): Promise<MigrateResult> {
  const log = opts.log ?? (() => undefined);
  const local = readMigrations(opts.dir);
  const conn = await mariadb.createConnection(connectionOptions(opts.url));
  try {
    // Same advisory lock name as Prisma, so two runners (or Prisma and this) never overlap.
    const [lock] = await conn.query<{ l: number | bigint | null }[]>("SELECT GET_LOCK('prisma_migrate', ?) AS l", [
      opts.lockTimeout ?? 10,
    ]);
    if (Number(lock?.l) !== 1) throw new Error('Another migration is running (lock prisma_migrate is held).');
    try {
      await conn.query(CREATE_TABLE);
      const applied = await conn.query<AppliedMigration[]>(
        'SELECT migration_name, checksum, finished_at, rolled_back_at FROM `_prisma_migrations` ORDER BY started_at',
      );
      const plan = planMigrations(local, applied);
      for (const n of plan.modified) log(`warning: migration ${n} was modified after it was applied`);
      if (plan.failed.length) {
        throw new Error(
          `Migration ${plan.failed.join(', ')} failed earlier and must be resolved by hand ` +
            `(see the logs column of _prisma_migrations) before applying new migrations.`,
        );
      }
      if (opts.mode === 'status') return { applied: [], plan };

      const done: string[] = [];
      for (const m of plan.pending) {
        const id = randomUUID();
        await conn.query(
          'INSERT INTO `_prisma_migrations` (id, checksum, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, NOW(3), 0)',
          [id, m.checksum, m.name],
        );
        log(`Applying migration ${m.name}`);
        try {
          await conn.query(m.sql);
        } catch (e) {
          await conn.query('UPDATE `_prisma_migrations` SET logs = ? WHERE id = ?', [String((e as Error).message), id]);
          throw new Error(`Migration ${m.name} failed: ${(e as Error).message}`);
        }
        await conn.query('UPDATE `_prisma_migrations` SET finished_at = NOW(3), applied_steps_count = 1 WHERE id = ?', [id]);
        done.push(m.name);
      }
      return { applied: done, plan };
    } finally {
      await conn.query("SELECT RELEASE_LOCK('prisma_migrate')");
    }
  } finally {
    await conn.end();
  }
}
