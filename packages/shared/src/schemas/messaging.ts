import { z } from 'zod';
import { idSchema, localeSchema, optionalText, paginationQuerySchema, requiredText } from './common.js';
import { MARKETING_TEMPLATE_VARIABLES } from './campaigns.js';
import { optionalIdSchema } from './patients.js';

/** Why an automatic or template message is sent. */
export const MESSAGE_PURPOSES = [
  'APPOINTMENT_CONFIRMATION',
  'APPOINTMENT_REMINDER',
  'APPOINTMENT_CANCELLATION',
  'FOLLOW_UP',
  'RECALL',
  'NO_SHOW',
  'MARKETING',
] as const;
export type MessagePurpose = (typeof MESSAGE_PURPOSES)[number];
/** Purposes tied to a future appointment (cancelled when the appointment changes). */
export const APPOINTMENT_PURPOSES = ['APPOINTMENT_CONFIRMATION', 'APPOINTMENT_REMINDER', 'APPOINTMENT_CANCELLATION'] as const satisfies readonly MessagePurpose[];
/** Purposes used by the automatic follow-up rules (the appointment is a past one). */
export const FOLLOW_UP_PURPOSES = ['FOLLOW_UP', 'RECALL', 'NO_SHOW'] as const satisfies readonly MessagePurpose[];
/** Several MARKETING templates may exist per language; the other purposes have one per language. */
export const isSingleTemplatePurpose = (p: MessagePurpose) => p !== 'MARKETING';

/** WHATSAPP messages go through the provider; the others are entries in the contact log. */
export const MESSAGE_CHANNELS = ['WHATSAPP', 'PHONE', 'IN_PERSON', 'OTHER'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
export const LOG_CHANNELS = ['PHONE', 'IN_PERSON', 'OTHER'] as const satisfies readonly MessageChannel[];

export const MESSAGE_DIRECTIONS = ['INBOUND', 'OUTBOUND'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_STATUSES = ['QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED', 'RECEIVED', 'LOGGED'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/**
 * Values a template may contain. Deliberately limited to administrative data:
 * the appointment reason, type and notes (possible health information) are never
 * available to messages sent through an external provider.
 */
export const TEMPLATE_VARIABLES = ['patientFirstName', 'patientLastName', 'clinicName', 'clinicPhone', 'branchName', 'date', 'time', 'practitionerName'] as const;
export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

/** WhatsApp free-form messages are only allowed within 24 h of the patient's last message. */
export const WHATSAPP_SESSION_HOURS = 24;

/** Placeholders {{1}}, {{2}}… as numbered by Meta; returns the highest index used. */
export function countPlaceholders(body: string): number {
  let max = 0;
  for (const m of body.matchAll(/\{\{(\d+)\}\}/g)) max = Math.max(max, Number(m[1]));
  return max;
}

/** Replaces {{n}} by the n-th value (1-based). Missing values stay visible as {{n}}. */
export function renderTemplate(body: string, values: readonly string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (all, n: string) => values[Number(n) - 1] ?? all);
}

const metaId = z.string().trim().regex(/^\d{5,30}$/, 'errors.invalidValue');
const optionalMetaId = z.preprocess((v) => (v === '' ? null : v), metaId.nullish().transform((v) => v ?? null));

export const whatsappSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  phoneNumberId: optionalMetaId,
  businessAccountId: optionalMetaId,
  displayPhone: optionalText(30),
  /** Write-only. Empty or absent keeps the stored value. */
  accessToken: z.string().trim().max(1000).optional(),
  /** Write-only. Empty or absent keeps the stored value. */
  appSecret: z.string().trim().max(200).optional(),
  remindersEnabled: z.boolean().default(false),
  reminderHoursBefore: z.coerce.number().int().min(2).max(72).default(24),
  autoConfirmation: z.boolean().default(false),
  autoCancellation: z.boolean().default(false),
});
export type WhatsappSettingsInput = z.input<typeof whatsappSettingsSchema>;

export interface WhatsappSettingsDto {
  enabled: boolean;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  displayPhone: string | null;
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  /** Shared with Meta to verify the webhook subscription (shown to administrators only). */
  webhookVerifyToken: string | null;
  webhookUrl: string;
  remindersEnabled: boolean;
  reminderHoursBefore: number;
  autoConfirmation: boolean;
  autoCancellation: boolean;
  lastTest: { at: string; ok: boolean; message: string | null } | null;
  encryptionAvailable: boolean;
}

