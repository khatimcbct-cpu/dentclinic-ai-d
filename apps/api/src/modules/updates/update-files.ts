import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { UpdateStatus } from '@dentclinic/shared';

/**
 * On-disk layout of an installed release (see documentation/UPDATES.md):
 *
 *   <data root>/config.env, license.json, storage/        kept across versions
 *   <data root>/cpanel/app/app.cjs                          launcher (cPanel startup file / VPS service)
 *   <data root>/current-version                             "1.0.1" → runs versions/1.0.1
 *   <data root>/versions/<x.y.z>/api, web, cpanel/server.cjs
 *   <data root>/api, web, cpanel/server.cjs                 first installed version ("legacy" layout)
 *
 * The update state file (<storage>/update/state.json) is shared with the launcher, which is plain
 * CommonJS: keep its format stable (v: 1).
 */

export const POINTER_FILE = 'current-version';
export const VERSIONS_DIR = 'versions';

export interface UpdateStateFile {
  v: 1;
  status: UpdateStatus;
  from: string | null;
  to: string | null;
  /** Content of current-version before the switch, or null for the legacy layout. */
  fromPointer: string | null;
  backup: string | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  /** Start attempts of the new version (counted by the launcher). */
  attempts?: number;
  /** After a rollback: whether the database had to be restored from the backup. */
  dbRestore?: 'pending' | 'done' | 'not_needed' | 'failed';
  /** Whether the outcome has been written to the audit log. */
  audited?: boolean;
  progress?: { done: number; total: number } | null;
}

export interface UpdateHistoryEntry {
  from: string;
  to: string;
  status: 'completed' | 'rolled_back' | 'failed';
  at: string;
  error: string | null;
}

export const IDLE_STATE: UpdateStateFile = {
  v: 1,
  status: 'idle',
  from: null,
  to: null,
  fromPointer: null,
  backup: null,
  error: null,
  startedAt: null,
  finishedAt: null,
};

/** Statuses during which data must not change (the backup has been or is being taken). */
export const MAINTENANCE_STATUSES: readonly UpdateStatus[] = ['backing_up', 'installing', 'restarting'];
/** Statuses of a job that is still running. */
export const RUNNING_STATUSES: readonly UpdateStatus[] = ['downloading', 'verifying', 'backing_up', 'installing', 'restarting'];

export class UpdateFiles {
  constructor(
    /** Folder holding config.env and storage/. */
    readonly dataRoot: string,
    readonly storageDir: string,
  ) {}

  get dir(): string {
    return path.join(this.storageDir, 'update');
  }

  private get stateFile(): string {
    return path.join(this.dir, 'state.json');
  }

  private get historyFile(): string {
    return path.join(this.dir, 'history.json');
  }

  ensureDir(): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  readState(): UpdateStateFile {
    try {
      const s = JSON.parse(readFileSync(this.stateFile, 'utf8')) as UpdateStateFile;
      return s.v === 1 ? s : { ...IDLE_STATE };
    } catch {
      return { ...IDLE_STATE };
    }
  }

  /** Atomic write (temporary file + rename): the launcher may read it at any time. */
  writeState(state: UpdateStateFile): void {
    this.ensureDir();
    const tmp = `${this.stateFile}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
    renameSync(tmp, this.stateFile);
  }

  readHistory(): UpdateHistoryEntry[] {
    try {
      const h = JSON.parse(readFileSync(this.historyFile, 'utf8')) as unknown;
      return Array.isArray(h) ? (h as UpdateHistoryEntry[]) : [];
    } catch {
      return [];
    }
  }

  addHistory(entry: UpdateHistoryEntry): void {
    this.ensureDir();
    const history = [entry, ...this.readHistory()].slice(0, 30);
    const tmp = `${this.historyFile}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(history, null, 2), { mode: 0o600 });
    renameSync(tmp, this.historyFile);
  }

  readPointer(): string | null {
    try {
      const v = readFileSync(path.join(this.dataRoot, POINTER_FILE), 'utf8').trim();
      return /^\d+\.\d+\.\d+$/.test(v) ? v : null;
    } catch {
      return null;
    }
  }

  /** Switches the version the launcher starts (null: the legacy layout at the data root). */
  writePointer(version: string | null): void {
    const file = path.join(this.dataRoot, POINTER_FILE);
    if (version === null) {
      rmSync(file, { force: true });
      return;
    }
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, `${version}\n`, { mode: 0o644 });
    renameSync(tmp, file);
  }

  versionDir(version: string): string {
    return path.join(this.dataRoot, VERSIONS_DIR, version);
  }

  /** Asks Passenger to restart the application at the next request. */
  touchRestart(): void {
    // Single application (cpanel/app) or the two-application layout (cpanel/api + cpanel/web).
    for (const app of ['app', 'api', 'web']) {
      const base = path.join(this.dataRoot, 'cpanel', app);
      if (!existsSync(base)) continue;
      try {
        mkdirSync(path.join(base, 'tmp'), { recursive: true });
        writeFileSync(path.join(base, 'tmp', 'restart.txt'), new Date().toISOString());
      } catch {
        /* not a Passenger install */
      }
    }
  }

  /** Removes installed versions other than `keep`, and the legacy folders when no longer needed. */
  cleanup(keep: (string | null)[]): void {
    const versions = path.join(this.dataRoot, VERSIONS_DIR);
    if (existsSync(versions)) {
      for (const name of readdirSafe(versions)) {
        if (!keep.includes(name.replace(/\.tmp-.*$/, '')) || name.includes('.tmp-')) {
          rmSync(path.join(versions, name), { recursive: true, force: true });
        }
      }
    }
    // The first installed version lives at the data root; once neither the current nor the
    // previous version is it, its application folders can go (config.env and storage stay).
    if (!keep.includes(null) && this.readPointer()) {
      for (const d of ['api', 'web', 'infrastructure']) rmSync(path.join(this.dataRoot, d), { recursive: true, force: true });
      rmSync(path.join(this.dataRoot, 'cpanel', 'server.cjs'), { force: true });
    }
    for (const f of readdirSafe(this.dir)) {
      if (f.endsWith('.tar.gz') || f.endsWith('.part')) rmSync(path.join(this.dir, f), { force: true });
    }
  }
}

function readdirSafe(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
