import { z } from 'zod';
import { normalizeAlgerianPhone } from '../phone.js';
import { idSchema, isoDateSchema, optionalText, paginationQuerySchema } from './common.js';
import { optionalIdSchema } from './patients.js';

export const CALL_DIRECTIONS = ['INBOUND', 'OUTBOUND'] as const;
export type CallDirection = (typeof CALL_DIRECTIONS)[number];
export const CALL_STATUSES = ['ANSWERED', 'MISSED', 'BUSY', 'FAILED', 'VOICEMAIL'] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];
export const CALL_SOURCES = ['MANUAL', 'PBX'] as const;
export type CallSource = (typeof CALL_SOURCES)[number];

/**
 * Normalises a caller number to E.164: Algerian numbers in any usual form
 * (0550…, 213550…, +213 550…), other international numbers with + or 00.
 * Returns null for anything else (anonymous, internal extensions).
 */
export function normalizeCallerNumber(input: string): string | null {
  const dz = normalizeAlgerianPhone(input);
  if (dz) return dz.e164;
  const trimmed = input.trim();
  if (!/^[+\d\s().-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return /^\d{8,15}$/.test(digits) ? `+${digits}` : null;
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
    return /^\d{8,15}$/.test(digits) ? `+${digits}` : null;
  }
  return null;
}

const callerPhone = z
  .string()
  .max(40)
  .transform((v, ctx) => {
    const n = normalizeCallerNumber(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'errors.invalidPhone' });
      return z.NEVER;
    }
    return n;
  });

/** Call logged by a staff member. */
export const callLogSchema = z
  .object({
    patientId: optionalIdSchema,
    phone: z.preprocess((v) => (v === '' ? undefined : v), callerPhone.optional()),
    direction: z.enum(CALL_DIRECTIONS),
    status: z.enum(CALL_STATUSES),
    /** Empty = now. */
    startedAt: z.preprocess((v) => (v === '' ? undefined : v), z.iso.datetime({ offset: true }).optional()),
    durationSec: z.coerce.number().int().min(0).max(86_400).default(0),
    note: optionalText(1000),
    /** Also create a call-back task (e.g. the patient asked to be called later). */
    createCallbackTask: z.boolean().default(false),
  })
  .refine((c) => Boolean(c.patientId || c.phone), { message: 'errors.taskSubjectRequired', path: ['phone'] });
export type CallLogInput = z.input<typeof callLogSchema>;

const lower = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

/**
 * Event sent by the clinic's IP PBX (Asterisk, FreePBX, 3CX, Yeastar… through a small
 * script or their webhook feature) to POST /api/v1/telephony/events. Idempotent by callId.
 */
export const telephonyEventSchema = z.object({
  callId: z.string().trim().min(1).max(128),
  direction: z.preprocess(lower, z.enum(CALL_DIRECTIONS)),
  status: z.preprocess((v) => {
    const s = lower(v);
    return s === 'NO ANSWER' || s === 'NOANSWER' || s === 'NO_ANSWER' || s === 'CANCEL' ? 'MISSED' : s;
  }, z.enum(CALL_STATUSES)),
  /** The external party: caller for inbound calls, called number for outbound calls. */
  phone: z.string().trim().min(1).max(40),
  startedAt: z.iso.datetime({ offset: true }).optional(),
  durationSec: z.coerce.number().int().min(0).max(86_400).default(0),
  extension: z.string().trim().max(30).optional(),
});
export type TelephonyEventInput = z.input<typeof telephonyEventSchema>;

export const callListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(CALL_STATUSES).optional(),
  direction: z.enum(CALL_DIRECTIONS).optional(),
  patientId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type CallListQuery = z.input<typeof callListQuerySchema>;

export interface CallLogDto {
  id: string;
  direction: CallDirection;
  status: CallStatus;
  source: CallSource;
  phone: string;
  patientId: string | null;
  patientName: string | null;
  fileNumber: string | null;
  startedAt: string;
  durationSec: number;
  extension: string | null;
  note: string | null;
  handledBy: string | null;
  /** Open call-back task linked to this call, if any. */
  openTaskId: string | null;
}

export interface CallStatsDto {
  today: { inbound: number; outbound: number; missed: number };
  /** Missed inbound calls with an open call-back task. */
  awaitingCallback: number;
}

export const telephonySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  createMissedCallTasks: z.boolean().default(true),
});
export type TelephonySettingsInput = z.input<typeof telephonySettingsSchema>;

export interface TelephonySettingsDto {
  enabled: boolean;
  createMissedCallTasks: boolean;
  hasSecret: boolean;
  webhookUrl: string;
  lastEventAt: string | null;
  encryptionAvailable: boolean;
}

/** Returned once, when a new webhook secret is generated. */
export interface TelephonySecretDto {
  secret: string;
}
