import path from 'node:path';
import { runMigrations } from '@dentclinic/database/migrate';
import { PACKAGE_ROOT, isReleasePackage, loadConfig } from '../config.js';

const mode = process.argv[2] === 'status' ? 'status' : 'deploy';
const config = loadConfig();
const dir = path.join(PACKAGE_ROOT, isReleasePackage() ? 'migrations' : 'prisma/migrations');
const { applied, plan } = await runMigrations({ url: config.LICENSE_DATABASE_URL, dir, mode, log: console.log });
if (mode === 'status') console.log(plan.pending.length ? `Pending: ${plan.pending.map((m) => m.name).join(', ')}` : 'Database schema is up to date!');
else console.log(`${applied.length} migration(s) applied.`);
