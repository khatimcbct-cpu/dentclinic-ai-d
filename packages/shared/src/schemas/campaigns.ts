import { z } from 'zod';
import { SEXES } from './patients.js';
import { idSchema, localeSchema, paginationQuerySchema, requiredText } from './common.js';
import { optionalIdSchema } from './patients.js';

export const CAMPAIGN_STATUSES = ['DRAFT', 'SENDING', 'COMPLETED', 'CANCELLED'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Upper bound of recipients per campaign (WhatsApp quality rating, clinic-sized lists). */
export const CAMPAIGN_MAX_RECIPIENTS = 5000;

/** Variables a MARKETING template may use: no appointment data. */
export const MARKETING_TEMPLATE_VARIABLES = ['patientFirstName', 'patientLastName', 'clinicName', 'clinicPhone'] as const;

/** Replies that withdraw marketing consent (compared after trimming, case-insensitively). */
export const OPT_OUT_KEYWORDS = ['stop', 'arret', 'arrêt', 'desabonner', 'désabonner', 'unsubscribe', 'توقف', 'الغاء', 'إلغاء'] as const;

export function isOptOutReply(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim().toLowerCase().replace(/[.!\s]+$/u, '');
  return (OPT_OUT_KEYWORDS as readonly string[]).includes(t);
}

const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number().int().min(min).max(max).nullable());

/**
 * Who receives a campaign. Only patients who consented to WhatsApp AND to promotional
 * messages, with a number and not archived, are ever selected; these filters narrow that.
 * Health data (treatments, appointment reasons) is deliberately not a filter.
 */
export const campaignSegmentSchema = z
  .object({
    /** No visit for at least N months (null: any). Patients with no visit at all match. */
    inactiveMonthsMin: optionalInt(1, 120),
    /** Last visit within the last N months (null: any). */
    visitedWithinMonths: optionalInt(1, 120),
    ageMin: optionalInt(0, 120),
    ageMax: optionalInt(0, 120),
    sex: z.preprocess((v) => (v === '' ? null : v), z.enum(SEXES).nullable().default(null)),
    wilayaCodes: z.array(z.coerce.number().int().min(1).max(69)).max(69).default([]),
    branchId: optionalIdSchema,
    locale: z.preprocess((v) => (v === '' ? null : v), localeSchema.nullable().default(null)),
    /** Leave out patients who already have an upcoming appointment. */
    excludeWithUpcoming: z.boolean().default(true),
  })
  .refine((s) => s.ageMin === null || s.ageMax === null || s.ageMin <= s.ageMax, { message: 'errors.invalidValue', path: ['ageMax'] })
  .refine((s) => s.inactiveMonthsMin === null || s.visitedWithinMonths === null || s.inactiveMonthsMin < s.visitedWithinMonths, {
    message: 'errors.invalidValue',
    path: ['visitedWithinMonths'],
  });
export type CampaignSegment = z.output<typeof campaignSegmentSchema>;
export type CampaignSegmentInput = z.input<typeof campaignSegmentSchema>;

export const campaignSchema = z.object({
  name: requiredText(150),
  templateId: idSchema,
  segment: campaignSegmentSchema,
  /** First sending time; empty = as soon as the campaign is launched. */
  scheduledAt: z.preprocess((v) => (v === '' ? null : v), z.iso.datetime({ offset: true }).nullable().default(null)),
});
export type CampaignInput = z.input<typeof campaignSchema>;

export const campaignListQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...CAMPAIGN_STATUSES, 'all']).default('all'),
});

export interface CampaignStatsDto {
  queued: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  cancelled: number;
}

export interface CampaignDto {
  id: string;
  name: string;
  templateId: string | null;
  templateName: string | null;
  templateBody: string | null;
  segment: CampaignSegment;
  status: CampaignStatus;
  scheduledAt: string | null;
  recipientCount: number;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdBy: string | null;
  createdAt: string;
  stats: CampaignStatsDto;
}

export interface CampaignPreviewDto {
  /** Patients matching the segment (capped by CAMPAIGN_MAX_RECIPIENTS when sending). */
  recipients: number;
  /** Patients matching the filters but without promotional consent (not contacted). */
  withoutConsent: number;
  /** True when the recipients exceed CAMPAIGN_MAX_RECIPIENTS (narrow the segment). */
  tooLarge: boolean;
}

export const campaignPreviewSchema = z.object({ segment: campaignSegmentSchema });
