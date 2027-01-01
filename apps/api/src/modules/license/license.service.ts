import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import {
  APP_VERSION,
  ERROR_CODES,
  licenseCheckResponseSchema,
  releaseManifestSchema,
  type LicenseCheckRequest,
  type LicenseFeature,
  type LicensePayload,
  type LicenseStatusDto,
  type ReleaseManifest,
} from '@dentclinic/shared';
import { parsePublicKey, verifyData, verifyLicenseToken } from '@dentclinic/shared/license-token';
import type { KeyObject } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import type { RequestMeta } from '../../common/request-context.js';
import { SecretBox } from '../../common/utils/crypto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { evaluateLicense, type LicenseEvaluation } from './license-state.js';

const K = {
  key: 'license.key',
  token: 'license.token',
  trialStartedAt: 'license.trialStartedAt',
  blocked: 'license.blocked',
  lastCheckAt: 'license.lastCheckAt',
  lastSuccessAt: 'license.lastSuccessAt',
  lastError: 'license.lastError',
  update: 'license.update',
} as const;

const CHECK_INTERVAL_MS = 12 * 3_600_000;
const RELOAD_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

/** Answers of the licence server that mean "this licence may not be used". */
const REFUSALS = new Set(['license_not_found', 'revoked', 'suspended', 'expired', 'installation_deactivated', 'installation_limit']);

export interface UpdateOffer {
  manifest: ReleaseManifest;
  manifestJson: string;
  signature: string;
  eligible: boolean;
  reason: string | null;
}

interface RawState {
  key: string | null;
  token: string | null;
  payload: LicensePayload | null;
  trialStartedAt: Date;
  blocked: string | null;
  lastCheckAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  update: UpdateOffer | null;
}

/**
 * Licence of this installation.
 *
 * The key is stored encrypted (AES-256-GCM); the signed token is verified offline with the
 * provider's public key on every load. The licence server is contacted at start-up, every 12
 * hours and on demand, and only receives the installation ID, the key, the version, the host name
 * and technical status (mode, Node.js version, platform, uptime) — never clinic or patient data.
 */
