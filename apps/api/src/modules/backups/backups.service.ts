import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import {
  APP_VERSION,
  BACKUP_NAME_PATTERN,
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  type BackupDto,
  type BackupKind,
  type BackupOverviewDto,
} from '@dentclinic/shared';
import { readMigrations, runMigrations } from '@dentclinic/database/migrate';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { migrationsDir } from '../../load-env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { LicenseService } from '../license/license.service.js';
import { MaintenanceService } from '../license/maintenance.service.js';
import { dumpDatabase, inspectDump, restoreDatabase } from './sql-dump.js';

const AUTO_KEY = 'backup.autoDaily';
const LAST_AUTO_KEY = 'backup.lastAutoAt';
const LAST_ERROR_KEY = 'backup.lastError';
const KEEP_AUTO = 7;
const KEEP_PRE_UPDATE = 3;
const CHECK_EVERY_MS = 60 * 60_000;

/** YYYYMMDD-HHMMSS in the clinic's time zone. */
function stamp(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts['year']}${parts['month']}${parts['day']}-${parts['hour']}${parts['minute']}${parts['second']}`;
}

/**
 * Database backups stored in <storage>/backups (outside the web root, mode 600).
 *
 * A backup holds every table, patients included: creating and downloading one requires the
 * system.backup permission, downloading and restoring also the user's password, and everything
 * is audited. Files in storage (encryption.key, setup files) are not part of it: encryption.key
 * must be saved separately (see BACKUP_RESTORE.md), otherwise stored integration secrets cannot
 * be decrypted after a reinstall. Patient data itself is not encrypted with it.
 */
@Injectable()
export class BackupsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BackupsService.name);
  private readonly dir: string;
  private running: string | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly license: LicenseService,
    private readonly maintenance: MaintenanceService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.dir = path.resolve(config.STORAGE_DIR, 'backups');
  }

  onApplicationBootstrap(): void {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.autoBackup(), CHECK_EVERY_MS);
    this.timer.unref();
    setTimeout(() => void this.autoBackup(), 5 * 60_000).unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private ensureDir(): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  /** Path of an existing backup; the name must match the strict pattern (no path traversal). */
  filePath(name: string): string {
    if (!BACKUP_NAME_PATTERN.test(name)) throw Errors.notFound('Backup');
    const file = path.join(this.dir, name);
    if (!existsSync(file)) throw new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.backupNotFound, 'Backup not found');
    return file;
  }

  list(): BackupDto[] {
    this.ensureDir();
    return readdirSync(this.dir)
      .filter((n) => BACKUP_NAME_PATTERN.test(n))
      .map((name) => {
        const st = statSync(path.join(this.dir, name));
        return { name, kind: BACKUP_NAME_PATTERN.exec(name)![1] as BackupKind, size: st.size, createdAt: st.mtime.toISOString() };
      })
      .sort((a, b) => b.name.slice(-22).localeCompare(a.name.slice(-22)) || b.createdAt.localeCompare(a.createdAt));
  }

  async overview(): Promise<BackupOverviewDto> {
    const rows = await this.prisma.systemState.findMany({ where: { key: { in: [AUTO_KEY, LAST_AUTO_KEY, LAST_ERROR_KEY] } } });
    const m = new Map(rows.map((r) => [r.key, r.value]));
    return {
      backups: this.list(),
      autoDaily: m.get(AUTO_KEY) !== 'false',
      keepAuto: KEEP_AUTO,
      lastAutoAt: m.get(LAST_AUTO_KEY) ?? null,
      lastError: m.get(LAST_ERROR_KEY) ?? null,
      running: !!this.running,
    };
  }

  async setAutoDaily(auth: AuthContext, autoDaily: boolean, meta: RequestMeta): Promise<BackupOverviewDto> {
    const value = String(autoDaily);
    await this.prisma.systemState.upsert({ where: { key: AUTO_KEY }, create: { key: AUTO_KEY, value }, update: { value } });
    await this.audit.log({ action: AuditAction.backupSettingsUpdated, actorId: auth.user.id, meta, metadata: { autoDaily } });
    return this.overview();
  }

  /** Creates a backup file and returns its name. Used by the UI, the daily job and the updater. */
  async create(kind: BackupKind, opts: { suffix?: string } = {}): Promise<BackupDto> {
    if (this.running) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.backupRunning, `A backup is already running (${this.running})`);
    this.ensureDir();
    const name = `dentclinic-${kind}-${stamp(new Date())}${opts.suffix ? `-${opts.suffix}` : ''}.sql.gz`;
    this.running = name;
    try {
      const file = path.join(this.dir, name);
      await dumpDatabase(this.config.DATABASE_URL, file, { version: APP_VERSION });
      this.prune(kind);
      const st = statSync(file);
      return { name, kind, size: st.size, createdAt: st.mtime.toISOString() };
    } finally {
      this.running = null;
    }
  }

  async createManual(auth: AuthContext, meta: RequestMeta): Promise<BackupDto> {
    if (this.maintenance.active) throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, ERROR_CODES.maintenance, 'Maintenance in progress');
    const b = await this.create('manual');
    await this.audit.log({ action: AuditAction.backupCreated, actorId: auth.user.id, meta, metadata: { name: b.name, size: b.size } });
    return b;
  }

  private prune(kind: BackupKind): void {
    const keep = kind === 'auto' ? KEEP_AUTO : kind === 'pre-update' || kind === 'pre-restore' ? KEEP_PRE_UPDATE : Infinity;
    const old = this.list().filter((b) => b.kind === kind).slice(keep);
    for (const b of old) rmSync(path.join(this.dir, b.name), { force: true });
  }

  /** Daily automatic backup, taken the first time the application runs after 01:00 each day. */
  async autoBackup(now = new Date()): Promise<void> {
    try {
      const rows = await this.prisma.systemState.findMany({ where: { key: { in: [AUTO_KEY, LAST_AUTO_KEY] } } });
      const m = new Map(rows.map((r) => [r.key, r.value]));
      if (m.get(AUTO_KEY) === 'false' || this.running || this.maintenance.active) return;
      const today = stamp(now).slice(0, 8);
      const last = m.get(LAST_AUTO_KEY);
      if ((last && stamp(new Date(last)).slice(0, 8) === today) || Number(stamp(now).slice(9, 11)) < 1) return;
      // Claim today's run atomically so that several processes do not all back up.
      const claimed = await this.prisma.systemState.updateMany({
        where: { key: LAST_AUTO_KEY, value: last ?? '' },
        data: { value: now.toISOString() },
      });
      if (!claimed.count) {
        if (last) return;
        try {
          await this.prisma.systemState.create({ data: { key: LAST_AUTO_KEY, value: now.toISOString() } });
        } catch {
          return;
        }
      }
      const b = await this.create('auto');
      await this.prisma.systemState.deleteMany({ where: { key: LAST_ERROR_KEY } });
      this.logger.log(`Automatic backup ${b.name} (${Math.round(b.size / 1024)} KB)`);
    } catch (e) {
      const message = (e as Error).message.slice(0, 500);
      this.logger.error(`Automatic backup failed: ${message}`);
      await this.prisma.systemState
        .upsert({ where: { key: LAST_ERROR_KEY }, create: { key: LAST_ERROR_KEY, value: message }, update: { value: message } })
        .catch(() => undefined);
    }
  }

  async confirmPassword(auth: AuthContext, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.user.id }, select: { passwordHash: true } });
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.currentPasswordWrong, 'Password is incorrect', [
        { path: 'password', message: ERROR_CODES.currentPasswordWrong },
      ]);
    }
  }

  async download(auth: AuthContext, name: string, password: string, meta: RequestMeta): Promise<string> {
    const file = this.filePath(name);
    await this.confirmPassword(auth, password);
    await this.audit.log({ action: AuditAction.backupDownloaded, actorId: auth.user.id, meta, metadata: { name } });
    return file;
  }

  async remove(auth: AuthContext, name: string, meta: RequestMeta): Promise<void> {
    const file = this.filePath(name);
    rmSync(file, { force: true });
    await this.audit.log({ action: AuditAction.backupDeleted, actorId: auth.user.id, meta, metadata: { name } });
  }

  /**
   * Replaces the database with a backup. A safety backup of the current data is taken first; if
   * the restore fails half-way, that safety backup is restored. Backups from a newer version than
   * this one are refused; older ones are restored, then brought up to date by the migrations.
   */
  async restore(auth: AuthContext, name: string, password: string, meta: RequestMeta): Promise<{ safetyBackup: string }> {
    const file = this.filePath(name);
    await this.confirmPassword(auth, password);
    if (this.maintenance.active) throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, ERROR_CODES.maintenance, 'Maintenance in progress');
    const info = await inspectDump(file);
    if (!info.complete) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.backupNotFound, 'The backup file is incomplete or damaged');
    const known = new Set(readMigrations(migrationsDir()).map((m) => m.name));
    if (info.lastMigration && !known.has(info.lastMigration)) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.updateMigrationConflict, `This backup comes from a newer version (${info.version})`);
    }
    this.maintenance.begin('restore');
    try {
      const safety = await this.create('pre-restore');
      try {
        await restoreDatabase(this.config.DATABASE_URL, file);
        await runMigrations({ url: this.config.DATABASE_URL, dir: migrationsDir(), mode: 'deploy', lockTimeout: 60 });
      } catch (e) {
        this.logger.error(`Restore of ${name} failed (${(e as Error).message}); putting back ${safety.name}`);
        await restoreDatabase(this.config.DATABASE_URL, path.join(this.dir, safety.name));
        throw new AppError(HttpStatus.INTERNAL_SERVER_ERROR, ERROR_CODES.internal, `Restore failed, the previous data was put back: ${(e as Error).message}`);
      }
      await this.license.reload();
      // The restored audit log does not contain this restore: record it now, with who did it.
      await this.audit.log({
        action: AuditAction.backupRestored,
        actorId: (await this.prisma.user.findUnique({ where: { id: auth.user.id }, select: { id: true } }))?.id ?? null,
        meta,
        metadata: { name, version: info.version, safetyBackup: safety.name, by: auth.user.email },
      });
      return { safetyBackup: safety.name };
    } finally {
      this.maintenance.end('restore');
    }
  }
}
