import path from 'node:path';
import { APP_VERSION } from '@dentclinic/shared';
import { runMigrations } from '@dentclinic/database/migrate';
import { restoreDatabase } from '../backups/sql-dump.js';
import { RUNNING_STATUSES, type UpdateFiles } from './update-files.js';

/**
 * Update bookkeeping at start-up, before the migrations (release packages only).
 * Returns true when this process is the first start of a freshly installed version.
 */
export async function handleUpdateStateAtBoot(
  files: UpdateFiles,
  opts: { databaseUrl: string; migrationsDir: string; log: (line: string) => void },
): Promise<boolean> {
  const s = files.readState();
  const now = new Date().toISOString();

  // Previous version after a rollback: if the new version changed the database (migrations it
  // applied, or one that failed half-way), put back the backup taken just before the switch.
  // Maintenance mode was on, so no data was entered meanwhile.
  if (s.status === 'rolled_back' && s.dbRestore === 'pending') {
    let dbRestore: 'done' | 'not_needed' | 'failed' = 'not_needed';
    try {
      const { plan } = await runMigrations({ url: opts.databaseUrl, dir: opts.migrationsDir, mode: 'status' }).catch(() => ({
        plan: { unknown: ['?'], failed: ['?'] },
      }));
      if (plan.unknown.length || plan.failed.length) {
        if (!s.backup) throw new Error('no backup recorded');
        opts.log(`Rollback: restoring the database from ${s.backup}`);
        await restoreDatabase(opts.databaseUrl, path.join(files.storageDir, 'backups', s.backup));
        dbRestore = 'done';
      }
    } catch (e) {
      dbRestore = 'failed';
      opts.log(`Rollback: the database could not be restored automatically: ${(e as Error).message}`);
    }
    files.writeState({ ...s, dbRestore, audited: false });
    return false;
  }

  // A job interrupted before the switch (process killed while downloading...): nothing changed.
  if (RUNNING_STATUSES.includes(s.status) && s.status !== 'restarting') {
    files.writeState({ ...s, status: 'failed', error: 'The update was interrupted (the application restarted).', finishedAt: now, progress: null });
    return false;
  }

  if (s.status === 'restarting') {
    if (s.to === APP_VERSION) return true;
    // The old version is starting although the switch was recorded: the pointer was never
    // written (crash in between). Make sure it designates this version.
    files.writePointer(s.fromPointer);
    files.writeState({ ...s, status: 'failed', error: 'The new version was not started.', finishedAt: now });
  }
  return false;
}

/** The new version started (migrations applied, API ready): record success, free disk space. */
export function completeUpdate(files: UpdateFiles): void {
  const s = files.readState();
  if (s.status !== 'restarting' || s.to !== APP_VERSION) return;
  files.writeState({ ...s, status: 'completed', finishedAt: new Date().toISOString(), error: null, audited: false });
  try {
    files.cleanup([s.to, s.fromPointer]);
  } catch {
    /* disk clean-up is best effort */
  }
}
