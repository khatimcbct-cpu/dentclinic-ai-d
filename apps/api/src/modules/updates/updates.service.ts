import { createHash } from 'node:crypto';
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { APP_VERSION, ERROR_CODES, compareVersions, type UpdateOverviewDto, type UpdateStateDto } from '@dentclinic/shared';
import { runMigrations } from '@dentclinic/database/migrate';
import { x as extractTar } from 'tar';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { dataRoot, releaseRoot } from '../../load-env.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { BackupsService } from '../backups/backups.service.js';
import { LicenseService, type UpdateOffer } from '../license/license.service.js';
import { MaintenanceService } from '../license/maintenance.service.js';
import { MAINTENANCE_STATUSES, RUNNING_STATUSES, UpdateFiles, type UpdateStateFile } from './update-files.js';

export const RESTART = Symbol('RESTART');
export type RestartFn = (files: UpdateFiles) => void;

/** Default restart: Passenger restarts on restart.txt / process exit; systemd restarts the service. */
export const defaultRestart: RestartFn = (files) => {
  files.touchRestart();
  setTimeout(() => process.exit(0), 1500).unref();
};

const DOWNLOAD_TIMEOUT_MS = 20 * 60_000;
const LAUNCHER_VERSION = /DENTCLINIC_LAUNCHER_VERSION = (\d+)/;

/**
 * In-app updates (release packages only).
 *
 * 1. The licence server offers a release whose manifest (version, SHA-256, size) it signed; the
 *    signature is checked with the public key of license.json.
 * 2. The package is downloaded with the licence key, its size and SHA-256 checked, then extracted
 *    next to the running version (versions/<x.y.z>) and inspected: expected files, version, and
 *    the database migrations (no downgrade, no modified migration).
 * 3. Maintenance mode (no changes), database backup, then the current-version pointer is switched
 *    and the application restarts on the new version, which applies its migrations.
 * 4. If the new version cannot start, the launcher switches back and the previous version restores
 *    the database from the backup when migrations had changed it.
 */
