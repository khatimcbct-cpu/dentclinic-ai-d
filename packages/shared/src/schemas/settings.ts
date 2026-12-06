import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '../constants.js';
import {
  localeSchema,
  optionalEmail,
  optionalPhone,
  optionalText,
  requiredText,
  wilayaCodeSchema,
} from './common.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'errors.invalidTime');

export const WEEKDAYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const daySchema = z
  .object({ open: z.boolean(), start: time, end: time })
  .refine((d) => !d.open || d.start < d.end, { message: 'errors.invalidTimeRange', path: ['end'] });

export const workingHoursSchema = z.object(
  Object.fromEntries(WEEKDAYS.map((d) => [d, daySchema])) as Record<Weekday, typeof daySchema>,
);
export type WorkingHours = z.infer<typeof workingHoursSchema>;

/** Algerian working week: Sunday–Thursday, Saturday mornings optional, Friday closed. */
export const DEFAULT_WORKING_HOURS: WorkingHours = {
  sat: { open: true, start: '08:00', end: '12:00' },
  sun: { open: true, start: '08:00', end: '17:00' },
  mon: { open: true, start: '08:00', end: '17:00' },
  tue: { open: true, start: '08:00', end: '17:00' },
  wed: { open: true, start: '08:00', end: '17:00' },
  thu: { open: true, start: '08:00', end: '17:00' },
  fri: { open: false, start: '08:00', end: '12:00' },
};

export const clinicSettingsSchema = z.object({
  name: requiredText(150, 2),
  legalName: optionalText(150),
  phone: optionalPhone,
  email: optionalEmail,
  website: optionalText(191),
  wilayaCode: wilayaCodeSchema,
  commune: optionalText(100),
  address: optionalText(255),
  /** Algerian tax and trade identifiers, printed on invoices. */
  nif: optionalText(30),
  nis: optionalText(30),
  rc: optionalText(30),
  articleImposition: optionalText(30),
  defaultLocale: localeSchema,
  timezone: z.literal(DEFAULT_TIMEZONE).default(DEFAULT_TIMEZONE),
  currency: z.literal('DZD').default('DZD'),
  defaultAppointmentMinutes: z.coerce.number().int().min(5).max(480),
  workingHours: workingHoursSchema,
  sessionIdleMinutes: z.coerce.number().int().min(5).max(720),
});
export type ClinicSettingsInput = z.input<typeof clinicSettingsSchema>;
export type ClinicSettings = z.infer<typeof clinicSettingsSchema>;

export interface ClinicSettingsDto extends ClinicSettings {
  installationId: string;
  updatedAt: string;
}

export interface PublicClinicInfo {
  name: string;
  defaultLocale: 'fr' | 'ar' | 'en';
}

export interface ScheduleSettingsDto {
  workingHours: WorkingHours;
  defaultAppointmentMinutes: number;
  timezone: string;
}
