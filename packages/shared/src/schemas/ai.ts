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

/** Model identifiers as published by the provider (e.g. gpt-4.1-mini, meta-llama/llama-3.3-70b-instruct:free). */
const modelId = z.string().trim().regex(/^[A-Za-z0-9._:/-]{1,100}$/, 'errors.invalidValue');

/**
 * AI providers with an OpenAI-compatible API. The presets only pre-fill the form: every model name
 * can be changed, and the list of models is read from the provider with the key.
 */
export const AI_PROVIDERS = ['groq', 'gemini', 'openrouter', 'openai', 'custom'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface AiProviderPreset {
  /** null: the address is typed by the administrator (custom), or OPENAI_BASE_URL (openai). */
  baseUrl: string | null;
  model: string | null;
  transcriptionModel: string | null;
  /** Where the administrator creates a key. */
  keyUrl: string | null;
  /** Offers a free tier (with rate limits). */
  free: boolean;
  /** Supports voice-note transcription through /audio/transcriptions. */
  transcription: boolean;
}

export const AI_PROVIDER_PRESETS: Record<AiProvider, AiProviderPreset> = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    transcriptionModel: 'whisper-large-v3-turbo',
    keyUrl: 'https://console.groq.com/keys',
    free: true,
    transcription: true,
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    transcriptionModel: null,
    keyUrl: 'https://aistudio.google.com/apikey',
    free: true,
    transcription: false,
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    transcriptionModel: null,
    keyUrl: 'https://openrouter.ai/keys',
    free: true,
    transcription: false,
  },
  openai: {
    baseUrl: null,
    model: 'gpt-4.1-mini',
    transcriptionModel: 'whisper-1',
    keyUrl: 'https://platform.openai.com/api-keys',
    free: false,
    transcription: true,
  },
  custom: { baseUrl: null, model: null, transcriptionModel: null, keyUrl: null, free: false, transcription: true },
};

/** https only, except a model server on this machine (e.g. Ollama on http://127.0.0.1:11434/v1). */
const aiBaseUrl = z
  .string()
  .trim()
  .max(255)
  .url('errors.invalidValue')
  .refine((u) => {
    try {
      const url = new URL(u);
      return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
    } catch {
      return false;
    }
  }, 'errors.aiBaseUrlInvalid');
const optionalModel = z.preprocess((v) => (v === '' ? null : v), modelId.nullish().transform((v) => v ?? null));

export const aiSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.enum(AI_PROVIDERS).default('openai'),
  /** Used by the custom provider only. */
  baseUrl: z.preprocess((v) => (v === '' ? null : v), aiBaseUrl.nullish().transform((v) => v ?? null)),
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
  provider: AiProvider;
  baseUrl: string | null;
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

/** Lists the models of a provider, with the key being typed or the stored one. */
export const aiModelsQuerySchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  baseUrl: z.preprocess((v) => (v === '' ? null : v), aiBaseUrl.nullish().transform((v) => v ?? null)),
  apiKey: z.string().trim().max(500).optional(),
});
export type AiModelsQueryInput = z.input<typeof aiModelsQuerySchema>;

export interface AiModelsDto {
  models: string[];
}
