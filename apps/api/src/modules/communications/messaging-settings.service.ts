import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  ERROR_CODES,
  isSingleTemplatePurpose,
  type MessagePurpose,
  type MessageTemplateDto,
  type TemplateVariable,
  type WhatsappSettingsDto,
  type WhatsappTestResultDto,
  type messageTemplateSchema,
  type whatsappSettingsSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { randomToken, SecretBox } from '../../common/utils/crypto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { WhatsappClient, type WhatsappCredentials } from './whatsapp.client.js';

type SettingsInput = z.output<typeof whatsappSettingsSchema>;
type TemplateInput = z.output<typeof messageTemplateSchema>;
type ConfigRow = Prisma.WhatsappConfigGetPayload<object>;

/** Associated data binds each ciphertext to its column (a value cannot be swapped into another field). */
const AAD = { token: 'whatsapp.access_token', secret: 'whatsapp.app_secret', verify: 'whatsapp.verify_token' } as const;

export interface ActiveWhatsapp {
  credentials: WhatsappCredentials;
  config: ConfigRow;
}

export const templateDto = (t: Prisma.MessageTemplateGetPayload<object>): MessageTemplateDto => ({
  id: t.id,
  purpose: t.purpose,
  locale: t.locale,
  providerName: t.providerName,
  languageCode: t.languageCode,
  body: t.body,
  variables: t.variables as TemplateVariable[],
  isActive: t.isActive,
});

