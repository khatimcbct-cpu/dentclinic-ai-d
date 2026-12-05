/**
 * Seeds reference data (wilayas, permissions, system roles).
 * It never creates user accounts: the first administrator is created through
 * the secure setup wizard or `pnpm setup:admin`.
 */
import { config } from 'dotenv';
import path from 'node:path';
import { createPrismaClient } from './client.js';
import { syncReferenceData } from './sync.js';

config({ path: path.resolve(import.meta.dirname, '../../../../.env'), quiet: true });

const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const prisma = createPrismaClient({ url, poolSize: 2 });
try {
  const result = await syncReferenceData(prisma);
  console.log(
    `Reference data synchronised. New permissions: ${result.permissionsCreated.length}, new system roles: ${result.rolesCreated.length}.`,
  );
} finally {
  await prisma.$disconnect();
}
