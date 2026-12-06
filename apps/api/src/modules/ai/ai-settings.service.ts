import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import { DEFAULT_TIMEZONE, ERROR_CODES, localIsoDate, startOfLocalDay, type AiSettingsDto, type AiTestResultDto, type aiSettingsSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { SecretBox } from '../../common/utils/crypto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { AiClient } from './ai.client.js';

type SettingsInput = z.output<typeof aiSettingsSchema>;
export type AiConfigRow = Prisma.AiConfigGetPayload<object>;

/** Associated data: the ciphertext only decrypts as the AI API key. */
const AAD_KEY = 'ai.api_key';

export interface ActiveAi {
  config: AiConfigRow & { model: string };
  apiKey: string;
}

@Injectable()
export class AiSettingsService {
  private readonly box: SecretBox | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly client: AiClient,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.box = config.APP_ENCRYPTION_KEY ? new SecretBox(config.APP_ENCRYPTION_KEY) : null;
  }

  private requireBox(): SecretBox {
    if (!this.box) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.encryptionKeyMissing, 'APP_ENCRYPTION_KEY is not configured');
    return this.box;
  }

  private decryptKey(value: string | null): string | null {
    if (!value || !this.box) return null;
    try {
      return this.box.decrypt(value, AAD_KEY);
    } catch {
      return null; // wrong or rotated encryption key: treated as missing
    }
  }

  async getRow(): Promise<AiConfigRow> {
    return (await this.prisma.aiConfig.findUnique({ where: { id: 1 } })) ?? this.prisma.aiConfig.create({ data: { id: 1 } });
  }

  /** Final assistant replies sent since local midnight (all channels). */
  async repliesToday(now = new Date()): Promise<number> {
    return this.prisma.aiMessage.count({
      where: { role: 'ASSISTANT', toolCalls: { equals: Prisma.DbNull }, createdAt: { gte: startOfLocalDay(localIsoDate(now, DEFAULT_TIMEZONE), DEFAULT_TIMEZONE) } },
    });
  }

  private async toDto(row: AiConfigRow): Promise<AiSettingsDto> {
    const [ackUser, whatsapp, repliesToday] = await Promise.all([
      row.acknowledgedById ? this.prisma.user.findUnique({ where: { id: row.acknowledgedById }, select: { firstName: true, lastName: true } }) : null,
      this.prisma.whatsappConfig.findUnique({ where: { id: 1 }, select: { enabled: true } }),
      this.repliesToday(),
    ]);
    return {
      enabled: row.enabled,
      hasApiKey: Boolean(row.apiKeyEnc),
      model: row.model,
      transcriptionModel: row.transcriptionModel,
      assistantName: row.assistantName,
      clinicInstructions: row.clinicInstructions,
      whatsappAutoReply: row.whatsappAutoReply,
      transcribeVoiceNotes: row.transcribeVoiceNotes,
      allowBooking: row.allowBooking,
      allowCancellation: row.allowCancellation,
      maxRepliesPerConversation: row.maxRepliesPerConversation,
      dailyReplyLimit: row.dailyReplyLimit,
      acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
      acknowledgedBy: ackUser ? `${ackUser.firstName} ${ackUser.lastName}` : null,
      lastTest: row.lastTestAt ? { at: row.lastTestAt.toISOString(), ok: Boolean(row.lastTestOk), message: row.lastTestMessage } : null,
      encryptionAvailable: Boolean(this.box),
      whatsappEnabled: Boolean(whatsapp?.enabled),
      repliesToday,
    };
  }

  async get(): Promise<AiSettingsDto> {
    return this.toDto(await this.getRow());
  }

  async update(auth: AuthContext, input: SettingsInput, meta: RequestMeta): Promise<AiSettingsDto> {
    const current = await this.getRow();
    const data: Prisma.AiConfigUpdateInput = {
      enabled: input.enabled,
      model: input.model,
      transcriptionModel: input.transcriptionModel,
      assistantName: input.assistantName,
      clinicInstructions: input.clinicInstructions,
      whatsappAutoReply: input.whatsappAutoReply,
      transcribeVoiceNotes: input.transcribeVoiceNotes,
      allowBooking: input.allowBooking,
      allowCancellation: input.allowCancellation,
      maxRepliesPerConversation: input.maxRepliesPerConversation,
      dailyReplyLimit: input.dailyReplyLimit,
    };
    const keyChanged = Boolean(input.apiKey);
    if (input.apiKey) data.apiKeyEnc = this.requireBox().encrypt(input.apiKey, AAD_KEY);
    const acknowledging = input.acknowledgeDataProcessing && !current.acknowledgedAt;
    if (acknowledging) {
      data.acknowledgedAt = new Date();
      data.acknowledgedById = auth.user.id;
    }

    const issues: { path: string; message: string }[] = [];
    if (input.transcribeVoiceNotes && !input.transcriptionModel) issues.push({ path: 'transcriptionModel', message: 'errors.fieldRequired' });
    if (input.enabled) {
      if (!this.box) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.encryptionKeyMissing, 'APP_ENCRYPTION_KEY is not configured');
      if (!input.apiKey && !current.apiKeyEnc) issues.push({ path: 'apiKey', message: 'errors.fieldRequired' });
      if (!input.model) issues.push({ path: 'model', message: 'errors.fieldRequired' });
      if (!current.acknowledgedAt && !input.acknowledgeDataProcessing) {
        throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiAcknowledgementRequired, 'The data-processing notice must be acknowledged', [
          { path: 'acknowledgeDataProcessing', message: ERROR_CODES.aiAcknowledgementRequired },
        ]);
      }
    }
    if (issues.length) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiNotConfigured, 'The AI receptionist is not fully configured', issues);

    if (keyChanged || input.model !== current.model || input.transcriptionModel !== current.transcriptionModel) {
      data.lastTestAt = null;
      data.lastTestOk = null;
      data.lastTestMessage = null;
    }
    const row = await this.prisma.aiConfig.update({ where: { id: 1 }, data });
    await this.audit.log({
      action: AuditAction.aiSettingsUpdated,
      actorId: auth.user.id,
      entityType: 'ai_config',
      meta,
      // The key itself is never logged.
      metadata: { enabled: row.enabled, model: row.model, whatsappAutoReply: row.whatsappAutoReply, apiKeyChanged: keyChanged, acknowledged: acknowledging || undefined },
    });
    return this.toDto(row);
  }

  /** Real calls to the provider with the stored key; the outcome is recorded as answered. */
  async test(auth: AuthContext, meta: RequestMeta): Promise<AiTestResultDto> {
    const row = await this.getRow();
    const key = this.decryptKey(row.apiKeyEnc);
    if (!key || !row.model) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiNotConfigured, 'API key and model are required');
    const model = await this.client.probeModel(key, row.model);
    const transcription = row.transcriptionModel && model.ok ? await this.client.probeModel(key, row.transcriptionModel) : null;
    const failure = !model.ok ? model : transcription && !transcription.ok ? transcription : null;
    const result: AiTestResultDto = {
      ok: !failure,
      message: failure ? failure.message : null,
      modelAvailable: model.ok,
      transcriptionModelAvailable: transcription ? transcription.ok : null,
    };
    await this.prisma.aiConfig.update({ where: { id: 1 }, data: { lastTestAt: new Date(), lastTestOk: result.ok, lastTestMessage: result.message?.slice(0, 255) ?? null } });
    await this.audit.log({ action: AuditAction.aiTested, actorId: auth.user.id, entityType: 'ai_config', meta, metadata: { ok: result.ok } });
    return result;
  }

  /** Configuration and decrypted key, or null when the receptionist is off or incomplete. */
  async active(): Promise<ActiveAi | null> {
    const config = await this.getRow();
    if (!config.enabled || !config.model || !config.acknowledgedAt) return null;
    const apiKey = this.decryptKey(config.apiKeyEnc);
    if (!apiKey) return null;
    return { config: { ...config, model: config.model }, apiKey };
  }
}
