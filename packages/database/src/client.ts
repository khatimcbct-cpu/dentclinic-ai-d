import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';

export interface DatabaseOptions {
  url: string;
  poolSize?: number;
}

/**
 * Builds the MariaDB/MySQL driver adapter from a mysql:// URL.
 * The adapter is pure JavaScript: no native query-engine binary is needed,
 * which keeps the application compatible with shared (cPanel) hosting.
 *
 * Supported URL query parameters: ssl=true, allowPublicKeyRetrieval=false.
 */
export function createMariaDbAdapter(options: DatabaseOptions): PrismaMariaDb {
  const url = new URL(options.url);
  if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') {
    throw new Error('DATABASE_URL must be a mysql:// connection string');
  }
  return new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
    connectionLimit: options.poolSize ?? 10,
    timezone: 'Z',
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: url.searchParams.get('allowPublicKeyRetrieval') !== 'false',
    ssl: url.searchParams.get('ssl') === 'true' ? { rejectUnauthorized: true } : undefined,
  });
}

export function createPrismaClient(options: DatabaseOptions): PrismaClient {
  return new PrismaClient({ adapter: createMariaDbAdapter(options) });
}