@Injectable()
export class MessagingSettingsService {
  private readonly box: SecretBox | null;
  private readonly webhookUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly client: WhatsappClient,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.box = config.APP_ENCRYPTION_KEY ? new SecretBox(config.APP_ENCRYPTION_KEY) : null;
    this.webhookUrl = `${new URL(config.APP_URL).origin}/api/v1/webhooks/whatsapp`;
  }

  private requireBox(): SecretBox {
    if (!this.box) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.encryptionKeyMissing, 'APP_ENCRYPTION_KEY is not configured');
    return this.box;
  }

  private decrypt(value: string | null, aad: string): string | null {
    if (!value || !this.box) return null;
    try {
      return this.box.decrypt(value, aad);
    } catch {
      // Wrong or rotated key: treat as missing rather than crash.
      return null;
    }
  }

  async getRow(): Promise<ConfigRow> {
    return (await this.prisma.whatsappConfig.findUnique({ where: { id: 1 } })) ?? this.prisma.whatsappConfig.create({ data: { id: 1 } });
  }

  private toDto(row: ConfigRow): WhatsappSettingsDto {
    return {
      enabled: row.enabled,
      phoneNumberId: row.phoneNumberId,
      businessAccountId: row.businessAccountId,
      displayPhone: row.displayPhone,
      hasAccessToken: Boolean(row.accessTokenEnc),
      hasAppSecret: Boolean(row.appSecretEnc),
      webhookVerifyToken: this.decrypt(row.webhookVerifyTokenEnc, AAD.verify),
      webhookUrl: this.webhookUrl,
      remindersEnabled: row.remindersEnabled,
      reminderHoursBefore: row.reminderHoursBefore,
      autoConfirmation: row.autoConfirmation,
      autoCancellation: row.autoCancellation,
      lastTest: row.lastTestAt ? { at: row.lastTestAt.toISOString(), ok: Boolean(row.lastTestOk), message: row.lastTestMessage } : null,
      encryptionAvailable: Boolean(this.box),
    };
  }

  async get(): Promise<WhatsappSettingsDto> {
    return this.toDto(await this.getRow());
  }

  async update(auth: AuthContext, input: SettingsInput, meta: RequestMeta): Promise<WhatsappSettingsDto> {
    const current = await this.getRow();
    const data: Prisma.WhatsappConfigUpdateInput = {
      enabled: input.enabled,
      phoneNumberId: input.phoneNumberId,
      businessAccountId: input.businessAccountId,
      displayPhone: input.displayPhone,
      remindersEnabled: input.remindersEnabled,
      reminderHoursBefore: input.reminderHoursBefore,
      autoConfirmation: input.autoConfirmation,
      autoCancellation: input.autoCancellation,
    };
    const changedSecrets: string[] = [];
    if (input.accessToken) {
      data.accessTokenEnc = this.requireBox().encrypt(input.accessToken, AAD.token);
      changedSecrets.push('accessToken');
    }
    if (input.appSecret) {
      data.appSecretEnc = this.requireBox().encrypt(input.appSecret, AAD.secret);
      changedSecrets.push('appSecret');
    }
    if (!current.webhookVerifyTokenEnc && this.box) data.webhookVerifyTokenEnc = this.box.encrypt(randomToken(24), AAD.verify);

    const hasToken = Boolean(input.accessToken || current.accessTokenEnc);
    const hasSecret = Boolean(input.appSecret || current.appSecretEnc);
    if (input.enabled && (!input.phoneNumberId || !hasToken || !hasSecret || !this.box)) {
      const missing = [!input.phoneNumberId && 'phoneNumberId', !hasToken && 'accessToken', !hasSecret && 'appSecret'].filter(Boolean) as string[];
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        this.box ? ERROR_CODES.whatsappNotConfigured : ERROR_CODES.encryptionKeyMissing,
        'WhatsApp cannot be enabled before it is configured',
        missing.map((path) => ({ path, message: 'errors.fieldRequired' })),
      );
    }
    // Credentials changed: the previous connection test no longer applies.
    if (changedSecrets.length || input.phoneNumberId !== current.phoneNumberId) {
      data.lastTestAt = null;
      data.lastTestOk = null;
      data.lastTestMessage = null;
    }
    const row = await this.prisma.whatsappConfig.update({ where: { id: 1 }, data });
    await this.audit.log({
      action: AuditAction.messagingSettingsUpdated,
      actorId: auth.user.id,
      entityType: 'whatsapp_config',
      meta,
      // Names only: secret values are never logged.
      metadata: { enabled: row.enabled, secretsChanged: changedSecrets },
    });
    return this.toDto(row);
  }

  async regenerateVerifyToken(auth: AuthContext, meta: RequestMeta): Promise<WhatsappSettingsDto> {
    await this.getRow();
    const row = await this.prisma.whatsappConfig.update({
      where: { id: 1 },
      data: { webhookVerifyTokenEnc: this.requireBox().encrypt(randomToken(24), AAD.verify) },
    });
    await this.audit.log({ action: AuditAction.messagingSettingsUpdated, actorId: auth.user.id, entityType: 'whatsapp_config', meta, metadata: { secretsChanged: ['webhookVerifyToken'] } });
    return this.toDto(row);
  }

  /** Calls the provider with the stored credentials and records the real outcome. */
  async test(auth: AuthContext, meta: RequestMeta): Promise<WhatsappTestResultDto> {
    const row = await this.getRow();
    const token = this.decrypt(row.accessTokenEnc, AAD.token);
    if (!row.phoneNumberId || !token) {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.whatsappNotConfigured, 'Phone number ID and access token are required');
    }
    const result = await this.client.getPhoneNumber({ phoneNumberId: row.phoneNumberId, accessToken: token });
    await this.prisma.whatsappConfig.update({
      where: { id: 1 },
      data: {
        lastTestAt: new Date(),
        lastTestOk: result.ok,
        lastTestMessage: result.ok ? [result.verifiedName, result.displayPhone].filter(Boolean).join(' · ').slice(0, 255) || null : result.message?.slice(0, 255),
        ...(result.ok && result.displayPhone && !row.displayPhone ? { displayPhone: result.displayPhone.slice(0, 30) } : {}),
      },
    });
    await this.audit.log({ action: AuditAction.messagingTested, actorId: auth.user.id, entityType: 'whatsapp_config', meta, metadata: { ok: result.ok } });
    return result;
  }

  /** Credentials for sending, or null when WhatsApp is disabled or incomplete. */
  async active(): Promise<ActiveWhatsapp | null> {
    const config = await this.getRow();
    if (!config.enabled || !config.phoneNumberId) return null;
    const accessToken = this.decrypt(config.accessTokenEnc, AAD.token);
    if (!accessToken) return null;
    return { config, credentials: { phoneNumberId: config.phoneNumberId, accessToken } };
  }

  /** App secret used to verify webhook signatures (null when not configured). */
  async appSecret(): Promise<string | null> {
    return this.decrypt((await this.getRow()).appSecretEnc, AAD.secret);
  }

  async verifyToken(): Promise<string | null> {
    return this.decrypt((await this.getRow()).webhookVerifyTokenEnc, AAD.verify);
  }

  // ── Templates ──

  async listTemplates(): Promise<MessageTemplateDto[]> {
    const rows = await this.prisma.messageTemplate.findMany({ orderBy: [{ purpose: 'asc' }, { locale: 'asc' }] });
    return rows.map(templateDto);
  }

  private async assertUnique(input: TemplateInput, excludeId?: string) {
    if (!isSingleTemplatePurpose(input.purpose)) return;
    const clash = await this.prisma.messageTemplate.findFirst({ where: { purpose: input.purpose, locale: input.locale, ...(excludeId ? { NOT: { id: excludeId } } : {}) } });
    if (clash) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.templateTaken, 'A template already exists for this purpose and language', [
        { path: 'locale', message: ERROR_CODES.templateTaken },
      ]);
    }
  }

  async createTemplate(auth: AuthContext, input: TemplateInput, meta: RequestMeta): Promise<MessageTemplateDto> {
    await this.assertUnique(input);
    const row = await this.prisma.messageTemplate.create({ data: { ...input, variables: input.variables } });
    await this.audit.log({ action: AuditAction.messageTemplateCreated, actorId: auth.user.id, entityType: 'message_template', entityId: row.id, meta });
    return templateDto(row);
  }

  async updateTemplate(auth: AuthContext, id: string, input: TemplateInput, meta: RequestMeta): Promise<MessageTemplateDto> {
    if (!(await this.prisma.messageTemplate.findUnique({ where: { id } }))) throw Errors.notFound('Template');
    await this.assertUnique(input, id);
    const row = await this.prisma.messageTemplate.update({ where: { id }, data: { ...input, variables: input.variables } });
    await this.audit.log({ action: AuditAction.messageTemplateUpdated, actorId: auth.user.id, entityType: 'message_template', entityId: id, meta });
    return templateDto(row);
  }

  async removeTemplate(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    if (!(await this.prisma.messageTemplate.findUnique({ where: { id } }))) throw Errors.notFound('Template');
    await this.prisma.messageTemplate.delete({ where: { id } });
    await this.audit.log({ action: AuditAction.messageTemplateDeleted, actorId: auth.user.id, entityType: 'message_template', entityId: id, meta });
  }

  /** Active template for a purpose, in the patient's language, else the clinic default, else any. */
  async templateFor(purpose: MessagePurpose, locales: string[]) {
    const rows = await this.prisma.messageTemplate.findMany({ where: { purpose, isActive: true } });
    for (const l of locales) {
      const t = rows.find((r) => r.locale === l);
      if (t) return t;
    }
    return rows[0] ?? null;
  }
}
