import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  ERROR_CODES,
  type AiConversationDetailDto,
  type AiConversationDto,
  type AiReplyDto,
  type Paginated,
  type aiConsoleStartSchema,
  type aiConversationQuerySchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { contactPhone } from '../communications/messaging.service.js';
import { AiClient } from './ai.client.js';
import { extensionFor } from './ai-whatsapp.service.js';
import { ReceptionistService } from './receptionist.service.js';

const include = {
  patient: { select: { firstName: true, lastName: true } },
  createdBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.AiConversationInclude;
type Row = Prisma.AiConversationGetPayload<{ include: typeof include }>;

const AUDIO_TYPES = /^audio\/(webm|ogg|mpeg|mp4|wav|x-wav|aac|amr|opus)(;.*)?$/;

@Injectable()
export class AiConversationsService {
  private readonly maxAudioBytes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly receptionist: ReceptionistService,
    private readonly client: AiClient,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.maxAudioBytes = config.AI_MAX_AUDIO_MB * 1024 * 1024;
  }

  private toDto(c: Row, lastMessage: string | null): AiConversationDto {
    return {
      id: c.id,
      channel: c.channel,
      status: c.status,
      patientId: c.patientId,
      patientName: c.patient ? `${c.patient.lastName} ${c.patient.firstName}` : null,
      phone: c.phone,
      handoffReason: c.handoffReason,
      replies: c.replies,
      promptTokens: c.promptTokens,
      completionTokens: c.completionTokens,
      createdBy: c.createdBy ? `${c.createdBy.firstName} ${c.createdBy.lastName}` : null,
      lastActivityAt: c.lastActivityAt.toISOString(),
      createdAt: c.createdAt.toISOString(),
      lastMessage,
    };
  }

  async list(q: z.output<typeof aiConversationQuerySchema>): Promise<Paginated<AiConversationDto>> {
    const where: Prisma.AiConversationWhereInput = { ...(q.channel ? { channel: q.channel } : {}), ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.aiConversation.findMany({ where, include, orderBy: { lastActivityAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.aiConversation.count({ where }),
    ]);
    const last = await Promise.all(
      rows.map((r) => this.prisma.aiMessage.findFirst({ where: { conversationId: r.id, role: { in: ['USER', 'ASSISTANT'] }, content: { not: '' } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { content: true } })),
    );
    return { items: rows.map((r, i) => this.toDto(r, last[i]?.content.slice(0, 140) ?? null)), total, page: q.page, pageSize: q.pageSize };
  }

  async detail(id: string): Promise<AiConversationDetailDto> {
    const row = await this.prisma.aiConversation.findUnique({ where: { id }, include });
    if (!row) throw Errors.notFound('Conversation');
    const messages = await this.prisma.aiMessage.findMany({ where: { conversationId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const visible = messages.filter((m) => m.role !== 'ASSISTANT' || m.content);
    return {
      ...this.toDto(row, visible.filter((m) => m.role !== 'TOOL').at(-1)?.content.slice(0, 140) ?? null),
      messages: visible.map((m) => ({ id: m.id, role: m.role, content: m.content, toolName: m.toolName, toolArgs: m.toolArgs, createdAt: m.createdAt.toISOString() })),
    };
  }

  /** Test conversation in the console, as an unknown caller or as a given patient (actions are real). */
  async startConsole(auth: AuthContext, input: z.output<typeof aiConsoleStartSchema>, meta: RequestMeta): Promise<AiConversationDetailDto> {
    await this.receptionist.requireActive();
    let phone: string | null = null;
    if (input.patientId) {
      const patient = await this.prisma.patient.findUnique({ where: { id: input.patientId } });
      if (!patient) throw Errors.notFound('Patient');
      if (patient.archivedAt) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.patientArchived, 'Archived patient');
      phone = contactPhone(patient);
    }
    const row = await this.prisma.aiConversation.create({ data: { channel: 'CONSOLE', patientId: input.patientId ?? null, phone, createdById: auth.user.id } });
    await this.audit.log({ action: AuditAction.aiConversationStarted, actorId: auth.user.id, entityType: 'ai_conversation', entityId: row.id, meta, metadata: { channel: 'CONSOLE', asPatient: Boolean(input.patientId) } });
    return this.detail(row.id);
  }

  async consoleMessage(auth: AuthContext, id: string, text: string): Promise<AiReplyDto> {
    const conversation = await this.prisma.aiConversation.findUnique({ where: { id } });
    if (!conversation) throw Errors.notFound('Conversation');
    if (conversation.channel !== 'CONSOLE') throw Errors.badRequest(ERROR_CODES.validation, 'Only console conversations accept messages here');
    const turn = await this.receptionist.respond(id, text, { byUserId: auth.user.id });
    return { conversation: await this.detail(id), reply: turn.reply };
  }

  /** Staff hand the conversation back to the assistant (the reply counter restarts). */
  async resume(auth: AuthContext, id: string, meta: RequestMeta): Promise<AiConversationDetailDto> {
    const res = await this.prisma.aiConversation.updateMany({ where: { id, status: 'HANDED_OFF' }, data: { status: 'ACTIVE', handoffReason: null, replies: 0, lastActivityAt: new Date() } });
    if (!res.count) {
      if (!(await this.prisma.aiConversation.findUnique({ where: { id } }))) throw Errors.notFound('Conversation');
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.aiConversationClosed, 'Only handed-off conversations can be resumed');
    }
    await this.audit.log({ action: AuditAction.aiResumed, actorId: auth.user.id, entityType: 'ai_conversation', entityId: id, meta });
    return this.detail(id);
  }

  async close(auth: AuthContext, id: string, meta: RequestMeta): Promise<AiConversationDetailDto> {
    if (!(await this.prisma.aiConversation.findUnique({ where: { id } }))) throw Errors.notFound('Conversation');
    await this.prisma.aiConversation.update({ where: { id }, data: { status: 'CLOSED' } });
    await this.audit.log({ action: AuditAction.aiHandedOff, actorId: auth.user.id, entityType: 'ai_conversation', entityId: id, meta, metadata: { closed: true } });
    return this.detail(id);
  }

  /** Transcribes a recording made in the console (microphone). The audio is not stored. */
  async transcribe(auth: AuthContext, file: { buffer: Buffer; mimetype: string; size: number } | undefined, meta: RequestMeta): Promise<{ text: string }> {
    const ai = await this.receptionist.requireActive();
    if (!ai.config.transcriptionModel) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.aiNotConfigured, 'No transcription model configured', [{ path: 'transcriptionModel', message: 'errors.fieldRequired' }]);
    if (!file?.buffer?.length || !AUDIO_TYPES.test(file.mimetype) || file.size > this.maxAudioBytes) {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.audioInvalid, 'Unsupported or too large audio file');
    }
    const result = await this.client.transcribe(ai.endpoint, ai.apiKey, { model: ai.config.transcriptionModel, audio: file.buffer, mimeType: file.mimetype, filename: `recording.${extensionFor(file.mimetype)}` });
    if (!result.ok) throw new AppError(HttpStatus.BAD_GATEWAY, ERROR_CODES.aiProviderError, result.message);
    await this.audit.log({ action: AuditAction.aiTranscribed, actorId: auth.user.id, entityType: 'ai_config', meta, metadata: { channel: 'CONSOLE', bytes: file.size } });
    return { text: result.text };
  }
}
