import { z } from 'zod';
import { idSchema, optionalText, paginationQuerySchema } from './common.js';
import { optionalIdSchema } from './patients.js';

export const AI_CHANNELS = ['WHATSAPP', 'CONSOLE'] as const;
export type AiChannel = (typeof AI_CHANNELS)[number];
export const AI_CONVERSATION_STATUSES = ['ACTIVE', 'HANDED_OFF', 'CLOSED'] as const;
export type AiConversationStatus = (typeof AI_CONVERSATION_STATUSES)[number];
export type AiMessageRole = 'USER' | 'ASSISTANT' | 'TOOL';

/** Tools the assistant can call. Each one is executed by the API, never by the model. */
export const AI_TOOLS = ['list_services', 'find_available_slots', 'book_appointment', 'list_upcoming_appointments', 'cancel_appointment', 'transfer_to_staff'] as const;
export type AiToolName = (typeof AI_TOOLS)[number];

/** Model identifiers as published by the provider (e.g. gpt-4.1-mini). */
const modelId = z.string().trim().regex(/^[A-Za-z0-9._:-]{1,100}$/, 'errors.invalidValue');
const optionalModel = z.preprocess((v) => (v === '' ? null : v), modelId.nullish().transform((v) => v ?? null));

export const aiSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  /** Write-only. Empty or absent keeps the stored value. */
  apiKey: z.string().trim().max(500).optional(),
  model: optionalModel,
  transcriptionModel: optionalModel,
  assistantName: optionalText(60),
  clinicInstructions: optionalText(4000),
  whatsappAutoReply: z.boolean().default(false),
  transcribeVoiceNotes: z.boolean().default(false),
  allowBooking: z.boolean().default(true),
  allowCancellation: z.boolean().default(false),
  maxRepliesPerConversation: z.coerce.number().int().min(5).max(100).default(20),
  dailyReplyLimit: z.coerce.number().int().min(10).max(5000).default(300),
  /** Records that the administrator read the data-processing notice. Required to enable. */
  acknowledgeDataProcessing: z.boolean().default(false),
});
export type AiSettingsInput = z.input<typeof aiSettingsSchema>;

export interface AiSettingsDto {
  enabled: boolean;
  hasApiKey: boolean;
  model: string | null;
  transcriptionModel: string | null;
  assistantName: string | null;
  clinicInstructions: string | null;
  whatsappAutoReply: boolean;
  transcribeVoiceNotes: boolean;
  allowBooking: boolean;
  allowCancellation: boolean;
  maxRepliesPerConversation: number;
  dailyReplyLimit: number;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  lastTest: { at: string; ok: boolean; message: string | null } | null;
  encryptionAvailable: boolean;
  whatsappEnabled: boolean;
  repliesToday: number;
}

export interface AiTestResultDto {
  ok: boolean;
  /** Provider error message, verbatim, when ok is false. */
  message: string | null;
  modelAvailable: boolean | null;
  transcriptionModelAvailable: boolean | null;
}

export interface AiStatusDto {
  enabled: boolean;
  transcription: boolean;
}

export const aiConsoleStartSchema = z.object({
  /** Simulate a known patient (identified as WhatsApp would by phone), or an unknown caller. */
  patientId: optionalIdSchema,
});
export type AiConsoleStartInput = z.input<typeof aiConsoleStartSchema>;

export const aiConsoleMessageSchema = z.object({ text: z.string().trim().min(1, 'errors.fieldRequired').max(2000) });
export type AiConsoleMessageInput = z.input<typeof aiConsoleMessageSchema>;

export const aiConversationQuerySchema = paginationQuerySchema.extend({
  channel: z.enum(AI_CHANNELS).optional(),
  status: z.enum(AI_CONVERSATION_STATUSES).optional(),
});

export const aiConversationIdSchema = idSchema;

export interface AiMessageDto {
  id: string;
  role: AiMessageRole;
  content: string;
  toolName: string | null;
  toolArgs: unknown;
  createdAt: string;
}

export interface AiConversationDto {
  id: string;
  channel: AiChannel;
  status: AiConversationStatus;
  patientId: string | null;
  patientName: string | null;
  phone: string | null;
  handoffReason: string | null;
  replies: number;
  promptTokens: number;
  completionTokens: number;
  createdBy: string | null;
  lastActivityAt: string;
  createdAt: string;
  lastMessage: string | null;
}

export interface AiConversationDetailDto extends AiConversationDto {
  messages: AiMessageDto[];
}

export interface AiReplyDto {
  conversation: AiConversationDetailDto;
  reply: string | null;
}

// ── Pseudonymisation ──

/**
 * Replaces direct identifiers before text is sent to an external AI provider:
 * phone numbers, e-mail addresses, long digit sequences (ID / insurance numbers) and the
 * known names of the person. Names shorter than 3 letters are ignored (too ambiguous).
 */
export function pseudonymize(text: string, names: readonly (string | null | undefined)[] = []): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[EMAIL]')
    // Phones: +213 5 50 12 34 56, 0550123456, 00213…, with spaces, dots or dashes.
    .replace(/(?:\+|00)?\d(?:[\s.-]?\d){7,}/g, '[NUMERO]');
  const words = [...new Set(names.flatMap((n) => (n ?? '').split(/\s+/)).map((w) => w.trim()).filter((w) => w.length >= 3))];
  words.sort((a, b) => b.length - a.length);
  for (const w of words) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'), '[NOM]');
  }
  return out;
}
