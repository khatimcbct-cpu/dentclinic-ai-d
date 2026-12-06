import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { syncReferenceData } from '@dentclinic/database';
import {
  DEFAULT_WORKING_HOURS,
  ERROR_CODES,
  SUPER_ADMIN_ROLE,
  type setupSchema,
} from '@dentclinic/shared';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import type { RequestMeta } from '../../common/request-context.js';
import { randomToken, safeEqual, sha256 } from '../../common/utils/crypto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionService } from '../auth/session.service.js';

const TOKEN_KEY = 'setup_token_hash';
type SetupData = z.output<typeof setupSchema>;

/**
 * First-run setup. Until an administrator exists, a one-time setup token is required
 * to create the clinic and its first Super Administrator, so nobody who merely
 * reaches a fresh installation over the network can claim it.
 */
@Injectable()
export class SetupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SetupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const result = await this.syncWithRetry();
    if (result.permissionsCreated.length || result.rolesCreated.length) {
      this.logger.log(
        `Reference data synchronised (+${result.permissionsCreated.length} permissions, +${result.rolesCreated.length} roles)`,
      );
    }
    if (await this.isSetupRequired()) await this.issueSetupToken();
  }

  async isSetupRequired(): Promise<boolean> {
    const settings = await this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { setupCompletedAt: true } });
    return !settings?.setupCompletedAt;
  }

  private tokenFile(): string {
    return path.resolve(this.config.STORAGE_DIR, 'setup-token.txt');
  }

  /**
   * Several API processes can start at the same moment (Passenger on cPanel, a restart under
   * load): they then race to create the same reference rows. The sync is idempotent, so a unique
   * violation just means another process created the row first: run it again.
   */
  private async syncWithRetry(attempt = 1): ReturnType<typeof syncReferenceData> {
    try {
      return await syncReferenceData(this.prisma);
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002' || attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, 100 * attempt));
      return this.syncWithRetry(attempt + 1);
    }
  }

  /**
   * The token file is the single source of truth, so the token stays the same across restarts
   * (Passenger stops idle processes and starts new ones at any time) and across processes that
   * start together: the first one creates the file exclusively, the others read it.
   */
  private async issueSetupToken(): Promise<void> {
    if (this.config.SETUP_TOKEN) {
      await this.storeTokenHash(this.config.SETUP_TOKEN);
      this.logger.warn('Setup required: open /setup and use the SETUP_TOKEN from the environment.');
      return;
    }
    const file = this.tokenFile();
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    let token = await this.readTokenFile();
    if (!token) {
      const fresh = randomToken(24);
      try {
        await writeFile(file, `${fresh}\n`, { mode: 0o600, flag: 'wx' });
        token = fresh;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        token = await this.readTokenFile(10); // another process is writing it
      }
    }
    if (!token) throw new Error(`Unreadable setup token file: ${file}`);
    await this.storeTokenHash(token);
    this.logger.warn(`Setup required: open /setup with the one-time token stored in ${file}`);
    this.logger.warn(`Setup token: ${token}`);
  }

  /** The token in the file, or undefined if absent or not (yet) complete. */
  private async readTokenFile(retries = 0): Promise<string | undefined> {
    for (let i = 0; ; i++) {
      const value = (await readFile(this.tokenFile(), 'utf8').catch(() => '')).trim();
      if (value.length >= 24) return value;
      if (i >= retries) return undefined;
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  private async storeTokenHash(token: string): Promise<void> {
    const value = sha256(token);
    try {
      await this.prisma.systemState.upsert({ where: { key: TOKEN_KEY }, create: { key: TOKEN_KEY, value }, update: { value } });
    } catch (e) {
      // Two processes inserting at once: the row now exists, so update it.
      if ((e as { code?: string }).code !== 'P2002') throw e;
      await this.prisma.systemState.update({ where: { key: TOKEN_KEY }, data: { value } });
    }
  }

  private async assertToken(token: string): Promise<void> {
    const stored = await this.prisma.systemState.findUnique({ where: { key: TOKEN_KEY } });
    if (!stored || !safeEqual(sha256(token), stored.value)) {
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.invalidSetupToken, 'Invalid setup token');
    }
  }

  /** Completes setup from the web wizard (token required) and signs the administrator in. */
  async completeWithToken(input: SetupData, meta: RequestMeta) {
    if (!(await this.isSetupRequired())) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.setupCompleted, 'Setup already completed');
    }
    await this.assertToken(input.setupToken);
    const user = await this.createInstallation(input, meta);
    return this.sessions.create(user.id, meta);
  }

  /**
   * Creates the clinic profile, main branch and first Super Administrator atomically.
   * Also used by the server-side CLI (`pnpm setup:admin`), where shell access replaces the token.
   */
  async createInstallation(input: Omit<SetupData, 'setupToken'>, meta: RequestMeta) {
    const passwordHash = await this.passwords.hash(input.admin.password);
    const user = await this.prisma.$transaction(async (tx) => {
      // The singleton row (id = 1) makes concurrent setups fail instead of creating two clinics.
      const existing = await tx.clinicSettings.findUnique({ where: { id: 1 } });
      if (existing?.setupCompletedAt || (await tx.user.count()) > 0) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.setupCompleted, 'Setup already completed');
      }
      const superAdmin = await tx.role.findUniqueOrThrow({ where: { key: SUPER_ADMIN_ROLE } });
      const clinic = {
        name: input.clinic.name,
        phone: input.clinic.phone,
        email: input.clinic.email,
        wilayaCode: input.clinic.wilayaCode,
        commune: input.clinic.commune,
        address: input.clinic.address,
        defaultLocale: input.locale,
        workingHours: DEFAULT_WORKING_HOURS,
        setupCompletedAt: new Date(),
      };
      await tx.clinicSettings.upsert({
        where: { id: 1 },
        create: { id: 1, installationId: randomUUID(), ...clinic },
        update: clinic,
      });
      await tx.branch.create({
        data: {
          code: 'MAIN',
          name: input.clinic.name,
          phone: input.clinic.phone,
          email: input.clinic.email,
          wilayaCode: input.clinic.wilayaCode,
          commune: input.clinic.commune,
          address: input.clinic.address,
          isMain: true,
        },
      });
      const created = await tx.user.create({
        data: {
          email: input.admin.email,
          passwordHash,
          firstName: input.admin.firstName,
          lastName: input.admin.lastName,
          locale: input.locale,
          allBranches: true,
          passwordChangedAt: new Date(),
          roles: { create: { roleId: superAdmin.id } },
        },
      });
      await tx.systemState.deleteMany({ where: { key: TOKEN_KEY } });
      await this.audit.log(
        { action: AuditAction.setupCompleted, actorId: created.id, entityType: 'user', entityId: created.id, meta },
        tx,
      );
      return created;
    });
    await rm(this.tokenFile(), { force: true });
    this.logger.log('Setup completed: clinic and Super Administrator created');
    return user;
  }
}