@Injectable()
export class UpdatesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UpdatesService.name);
  readonly files: UpdateFiles | null;
  private job: Promise<void> | null = null;

  constructor(
    private readonly license: LicenseService,
    private readonly backups: BackupsService,
    private readonly maintenance: MaintenanceService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(RESTART) private readonly restart: RestartFn,
  ) {
    const root = dataRoot();
    this.files = releaseRoot() && root ? new UpdateFiles(root, path.resolve(config.STORAGE_DIR)) : null;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.files) return;
    const s = this.files.readState();
    if (MAINTENANCE_STATUSES.includes(s.status)) this.maintenance.begin('update');
    if (['completed', 'rolled_back', 'failed'].includes(s.status) && !s.audited && s.from && s.to) {
      const action =
        s.status === 'completed' ? AuditAction.updateCompleted : s.status === 'rolled_back' ? AuditAction.updateRolledBack : AuditAction.updateFailed;
      await this.audit.log({ action, metadata: { from: s.from, to: s.to, error: s.error, backup: s.backup, dbRestore: s.dbRestore ?? null } });
      this.files.addHistory({ from: s.from, to: s.to, status: s.status as 'completed', at: s.finishedAt ?? new Date().toISOString(), error: s.error });
      this.files.writeState({ ...s, audited: true });
    }
  }

  /** Why in-app updates are unavailable, or null. */
  private unsupportedReason(): string | null {
    if (!this.files) return 'development';
    if (!this.license.configured) return 'not_configured';
    const launcher = path.join(this.files.dataRoot, 'cpanel', 'app', 'app.cjs');
    if (!existsSync(launcher) || !LAUNCHER_VERSION.test(readFileSync(launcher, 'utf8'))) return 'launcher';
    return null;
  }

  private offer(): UpdateOffer | null {
    const o = this.license.updateOffer;
    return o && compareVersions(o.manifest.version, APP_VERSION) > 0 ? o : null;
  }

  private stateDto(s: UpdateStateFile): UpdateStateDto {
    return {
      status: s.status,
      from: s.from,
      to: s.to,
      progress: s.progress ?? null,
      error: s.error,
      backup: s.backup,
      startedAt: s.startedAt,
      finishedAt: s.finishedAt,
    };
  }

  async overview(): Promise<UpdateOverviewDto> {
    await this.license.reload();
    const reason = this.unsupportedReason();
    const o = this.offer();
    const state = this.files?.readState();
    const history = this.files?.readHistory() ?? [];
    // A version that already failed here is not offered again until the provider publishes a fix.
    const failedBefore = !!o && history.some((h) => h.to === o.manifest.version && h.status !== 'completed');
    const readOnly = this.license.evaluation().mode === 'READ_ONLY';
    return {
      supported: !reason,
      unsupportedReason: reason,
      current: APP_VERSION,
      available: o
        ? {
            version: o.manifest.version,
            publishedAt: o.manifest.publishedAt,
            notes: o.manifest.notes,
            size: o.manifest.size,
            eligible: o.eligible && !readOnly && !failedBefore,
            reason: o.reason ?? (readOnly ? 'license_inactive' : failedBefore ? 'previously_failed' : null),
          }
        : null,
      state: this.stateDto(state ?? { v: 1, status: 'idle', from: null, to: null, fromPointer: null, backup: null, error: null, startedAt: null, finishedAt: null }),
      history,
      pendingMigrations: null,
    };
  }

  async install(auth: AuthContext, version: string, password: string, meta: RequestMeta): Promise<UpdateOverviewDto> {
    const reason = this.unsupportedReason();
    if (reason || !this.files) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.updateNotSupported, `In-app updates are not available (${reason})`);
    await this.backups.confirmPassword(auth, password);
    await this.license.reload();
    const offer = this.offer();
    if (!offer || offer.manifest.version !== version) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.updateUnavailable, 'This version is not offered by the licence server');
    }
    const failedBefore = this.files.readHistory().some((h) => h.to === version && h.status !== 'completed');
    if (!offer.eligible || this.license.evaluation().mode === 'READ_ONLY' || failedBefore) {
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.updateNotEligible, `Update not installable (${offer.reason ?? (failedBefore ? 'previously_failed' : 'license_inactive')})`);
    }
    const current = this.files.readState();
    if (this.job || RUNNING_STATUSES.includes(current.status)) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.updateInProgress, 'An update is already running');
    }
    const state: UpdateStateFile = {
      v: 1,
      status: 'downloading',
      from: APP_VERSION,
      to: version,
      fromPointer: this.files.readPointer(),
      backup: null,
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      progress: { done: 0, total: offer.manifest.size },
    };
    this.files.writeState(state);
    await this.audit.log({ action: AuditAction.updateStarted, actorId: auth.user.id, meta, metadata: { from: APP_VERSION, to: version } });
    this.job = this.run(state, offer).finally(() => (this.job = null));
    return this.overview();
  }

  /** The background job; every failure before the switch leaves the running version untouched. */
  private async run(state: UpdateStateFile, offer: UpdateOffer): Promise<void> {
    const files = this.files!;
    const v = offer.manifest.version;
    const set = (patch: Partial<UpdateStateFile>) => {
      Object.assign(state, patch);
      files.writeState(state);
    };
    const archive = path.join(files.dir, `dentclinic-${v}.tar.gz`);
    const staging = `${files.versionDir(v)}.tmp-${Date.now()}`;
    try {
      // 1. Download and check size and SHA-256 against the signed manifest.
      await this.download(v, archive, offer.manifest.size, offer.manifest.sha256, (done) => {
        state.progress = { done, total: offer.manifest.size };
      }, () => files.writeState(state));

      // 2. Extract and inspect.
      set({ status: 'verifying', progress: null });
      await this.extract(archive, staging, v);
      const plan = await runMigrations({ url: this.config.DATABASE_URL, dir: path.join(staging, 'api', 'migrations'), mode: 'status' });
      if (plan.plan.unknown.length || plan.plan.modified.length || plan.plan.failed.length) {
        throw new AppError(
          HttpStatus.CONFLICT,
          ERROR_CODES.updateMigrationConflict,
          `The database does not match this package (unknown: ${plan.plan.unknown.join(', ') || '-'}, modified: ${plan.plan.modified.join(', ') || '-'}, failed: ${plan.plan.failed.join(', ') || '-'})`,
        );
      }
      rmSync(files.versionDir(v), { recursive: true, force: true });
      renameSync(staging, files.versionDir(v));

      // 3. Maintenance and backup: nothing changes between the backup and the switch.
      this.maintenance.begin('update');
      set({ status: 'backing_up' });
      const backup = await this.backups.create('pre-update', { suffix: APP_VERSION });

      // 4. Switch and restart. The launcher counts the start attempts of the new version.
      set({ status: 'installing', backup: backup.name });
      this.upgradeLauncher(files.versionDir(v));
      set({ status: 'restarting', attempts: 0 });
      files.writePointer(v);
      this.logger.log(`Update ${APP_VERSION} → ${v} installed, restarting (pending migrations: ${plan.plan.pending.map((m) => m.name).join(', ') || 'none'})`);
      this.restart(files);
    } catch (e) {
      const message = (e as Error).message.slice(0, 1000);
      this.logger.error(`Update to ${v} failed: ${message}`);
      rmSync(staging, { recursive: true, force: true });
      rmSync(archive, { force: true });
      if (state.status !== 'restarting') {
        set({ status: 'failed', error: message, finishedAt: new Date().toISOString(), progress: null });
        this.maintenance.end('update');
        await this.onApplicationBootstrap().catch(() => undefined);
      }
    }
  }

  private async download(
    version: string,
    file: string,
    size: number,
    sha256: string,
    onProgress: (done: number) => void,
    flush: () => void,
  ): Promise<void> {
    const key = this.license.licenseKey;
    const inst = this.license.installation;
    if (!key || !inst || !this.license.server) throw new Error('No licence key is stored');
    const res = await fetch(`${this.license.server}/api/v1/releases/${version}/package`, {
      headers: { 'X-License-Key': key, 'X-Installation-Id': inst, 'User-Agent': `DentClinic/${APP_VERSION}` },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!res.ok || !res.body) {
      const body = (await res.json().catch(() => null)) as { code?: string } | null;
      throw new Error(`Download refused by the licence server (${body?.code ?? res.status})`);
    }
    const hash = createHash('sha256');
    let done = 0;
    let lastFlush = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        done += chunk.length;
        if (done > size) return cb(new Error('The package is larger than announced'));
        hash.update(chunk);
        onProgress(done);
        if (Date.now() - lastFlush > 1000) {
          lastFlush = Date.now();
          flush();
        }
        cb(null, chunk);
      },
    });
    const part = `${file}.part`;
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), meter, createWriteStream(part, { mode: 0o600 }));
    if (done !== size) throw new Error(`Incomplete download (${done} of ${size} bytes)`);
    if (hash.digest('hex') !== sha256) throw new Error('The package does not match its signed SHA-256: it was altered or damaged');
    renameSync(part, file);
    flush();
  }

  private async extract(archive: string, dest: string, version: string): Promise<void> {
    const top = `dentclinic-${version}/`;
    let foreign = false;
    mkdirSync(dest, { recursive: true, mode: 0o755 });
    await extractTar({
      file: archive,
      cwd: dest,
      strip: 1,
      // Only the package's own folder; tar also refuses absolute paths and '..' by default.
      filter: (p) => {
        const ok = p === top || p.startsWith(top);
        if (!ok) foreign = true;
        return ok;
      },
    });
    if (foreign) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.updateInvalidPackage, 'Unexpected files in the package');
    for (const f of ['api/dist/handler.js', 'api/migrations', 'api/package.json', 'web/apps/web/.next', 'cpanel/server.cjs']) {
      if (!existsSync(path.join(dest, f))) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.updateInvalidPackage, `Missing ${f} in the package`);
    }
    const pkg = JSON.parse(readFileSync(path.join(dest, 'api', 'package.json'), 'utf8')) as { version?: string };
    if (pkg.version !== version) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.updateInvalidPackage, `The package contains version ${pkg.version}`);
  }

  /** Installs the new package's launcher when it is a newer launcher revision. */
  private upgradeLauncher(versionDir: string): void {
    const installed = path.join(this.files!.dataRoot, 'cpanel', 'app', 'app.cjs');
    const candidate = path.join(versionDir, 'cpanel', 'app', 'app.cjs');
    if (!existsSync(candidate)) return;
    const rev = (f: string) => Number(LAUNCHER_VERSION.exec(readFileSync(f, 'utf8'))?.[1] ?? 0);
    if (rev(candidate) > rev(installed)) {
      copyFileSync(installed, `${installed}.previous`);
      copyFileSync(candidate, `${installed}.new`);
      renameSync(`${installed}.new`, installed);
      this.logger.log(`Launcher upgraded to revision ${rev(candidate)} (${statSync(installed).size} bytes)`);
    }
  }
}
