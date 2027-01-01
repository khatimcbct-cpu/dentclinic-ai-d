import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';

export type Db = PrismaClient;

export function createDb(url: string): Db {
  const u = new URL(url);
  if (u.protocol !== 'mysql:' && u.protocol !== 'mariadb:') throw new Error('The database URL must start with mysql://');
  return new PrismaClient({
    adapter: new PrismaMariaDb({
      host: u.hostname,
      port: u.port ? Number(u.port) : 3306,
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: decodeURIComponent(u.pathname.replace(/^\//, '')),
      connectionLimit: 5,
      timezone: 'Z',
      charset: 'utf8mb4',
      allowPublicKeyRetrieval: u.searchParams.get('allowPublicKeyRetrieval') !== 'false',
      ssl: u.searchParams.get('ssl') === 'true' ? { rejectUnauthorized: true } : undefined,
    }),
  });
}
