import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import { ERROR_CODES, type TelephonySecretDto, type TelephonySettingsDto, type telephonySettingsSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { randomToken, SecretBox } from '../../common/utils/crypto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';

type Row = Prisma.TelephonyConfigGetPayload<object>;
const AAD = 'telephony.webhook_secret';

/** IP PBX integration settings. The webhook secret is encrypted and shown only once, when generated. */
@Injectable()
export class TelephonySettingsService {
  private readonly box: SecretBox | null;
  private readonly webhookUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.box = config.APP_ENCRYPTION_KEY ? new SecretBox(config.APP_ENCRYPTION_KEY) : null;
    this.webhookUrl = `${new URL(config.APP_URL).origin}/api/v1/telephony/events`;
  }

  async getRow(): Promise<Row> {
    return (await this.prisma.telephonyConfig.findUnique({ where: { id: 1 } })) ?? this.prisma.telephonyConfig.create({ data: { id: 1 } });
  }

  private toDto(row: Row): TelephonySettingsDto {
    return {
      enabled: row.enabled,
      createMissedCallTasks: row.createMissedCallTasks,
      hasSecret: Boolean(row.webhookSecretEnc),
      webhookUrl: this.webhookUrl,
      lastEventAt: row.lastEventAt?.toISOString() ?? null,
      encryptionAvailable: Boolean(this.box),
    };
  }

  async get(): Promise<TelephonySettingsDto> {
    return this.toDto(await this.getRow());
  }

  async update(auth: AuthContext, input: z.output<typeof telephonySettingsSchema>, meta: RequestMeta): Promise<TelephonySettingsDto> {
    await this.getRow();
    const row = await this.prisma.telephonyConfig.update({ where: { id: 1 }, data: { enabled: input.enabled, createMissedCallTasks: input.createMissedCallTasks } });
    await this.audit.log({ action: AuditAction.telephonySettingsUpdated, actorId: auth.user.id, entityType: 'telephony_config', entityId: '1', meta, metadata: { ...input } });
    return this.toDto(row);
  }

  /** Generates a new secret (the previous one stops working at once) and returns it once. */
  async regenerateSecret(auth: AuthContext, meta: RequestMeta): Promise<TelephonySecretDto> {
    if (!this.box) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.encryptionKeyMissing, 'APP_ENCRYPTION_KEY is not configured');
    await this.getRow();
    const secret = randomToken(32);
    await this.prisma.telephonyConfig.update({ where: { id: 1 }, data: { webhookSecretEnc: this.box.encrypt(secret, AAD) } });
    await this.audit.log({ action: AuditAction.telephonySecretGenerated, actorId: auth.user.id, entityType: 'telephony_config', entityId: '1', meta });
    return { secret };
  }

  /** Secret for verifying PBX events, or null when the integration is off or not set up. */
  async activeSecret(): Promise<{ secret: string; row: Row } | null> {
    const row = await this.getRow();
    if (!row.enabled || !row.webhookSecretEnc || !this.box) return null;
    try {
      return { secret: this.box.decrypt(row.webhookSecretEnc, AAD), row };
    } catch {
      return null; // rotated encryption key: a new secret must be generated
    }
  }

  async touch(at: Date): Promise<void> {
    await this.prisma.telephonyConfig.update({ where: { id: 1 }, data: { lastEventAt: at } });
  }
}
