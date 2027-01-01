import { createReadStream, createWriteStream, renameSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createGunzip, createGzip } from 'node:zlib';
import { connectionOptions } from '@dentclinic/database/migrate';
import mariadb from 'mariadb';

/**
 * Logical MySQL dump and restore in Node.js, for hosts without mysqldump or a terminal.
 *
 * Format: gzip-compressed SQL, one complete statement per line (CREATE TABLE statements are put
 * on one line; string values escape line breaks), so the same file can also be imported with
 * phpMyAdmin or `mysql`. The dump runs in a consistent-snapshot transaction (InnoDB): it does not
 * lock the clinic's tables. The last line is a completeness marker checked before a restore.
 */

export const DUMP_END = '-- DentClinic dump complete';
const MAX_STATEMENT_BYTES = 512 * 1024;

export interface DumpInfo {
  version: string | null;
  lastMigration: string | null;
  createdAt: string | null;
}

export function sqlValue(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (Buffer.isBuffer(v)) return v.length ? `X'${v.toString('hex')}'` : "''";
  if (v instanceof Date) return `'${v.toISOString().slice(0, 23).replace('T', ' ')}'`;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  // eslint-disable-next-line no-control-regex -- MySQL string escaping covers \\0 and Ctrl-Z
  return `'${s.replace(/[\\'\n\r\0\x1a"]/g, (c) => ESCAPES[c]!)}'`;
}

const ESCAPES: Record<string, string> = { '\\': '\\\\', "'": "\\'", '"': '\\"', '\n': '\\n', '\r': '\\r', '\0': '\\0', '\x1a': '\\Z' };

const ident = (name: string) => `\`${name.replace(/`/g, '``')}\``;

async function* dumpLines(url: string, header: { version: string }): AsyncGenerator<string> {
  const conn = await mariadb.createConnection({
    ...connectionOptions(url),
    multipleStatements: false,
    dateStrings: true,
    autoJsonMap: false,
    decimalAsNumber: false,
    bigIntAsNumber: false,
    rowsAsArray: true,
  });
  try {
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const tables = ((await conn.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")) as string[][]).map((r) => r[0]!);
    let lastMigration: string | null = null;
    if (tables.includes('_prisma_migrations')) {
      const rows = (await conn.query(
        'SELECT migration_name FROM `_prisma_migrations` WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1',
      )) as string[][];
      lastMigration = rows[0]?.[0] ?? null;
    }
    yield '-- DentClinic AI DZ database backup';
    yield `-- version: ${header.version}`;
    yield `-- last-migration: ${lastMigration ?? ''}`;
    yield `-- created: ${new Date().toISOString()}`;
    yield 'SET NAMES utf8mb4;';
    yield "SET time_zone = '+00:00';";
    yield "SET SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO';";
    yield 'SET FOREIGN_KEY_CHECKS = 0;';
    yield 'SET UNIQUE_CHECKS = 0;';
    for (const table of tables) {
      const [create] = (await conn.query(`SHOW CREATE TABLE ${ident(table)}`)) as string[][];
      yield `DROP TABLE IF EXISTS ${ident(table)};`;
      yield `${create![1]!.replace(/\r?\n\s*/g, ' ')};`;
      const stream = conn.queryStream(`SELECT * FROM ${ident(table)}`);
      let batch: string[] = [];
      let size = 0;
      const prefix = `INSERT INTO ${ident(table)} VALUES `;
      for await (const row of stream as AsyncIterable<unknown[]>) {
        const values = `(${row.map(sqlValue).join(',')})`;
        if (batch.length && size + values.length > MAX_STATEMENT_BYTES) {
          yield `${prefix}${batch.join(',')};`;
          batch = [];
          size = 0;
        }
        batch.push(values);
        size += values.length + 1;
      }
      if (batch.length) yield `${prefix}${batch.join(',')};`;
    }
    yield 'SET FOREIGN_KEY_CHECKS = 1;';
    yield 'SET UNIQUE_CHECKS = 1;';
    await conn.query('COMMIT');
    yield DUMP_END;
  } finally {
    await conn.end();
  }
}

/** Writes a complete dump to `file` (via a temporary file, mode 600). */
export async function dumpDatabase(url: string, file: string, header: { version: string }): Promise<void> {
  const tmp = `${file}.part`;
  try {
    const lines = Readable.from(
      (async function* () {
        for await (const line of dumpLines(url, header)) yield `${line}\n`;
      })(),
    );
    await pipeline(lines, createGzip({ level: 6 }), createWriteStream(tmp, { mode: 0o600 }));
    renameSync(tmp, file);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

async function* readLines(file: string): AsyncGenerator<string> {
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

/** Reads the header and checks the completeness marker, without loading the file in memory. */
export async function inspectDump(file: string): Promise<DumpInfo & { complete: boolean }> {
  const info: DumpInfo = { version: null, lastMigration: null, createdAt: null };
  let last = '';
  for await (const line of readLines(file)) {
    if (line.startsWith('-- version: ')) info.version = line.slice(12).trim() || null;
    else if (line.startsWith('-- last-migration: ')) info.lastMigration = line.slice(19).trim() || null;
    else if (line.startsWith('-- created: ')) info.createdAt = line.slice(12).trim() || null;
    if (line.trim()) last = line;
  }
  return { ...info, complete: last === DUMP_END };
}

/**
 * Replaces the whole database with the dump: every existing base table is dropped first, so
 * tables that did not exist at backup time do not survive. Statements run one by one.
 */
export async function restoreDatabase(url: string, file: string): Promise<void> {
  const conn = await mariadb.createConnection({ ...connectionOptions(url), multipleStatements: false });
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    const tables = ((await conn.query({ sql: "SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'", rowsAsArray: true })) as string[][]).map(
      (r) => r[0]!,
    );
    for (const t of tables) await conn.query(`DROP TABLE IF EXISTS ${ident(t)}`);
    for await (const line of readLines(file)) {
      if (!line.trim() || line.startsWith('--')) continue;
      await conn.query(line.replace(/;\s*$/, ''));
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await conn.end();
  }
}
