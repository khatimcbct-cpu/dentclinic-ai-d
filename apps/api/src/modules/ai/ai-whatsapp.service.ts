import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { MessagingService, type InboundEvent } from '../communications/messaging.service.js';
import { AiClient } from './ai.client.js';
import { AiSettingsService } from './ai-settings.service.js';
import { AiProviderFailure, ReceptionistService } from './receptionist.service.js';

/** The assistant stays silent for a number a staff member wrote to recently. */
const STAFF_QUIET_HOURS = 12;
/** A WhatsApp conversation continues while messages keep coming; after this it starts afresh. */
const CONVERSATION_IDLE_HOURS = 24;

/**
 * Automatic WhatsApp replies. Messages from the same number are processed one after the other.
 * Every failure is visible to staff: the conversation is handed off and they are notified.
 */
@Injectable()
export class AiWhatsappService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiWhatsappService.name);
  private readonly queues = new Map<string, Promise<void>>();
  private readonly maxAudioBytes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly settings: AiSettingsService,
    private readonly receptionist: ReceptionistService,
    private readonly client: AiClient,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.maxAudioBytes = config.AI_MAX_AUDIO_MB * 1024 * 1024;
  }

  onModuleInit() {
    this.messaging.setInboundHandler((e) => this.enqueue(e));
  }

  onModuleDestroy() {
    this.messaging.setInboundHandler(null);
  }

  private enqueue(event: InboundEvent): Promise<void> {
    const previous = this.queues.get(event.phone) ?? Promise.resolve();
    const next = previous.then(() => this.handle(event)).catch((e: Error) => this.logger.error(e.message));
    this.queues.set(event.phone, next);
    void next.finally(() => {
      if (this.queues.get(event.phone) === next) this.queues.delete(event.phone);
    });
    return next;
  }

  private async handle(event: InboundEvent): Promise<void> {
    const ai = await this.settings.active();
    if (!ai?.config.whatsappAutoReply) return;
    if (!event.text && !event.audio) return; // images, documents…: left to staff
    const now = Date.now();
    if (await this.messaging.staffRepliedSince(event.phone, new Date(now - STAFF_QUIET_HOURS * 3_600_000))) return;

    let conversation = await this.prisma.aiConversation.findFirst({
      where: { channel: 'WHATSAPP', phone: event.phone, status: { not: 'CLOSED' }, lastActivityAt: { gte: new Date(now - CONVERSATION_IDLE_HOURS * 3_600_000) } },
      orderBy: { lastActivityAt: 'desc' },
    });
    if (conversation?.status === 'HANDED_OFF') return;
    conversation ??= await this.prisma.aiConversation.create({ data: { channel: 'WHATSAPP', phone: event.phone, patientId: event.patientId } });

    let text = event.text;
    if (!text && event.audio) {
      if (!ai.config.transcribeVoiceNotes || !ai.config.transcriptionModel) return;
      const media = await this.messaging.downloadMedia(event.audio.mediaId, this.maxAudioBytes);
      if (!media.ok) {
        await this.receptionist.handOff(conversation, `Note vocale non transcrite : ${media.message}`.slice(0, 500), null);
        return;
      }
      const result = await this.client.transcribe(ai.endpoint, ai.apiKey, { model: ai.config.transcriptionModel, audio: media.data, mimeType: media.mimeType, filename: `voice.${extensionFor(media.mimeType)}` });
      if (!result.ok || !result.text) {
        await this.receptionist.handOff(conversation, `Note vocale non transcrite : ${result.ok ? 'transcription vide' : result.message}`.slice(0, 500), null);
        return;
      }
      text = result.text;
      await this.messaging.setInboundTranscript(event.messageId, text);
      await this.audit.log({ action: AuditAction.aiTranscribed, entityType: 'message', entityId: event.messageId, metadata: { channel: 'WHATSAPP', aiConversationId: conversation.id } });
    }
    if (!text) return;

    try {
      const turn = await this.receptionist.respond(conversation.id, text, { byUserId: null });
      if (turn.reply) {
        const sent = await this.messaging.sendAiText(event.phone, event.patientId, turn.reply);
        if (!sent || sent.status === 'FAILED') {
          await this.receptionist.handOff(conversation, `La réponse automatique n’a pas pu être envoyée${sent?.errorMessage ? ` : ${sent.errorMessage}` : ''}.`.slice(0, 500), null);
        }
      }
    } catch (e) {
      if (e instanceof AiProviderFailure) {
        await this.receptionist.handOff(conversation, `Erreur du fournisseur IA : ${e.message}`.slice(0, 500), null);
        return;
      }
      // Limits and disabled states: staff take over (the conversation is handed off for per-conversation limits).
      this.logger.warn(`No automatic reply for conversation ${conversation.id}: ${(e as Error).message}`);
    }
  }
}

export function extensionFor(mime: string): string {
  const m = mime.split(';')[0]!.trim().toLowerCase();
  return ({ 'audio/ogg': 'ogg', 'audio/opus': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'm4a', 'audio/amr': 'amr', 'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/x-wav': 'wav' } as Record<string, string>)[m] ?? 'ogg';
}