export interface WhatsappTestResultDto {
  ok: boolean;
  displayPhone: string | null;
  verifiedName: string | null;
  /** Provider error message, verbatim, when ok is false. */
  message: string | null;
}

/** Minimal status visible to anyone who can see communications. */
export interface MessagingStatusDto {
  whatsappEnabled: boolean;
}

export const messageTemplateSchema = z
  .object({
    purpose: z.enum(MESSAGE_PURPOSES),
    locale: localeSchema,
    /** Name of the template approved in WhatsApp Manager. */
    providerName: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, 'errors.templateNameFormat'),
    /** Language code of the approved template (fr, ar, en, en_US…). */
    languageCode: z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'errors.invalidValue'),
    /** Copy of the approved body with {{1}}, {{2}}… for previews and history. */
    body: requiredText(1024),
    variables: z.array(z.enum(TEMPLATE_VARIABLES, 'errors.templateVariableUnknown')).max(10),
    isActive: z.boolean().default(true),
  })
  .refine((t) => countPlaceholders(t.body) === t.variables.length, { message: 'errors.templateVariableCount', path: ['variables'] })
  .refine((t) => t.purpose !== 'MARKETING' || t.variables.every((v) => (MARKETING_TEMPLATE_VARIABLES as readonly string[]).includes(v)), {
    message: 'errors.templateVariableMarketing',
    path: ['variables'],
  });
export type MessageTemplateInput = z.input<typeof messageTemplateSchema>;

export interface MessageTemplateDto {
  id: string;
  purpose: MessagePurpose;
  locale: 'fr' | 'ar' | 'en';
  providerName: string;
  languageCode: string;
  body: string;
  variables: TemplateVariable[];
  isActive: boolean;
}

export const sendTemplateSchema = z.object({
  patientId: idSchema,
  templateId: idSchema,
  appointmentId: optionalIdSchema,
});
export type SendTemplateInput = z.input<typeof sendTemplateSchema>;

export const sendTextSchema = z.object({
  patientId: optionalIdSchema,
  /** For a conversation with an unknown number (no patient record). */
  phone: z.string().trim().regex(/^\+\d{8,15}$/, 'errors.invalidPhone').optional(),
  body: requiredText(4096),
}).refine((v) => Boolean(v.patientId) !== Boolean(v.phone), { message: 'errors.invalidValue', path: ['patientId'] });
export type SendTextInput = z.input<typeof sendTextSchema>;

export const contactLogSchema = z.object({
  patientId: idSchema,
  channel: z.enum(LOG_CHANNELS),
  direction: z.enum(MESSAGE_DIRECTIONS),
  body: requiredText(2000),
  appointmentId: optionalIdSchema,
});
export type ContactLogInput = z.input<typeof contactLogSchema>;

export const conversationQuerySchema = paginationQuerySchema;

export const messageListQuerySchema = z
  .object({
    patientId: idSchema.optional(),
    phone: z.string().regex(/^\+\d{8,15}$/).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(200),
  })
  .refine((q) => Boolean(q.patientId) !== Boolean(q.phone), { message: 'errors.invalidValue', path: ['patientId'] });

export interface MessageDto {
  id: string;
  patientId: string | null;
  appointmentId: string | null;
  channel: MessageChannel;
  direction: MessageDirection;
  purpose: MessagePurpose | null;
  status: MessageStatus;
  phone: string | null;
  body: string;
  errorMessage: string | null;
  createdBy: string | null;
  /** Written by the AI receptionist (no staff author). */
  aiGenerated: boolean;
  scheduledAt: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ConversationDto {
  /** Patient id, or null for an unknown number. */
  patientId: string | null;
  phone: string | null;
  patientName: string | null;
  fileNumber: string | null;
  lastMessageAt: string;
  lastBody: string;
  lastDirection: MessageDirection;
  lastChannel: MessageChannel;
  /** Inbound WhatsApp messages since the last outbound one. */
  awaitingReply: number;
}

export interface ThreadDto {
  messages: MessageDto[];
  /** True when free-form WhatsApp text can be sent (patient wrote within 24 h). */
  windowOpen: boolean;
  windowClosesAt: string | null;
  whatsappConsent: boolean;
}

export const NOTIFICATION_TYPES = ['MESSAGE_RECEIVED', 'MESSAGE_FAILED', 'AI_HANDOFF', 'AI_BOOKED', 'MISSED_CALL', 'TASK_ASSIGNED'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationDto {
  id: string;
  type: NotificationType;
  params: Record<string, string>;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListDto {
  items: NotificationDto[];
  unread: number;
}
