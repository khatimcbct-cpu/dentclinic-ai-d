import { z } from 'zod';
import type { PAYMENT_METHODS } from '../constants.js';
import { idSchema, isoDateSchema } from './common.js';
import type { ExpenseCategory } from './finance.js';

/** Analytics (Phase 6). Amounts are integer centimes; rates are fractions (0–1) or null when undefined. */
export const REPORT_MAX_DAYS = 366;
export const REPORT_GRANULARITIES = ['day', 'month'] as const;
export type ReportGranularity = (typeof REPORT_GRANULARITIES)[number];

/** Outstanding invoices are aged from their issue date. */
export const AGING_BUCKETS = ['d0_30', 'd31_60', 'd61_90', 'd90_plus'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** A campaign recipient who books within this many days after the campaign started counts as a conversion. */
export const CAMPAIGN_ATTRIBUTION_DAYS = 30;

export const reportQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    branchId: idSchema.optional(),
    granularity: z.enum(REPORT_GRANULARITIES).default('day'),
  })
  .refine((q) => q.from <= q.to, { message: 'errors.invalidDateRange', path: ['to'] });
export type ReportQuery = z.input<typeof reportQuerySchema>;

export const REPORT_DATASETS = [
  'appointments',
  'patients',
  'doctors',
  'revenue',
  'invoices',
  'payments',
  'expenses',
  'outstanding',
  'marketing',
  'telephony',
  'ai',
] as const;
export type ReportDataset = (typeof REPORT_DATASETS)[number];

/** Datasets that contain amounts need `reports.finance`; `marketing` needs `marketing.view`; the rest `reports.activity`. */
export const FINANCE_DATASETS: readonly ReportDataset[] = ['revenue', 'invoices', 'payments', 'expenses', 'outstanding'];

export const reportExportQuerySchema = z
  .object({
    dataset: z.enum(REPORT_DATASETS),
    from: isoDateSchema,
    to: isoDateSchema,
    branchId: idSchema.optional(),
    granularity: z.enum(REPORT_GRANULARITIES).default('day'),
    locale: z.enum(['fr', 'ar', 'en']).default('fr'),
  })
  .refine((q) => q.from <= q.to, { message: 'errors.invalidDateRange', path: ['to'] });
export type ReportExportQuery = z.input<typeof reportExportQuerySchema>;

export interface ActivityReport {
  appointments: {
    series: { period: string; booked: number; completed: number; cancelled: number; noShow: number }[];
    booked: number;
    completed: number;
    cancelled: number;
    noShow: number;
    /** no-shows / (completed + no-shows). */
    noShowRate: number | null;
    bySource: { source: string; count: number }[];
  };
  patients: {
    series: { period: string; newPatients: number }[];
    newPatients: number;
    /** Distinct patients with a completed visit in the range. */
    seen: number;
    /** Of those, patients whose first completed visit falls in the range. */
    firstVisits: number;
    /** Of those, patients who had a completed visit before the range. */
    returning: number;
  };
}

export interface DoctorReportRow {
  practitionerId: string;
  name: string;
  appointments: number;
  completed: number;
  noShows: number;
  noShowRate: number | null;
  patients: number;
  /** null without `reports.finance`. */
  invoiced: number | null;
  collected: number | null;
}

export interface FinanceReport {
  series: { period: string; invoiced: number; collected: number; expenses: number }[];
  invoiced: number;
  invoiceCount: number;
  discounts: number;
  collected: number;
  paymentCount: number;
  expenses: number;
  /** collected − expenses. */
  net: number;
  byMethod: { method: (typeof PAYMENT_METHODS)[number]; amount: number; count: number }[];
  expensesByCategory: { category: ExpenseCategory; amount: number; count: number }[];
  /** As of now (not limited to the range). */
  outstanding: { total: number; invoices: number; aging: Record<AgingBucket, number> };
}

export interface MarketingReportRow {
  id: string;
  name: string;
  status: string;
  startedAt: string | null;
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  /** Recipients who booked an appointment within CAMPAIGN_ATTRIBUTION_DAYS after the start. */
  booked: number;
}

export interface MarketingReport {
  campaigns: MarketingReportRow[];
  optOuts: number;
  newConsents: number;
}

export interface TelephonyReport {
  series: { period: string; inbound: number; outbound: number; missed: number }[];
  inbound: number;
  outbound: number;
  answered: number;
  missed: number;
  missedRate: number | null;
  callbacksDone: number;
  callbacksOpen: number;
  /** Median minutes between a missed call and its call-back task being closed as done. */
  medianCallbackMinutes: number | null;
}

export interface AiReport {
  enabled: boolean;
  conversations: number;
  handedOff: number;
  handoffRate: number | null;
  booked: number;
  cancelled: number;
  replies: number;
  promptTokens: number;
  completionTokens: number;
}

/** Each section is null when the user lacks the permission for it. */
export interface ReportDto {
  range: { from: string; to: string; branchId: string | null; granularity: ReportGranularity };
  activity: ActivityReport | null;
  doctors: DoctorReportRow[] | null;
  finance: FinanceReport | null;
  marketing: MarketingReport | null;
  telephony: TelephonyReport | null;
  ai: AiReport | null;
}
