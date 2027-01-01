import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '../constants.js';
import { localIsoDate } from '../time.js';
import { idSchema, localeSchema, optionalEmail, optionalPhone, optionalText, paginationQuerySchema, requiredText, wilayaCodeSchema } from './common.js';

export const SEXES = ['MALE', 'FEMALE'] as const;
export type Sex = (typeof SEXES)[number];

/** Social security / coverage schemes used in Algeria (needed for billing and reimbursement). */
export const INSURANCE_TYPES = ['NONE', 'CNAS', 'CASNOS', 'MILITARY', 'PRIVATE', 'OTHER'] as const;
export type InsuranceType = (typeof INSURANCE_TYPES)[number];

/** How the patient found the clinic (CRM). */
export const PATIENT_SOURCES = ['WALK_IN', 'REFERRAL', 'PHONE', 'SOCIAL_MEDIA', 'WEBSITE', 'OTHER'] as const;
export type PatientSource = (typeof PATIENT_SOURCES)[number];

/** '' (empty HTML input) and undefined mean "not set". */
const emptyToNull = (v: unknown) => (v === '' || v === undefined ? null : v);

export const optionalIdSchema = z.preprocess(emptyToNull, idSchema.nullable());

export const dateOfBirthSchema = z.preprocess(
  emptyToNull,
  z.iso
    .date()
    .refine((v) => v >= '1900-01-01' && v <= localIsoDate(new Date(), DEFAULT_TIMEZONE), 'errors.invalidDateOfBirth')
    .nullable(),
);

export const patientSchema = z
  .object({
    firstName: requiredText(100),
    lastName: requiredText(100),
    /** Names in Arabic script, as written on the national ID card (optional). */
    firstNameAr: optionalText(100),
    lastNameAr: optionalText(100),
    sex: z.enum(SEXES, 'errors.fieldRequired'),
    dateOfBirth: dateOfBirthSchema,
    phone: optionalPhone,
    phoneSecondary: optionalPhone,
    email: optionalEmail,
    wilayaCode: wilayaCodeSchema,
    commune: optionalText(100),
    address: optionalText(255),
    preferredLocale: localeSchema.default('fr'),
    insuranceType: z.enum(INSURANCE_TYPES).default('NONE'),
    insuranceNumber: optionalText(30),
    /** Parent or legal guardian, for minors and dependent adults. */
    guardianName: optionalText(150),
    guardianPhone: optionalPhone,
    source: z.preprocess(emptyToNull, z.enum(PATIENT_SOURCES).nullable()),
    referredBy: optionalText(150),
    notes: optionalText(2000),
    primaryBranchId: optionalIdSchema,
    /** Consents recorded with their date (Law 18-07). Reminders are only sent with consent. */
    smsConsent: z.boolean().default(false),
    whatsappConsent: z.boolean().default(false),
    /** Separate opt-in for promotional campaigns; requires WhatsApp consent to be used. */
    marketingConsent: z.boolean().default(false),
    privacyNoticeAcknowledged: z.boolean().default(false),
  })
  .refine((p) => Boolean(p.phone || p.guardianPhone), { message: 'errors.patientPhoneRequired', path: ['phone'] })
  .refine((p) => !p.marketingConsent || p.whatsappConsent, { message: 'errors.marketingNeedsWhatsapp', path: ['marketingConsent'] });
export type PatientInput = z.input<typeof patientSchema>;
export type PatientOutput = z.output<typeof patientSchema>;

export const PATIENT_STATUSES = ['active', 'archived', 'all'] as const;

export const patientListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PATIENT_STATUSES).default('active'),
  branchId: idSchema.optional(),
});
export type PatientListQuery = z.input<typeof patientListQuerySchema>;

/** Possible duplicates are reported before creating a patient; the user decides. */
export const patientDuplicateQuerySchema = z.object({
  phone: optionalPhone,
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  dateOfBirth: dateOfBirthSchema.optional(),
  excludeId: idSchema.optional(),
});
export type PatientDuplicateQuery = z.input<typeof patientDuplicateQuerySchema>;

export interface PatientSummaryDto {
  id: string;
  fileNumber: string;
  firstName: string;
  lastName: string;
  firstNameAr: string | null;
  lastNameAr: string | null;
  sex: Sex;
  dateOfBirth: string | null;
  phone: string | null;
  isArchived: boolean;
}

export interface PatientDto extends PatientSummaryDto {
  phoneSecondary: string | null;
  email: string | null;
  wilayaCode: number | null;
  commune: string | null;
  address: string | null;
  preferredLocale: 'fr' | 'ar' | 'en';
  insuranceType: InsuranceType;
  insuranceNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  source: PatientSource | null;
  referredBy: string | null;
  notes: string | null;
  primaryBranchId: string | null;
  smsConsentAt: string | null;
  whatsappConsentAt: string | null;
  marketingConsentAt: string | null;
  privacyNoticeAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats: { upcomingAppointments: number; completedAppointments: number; noShows: number; lastVisitAt: string | null };
}

export interface PatientListItemDto extends PatientSummaryDto {
  wilayaCode: number | null;
  createdAt: string;
  nextAppointmentAt: string | null;
}