@Injectable()
export class LicenseService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(LicenseService.name);
  private readonly box: SecretBox | null;
  private readonly publicKey: KeyObject | null;
  private readonly serverUrl: string | null;
  private state: RawState | null = null;
  private installationId: string | null = null;
  private loadedAt = 0;
  private timers: NodeJS.Timeout[] = [];
  private checking: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.box = config.APP_ENCRYPTION_KEY ? new SecretBox(config.APP_ENCRYPTION_KEY) : null;
    let key: KeyObject | null = null;
    if (config.LICENSE_PUBLIC_KEY) {
      try {
        key = parsePublicKey(config.LICENSE_PUBLIC_KEY);
      } catch {
        this.logger.error('LICENSE_PUBLIC_KEY (license.json) is not a valid Ed25519 public key: licences cannot be verified.');
      }
    }
    this.publicKey = key;
    this.serverUrl = config.LICENSE_SERVER_URL ? config.LICENSE_SERVER_URL.replace(/\/+$/, '') : null;
  }

  /** License.json present: the server URL is set (a wrong key still counts: nothing validates). */
  get configured(): boolean {
    return !!this.serverUrl;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.reload();
    if (this.config.NODE_ENV === 'test' || !this.configured) return;
    const first = setTimeout(() => void this.checkQuietly(), 30_000);
    const every = setInterval(() => void this.checkQuietly(), CHECK_INTERVAL_MS);
    const reload = setInterval(() => void this.reload().catch(() => undefined), RELOAD_MS);
    this.timers = [first, every, reload];
    for (const t of this.timers) t.unref();
  }

  onApplicationShutdown(): void {
    for (const t of this.timers) clearTimeout(t);
  }

  // ───────────── state ─────────────

  private async read(keys: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.systemState.findMany({ where: { key: { in: keys } } });
    return new Map(rows.map((r) => [r.key, r.value]));
  }

  private async write(values: Record<string, string | null>): Promise<void> {
    await this.prisma.$transaction(
      Object.entries(values).map(([key, value]) =>
        value === null
          ? this.prisma.systemState.deleteMany({ where: { key } })
          : this.prisma.systemState.upsert({ where: { key }, create: { key, value }, update: { value } }),
      ),
    );
  }

  /** Reloads the stored state (other processes may have checked the licence meanwhile). */
  async reload(): Promise<void> {
    const settings = await this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { installationId: true } });
    this.installationId = settings?.installationId ?? null;
    const m = await this.read(Object.values(K));
    let trialStartedAt = m.get(K.trialStartedAt) ? new Date(m.get(K.trialStartedAt)!) : null;
    if (!trialStartedAt || Number.isNaN(trialStartedAt.getTime())) {
      trialStartedAt = new Date();
      // First start with this version: the trial starts now (kept if another process wrote first).
      await this.prisma.systemState.upsert({
        where: { key: K.trialStartedAt },
        create: { key: K.trialStartedAt, value: trialStartedAt.toISOString() },
        update: {},
      });
      trialStartedAt = new Date((await this.read([K.trialStartedAt])).get(K.trialStartedAt)!);
    }
    let key: string | null = null;
    const storedKey = m.get(K.key);
    if (storedKey && this.box) {
      try {
        key = this.box.decrypt(storedKey, K.key);
      } catch {
        this.logger.error('The stored licence key cannot be decrypted (encryption key changed?). Enter the licence key again.');
      }
    }
    const token = m.get(K.token) ?? null;
    const date = (k: string) => (m.get(k) ? new Date(m.get(k)!) : null);
    this.state = {
      key,
      token,
      payload: token ? this.verifiedPayload(token) : null,
      trialStartedAt,
      blocked: m.get(K.blocked) ?? null,
      lastCheckAt: date(K.lastCheckAt),
      lastSuccessAt: date(K.lastSuccessAt),
      lastError: m.get(K.lastError) ?? null,
      update: this.parseOffer(m.get(K.update)),
    };
    this.loadedAt = Date.now();
  }

  private verifiedPayload(token: string): LicensePayload | null {
    if (!this.publicKey) return null;
    const r = verifyLicenseToken(token, this.publicKey);
    if (!r.ok) {
      this.logger.warn(`Stored licence token rejected (${r.reason})`);
      return null;
    }
    if (r.payload.inst !== this.installationId) {
      this.logger.warn('Stored licence token belongs to another installation');
      return null;
    }
    return r.payload;
  }

  private parseOffer(raw: string | undefined): UpdateOffer | null {
    if (!raw) return null;
    try {
      const o = JSON.parse(raw) as { manifest: string; signature: string; eligible: boolean; reason: string | null };
      return this.verifyOffer(o.manifest, o.signature, o.eligible, o.reason);
    } catch {
      return null;
    }
  }

  /** Accepts a release manifest only when signed by the licence server's key. */
  private verifyOffer(manifestJson: string, signature: string, eligible: boolean, reason: string | null): UpdateOffer | null {
    if (!this.publicKey || !verifyData(manifestJson, signature, this.publicKey)) return null;
    const parsed = releaseManifestSchema.safeParse(JSON.parse(manifestJson));
    return parsed.success ? { manifest: parsed.data, manifestJson, signature, eligible, reason } : null;
  }

  private current(): RawState {
    if (!this.state) throw new Error('LicenseService used before start-up');
    if (Date.now() - this.loadedAt > RELOAD_MS) void this.reload().catch(() => undefined);
    return this.state;
  }

  evaluation(now = new Date()): LicenseEvaluation {
    const s = this.current();
    return evaluateLicense(
      {
        configured: this.configured,
        payload: s.payload,
        trialStartedAt: s.trialStartedAt,
        blocked: s.blocked,
        lastCheckAt: s.lastCheckAt,
        lastSuccessAt: s.lastSuccessAt,
        lastError: s.lastError,
      },
      now,
    );
  }

  get readOnly(): boolean {
    return this.evaluation().mode === 'READ_ONLY';
  }

  /** Whether a paid option may be used now (also false in read-only mode). */
  canUse(feature: LicenseFeature): boolean {
    return this.evaluation().features.includes(feature);
  }

  assertFeature(feature: LicenseFeature): void {
    if (!this.canUse(feature)) {
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.licenseFeature, `The licence does not include ${feature}`);
    }
  }

  /** Throws when creating or reactivating one more user/branch would exceed the licence. */
  async assertLimit(kind: 'users' | 'branches'): Promise<void> {
    const payload = this.evaluation().mode === 'ACTIVE' || this.evaluation().mode === 'GRACE' ? this.current().payload : null;
    const max = kind === 'users' ? payload?.maxUsers : payload?.maxBranches;
    if (!max) return;
    const count = await this.count(kind);
    if (count >= max) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        kind === 'users' ? ERROR_CODES.licenseUserLimit : ERROR_CODES.licenseBranchLimit,
        `The licence allows ${max} ${kind}`,
      );
    }
  }

  private count(kind: 'users' | 'branches'): Promise<number> {
    return kind === 'users'
      ? this.prisma.user.count({ where: { isActive: true, deletedAt: null } })
      : this.prisma.branch.count({ where: { isActive: true, deletedAt: null } });
  }

  get updateOffer(): UpdateOffer | null {
    return this.current().update;
  }

  get licenseKey(): string | null {
    return this.current().key;
  }

  get server(): string | null {
    return this.serverUrl;
  }

  get installation(): string | null {
    return this.installationId;
  }

  async status(): Promise<LicenseStatusDto> {
    await this.reload();
    const s = this.current();
    const e = this.evaluation();
    const p = s.payload;
    const [users, branches] = await Promise.all([this.count('users'), this.count('branches')]);
    return {
      mode: e.mode,
      reason: e.reason,
      configured: this.configured,
      serverHost: this.serverUrl ? new URL(this.serverUrl).host : null,
      installationId: this.installationId ?? '',
      version: APP_VERSION,
      trialEndsAt: e.mode === 'TRIAL' || e.reason === 'trial_over' ? (e.trialEndsAt?.toISOString() ?? null) : null,
      license: p
        ? {
            clinic: p.clinic,
            plan: p.plan,
            keyHint: s.key ? s.key.slice(-4) : '',
            expiresAt: p.expiresAt,
            maintenanceUntil: p.maintenanceUntil,
            maxUsers: p.maxUsers,
            maxBranches: p.maxBranches,
          }
        : null,
      features: e.features,
      tokenExpiresAt: p ? new Date(p.exp * 1000).toISOString() : null,
      lastCheckAt: s.lastCheckAt?.toISOString() ?? null,
      lastSuccessAt: s.lastSuccessAt?.toISOString() ?? null,
      lastError: s.lastError,
      usage: { users, branches },
    };
  }

  // ───────────── licence server ─────────────

  private assertConfigured(): void {
    if (!this.serverUrl || !this.publicKey) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.licenseNotConfigured, 'Licensing is not configured in this package (license.json)');
    }
    if (!this.box) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.licenseNotConfigured, 'APP_ENCRYPTION_KEY is required to store the licence key');
  }

  /** Activates a new licence key. Nothing is stored unless the server accepts it. */
  async activate(licenseKey: string, actorId: string, meta: RequestMeta): Promise<LicenseStatusDto> {
    this.assertConfigured();
    await this.reload();
    await this.contact(licenseKey, true);
    await this.audit.log({ action: AuditAction.licenseActivated, actorId, meta, metadata: { keyHint: licenseKey.slice(-4) } });
    return this.status();
  }

  /** "Check now" button. Errors are recorded in the status, not thrown. */
  async checkNow(): Promise<LicenseStatusDto> {
    this.assertConfigured();
    await this.checkQuietly();
    return this.status();
  }

  private checkQuietly(): Promise<void> {
    this.checking ??= (async () => {
      try {
        await this.reload();
        const key = this.current().key;
        if (key) await this.contact(key, false);
      } catch (e) {
        this.logger.warn(`Licence check failed: ${(e as Error).message}`);
      } finally {
        this.checking = null;
      }
    })();
    return this.checking;
  }

  private async contact(licenseKey: string, activation: boolean): Promise<void> {
    if (!this.serverUrl || !this.installationId) return;
    const now = new Date();
    const body: LicenseCheckRequest = {
      licenseKey,
      installationId: this.installationId,
      version: APP_VERSION,
      host: hostOf(this.config.APP_URL),
      status: {
        mode: this.evaluation(now).mode,
        node: process.version,
        platform: process.platform,
        uptime: Math.round(process.uptime()),
      },
    };
    let res: Response;
    try {
      res = await fetch(`${this.serverUrl}/api/v1/licenses/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': `DentClinic/${APP_VERSION}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      return this.recordFailure(`unreachable: ${(e as Error).message}`, activation, now);
    }
    const json = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (!res.ok) {
      const code = json?.code ?? `http_${res.status}`;
      if (REFUSALS.has(code)) return this.recordRefusal(code, activation, now);
      return this.recordFailure(`server error: ${code}`, activation, now);
    }
    const parsed = licenseCheckResponseSchema.safeParse(json);
    if (!parsed.success) return this.recordFailure('invalid answer from the licence server', activation, now);
    const check = verifyLicenseToken(parsed.data.token, this.publicKey!);
    if (!check.ok || check.payload.inst !== this.installationId) {
      // A token we cannot verify is never trusted (wrong public key in license.json, or tampering).
      return this.recordFailure(`token rejected (${check.ok ? 'installation' : check.reason})`, activation, now);
    }
    const u = parsed.data.update;
    const offer = u ? this.verifyOffer(u.manifest, u.signature, u.eligible, u.reason) : null;
    const wasBlocked = this.current().blocked;
    await this.write({
      [K.key]: this.box!.encrypt(licenseKey, K.key),
      [K.token]: parsed.data.token,
      [K.blocked]: null,
      [K.lastCheckAt]: now.toISOString(),
      [K.lastSuccessAt]: now.toISOString(),
      [K.lastError]: null,
      [K.update]: offer ? JSON.stringify({ manifest: offer.manifestJson, signature: offer.signature, eligible: offer.eligible, reason: offer.reason }) : null,
    });
    await this.reload();
    if (wasBlocked) this.logger.log('Licence valid again');
  }

  private async recordFailure(message: string, activation: boolean, now: Date): Promise<void> {
    this.logger.warn(`Licence server: ${message}`);
    if (activation) {
      throw new AppError(HttpStatus.BAD_GATEWAY, ERROR_CODES.licenseServerUnreachable, message);
    }
    await this.write({ [K.lastCheckAt]: now.toISOString(), [K.lastError]: message.slice(0, 500) });
    await this.reload();
  }

  private async recordRefusal(code: string, activation: boolean, now: Date): Promise<void> {
    if (activation) {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.licenseRejected, code, [{ path: 'licenseKey', message: `licenseReasons.${code}` }]);
    }
    const previous = this.current().blocked;
    await this.write({ [K.blocked]: code, [K.lastCheckAt]: now.toISOString(), [K.lastError]: code });
    await this.reload();
    if (previous !== code) {
      this.logger.warn(`Licence refused by the server (${code}): read-only mode`);
      await this.audit.log({ action: AuditAction.licenseBlocked, metadata: { reason: code } });
    }
  }
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}
