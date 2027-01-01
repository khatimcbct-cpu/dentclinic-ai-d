import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import { DEFAULT_TIMEZONE, ERROR_CODES, localIsoDate, startOfLocalDay, type AiModelsDto, type AiSettingsDto, type AiTestResultDto, type aiModelsQuerySchema, type aiSettingsSchema, type AiProvider } from '@dentclinic/shared';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { SecretBox } from '../../common/utils/crypto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { AiClient, type AiEndpoint } from './ai.client.js';

type SettingsInput = z.output<typeof aiSettingsSchema>;
export type AiConfigRow = Prisma.AiConfigGetPayload<object>;

/** Associated data: the ciphertext only decrypts as the AI API key. */
const AAD_KEY = 'ai.api_key';

export interface ActiveAi {
  config: AiConfigRow & { model: string };
  apiKey: string;
  endpoint: AiEndpoint;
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
      provider: row.provider as AiProvider,
      baseUrl: row.baseUrl,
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
      provider: input.provider,
      baseUrl: input.provider === 'custom' ? input.baseUrl : null,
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
    const providerChanged = input.provider !== current.provider || (input.provider === 'custom' && input.baseUrl !== current.baseUrl);
    if (input.apiKey) data.apiKeyEnc = this.requireBox().encrypt(input.apiKey, AAD_KEY);
    const acknowledging = input.acknowledgeDataProcessing && !current.acknowledgedAt;
    if (acknowledging) {
      data.acknowledgedAt = new Date();
      data.acknowledgedById = auth.user.id;
    }

    const issues: { path: string; message: string }[] = [];
    if (input.transcribeVoiceNotes && !input.transcriptionModel) issues.push({ path: 'transcriptionModel', message: 'errors.fieldRequired' });
    if (input.provider === 'custom' && !input.baseUrl) issues.push({ path: 'baseUrl', message: 'errors.fieldRequired' });
    if (input.enabled) {
      if (!this.box) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.encryptionKeyMissing, 'APP_ENCRYPTION_KEY is not configured');
      // A key belongs to one provider: a new provider needs its own key.
      if (!input.apiKey && (!current.apiKeyEnc || providerChanged)) issues.push({ path: 'apiKey', message: 'errors.fieldRequired' });
      if (!input.model) issues.push({ path: 'model', message: 'errors.fieldRequired' });
      if (!current.acknowledgedAt && !input.acknowledgeDataProcessing) {
        throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiAcknowledgementRequired, 'The data-processing notice must be acknowledged', [
          { path: 'acknowledgeDataProcessing', message: ERROR_CODES.aiAcknowledgementRequired },
        ]);
      }
    }
    if (issues.length) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiNotConfigured, 'The AI receptionist is not fully configured', issues);

    if (keyChanged || providerChanged || input.model !== current.model || input.transcriptionModel !== current.transcriptionModel) {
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
      metadata: { enabled: row.enabled, provider: row.provider, model: row.model, whatsappAutoReply: row.whatsappAutoReply, apiKeyChanged: keyChanged, acknowledged: acknowledging || undefined },
    });
    return this.toDto(row);
  }

  /** Real calls to the provider with the stored key; the outcome is recorded as answered. */
  async test(auth: AuthContext, meta: RequestMeta): Promise<AiTestResultDto> {
    const row = await this.getRow();
    const key = this.decryptKey(row.apiKeyEnc);
    const endpoint = this.client.endpoint(row.provider as AiProvider, row.baseUrl);
    if (!key || !row.model || !endpoint) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiNotConfigured, 'API key and model are required');
    const model = await this.client.probeModel(endpoint, key, row.model);
    const transcription = row.transcriptionModel && model.ok ? await this.client.probeModel(endpoint, key, row.transcriptionModel) : null;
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
    const endpoint = this.client.endpoint(config.provider as AiProvider, config.baseUrl);
    if (!apiKey || !endpoint) return null;
    return { config: { ...config, model: config.model }, apiKey, endpoint };
  }

  /**
   * Models available to a key (the one being typed, or the stored one when the provider has not
   * changed), so that the administrator picks from a list instead of typing a name.
   */
  async models(input: z.output<typeof aiModelsQuerySchema>): Promise<AiModelsDto> {
    const row = await this.getRow();
    const sameProvider = input.provider === row.provider && (input.provider !== 'custom' || input.baseUrl === row.baseUrl);
    const key = input.apiKey || (sameProvider ? this.decryptKey(row.apiKeyEnc) : null);
    if (!key) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiNotConfigured, 'An API key is required', [{ path: 'apiKey', message: 'errors.fieldRequired' }]);
    const endpoint = this.client.endpoint(input.provider, input.baseUrl);
    if (!endpoint) throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.aiNotConfigured, 'The API address is required', [{ path: 'baseUrl', message: 'errors.fieldRequired' }]);
    const result = await this.client.listModels(endpoint, key);
    if (!result.ok) throw new AppError(HttpStatus.BAD_GATEWAY, ERROR_CODES.aiProviderError, result.message);
    return { models: result.models.slice(0, 500) };
  }
}
