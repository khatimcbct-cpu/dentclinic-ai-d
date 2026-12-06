import { z } from 'zod';
import { optionalEmail, optionalPhone, requiredText, idSchema } from './common.js';
import { optionalIdSchema } from './patients.js';

export const SPECIALTIES = [
  'GENERAL',
  'ORTHODONTICS',
  'ENDODONTICS',
  'PERIODONTICS',
  'ORAL_SURGERY',
  'PEDIATRIC',
  'PROSTHODONTICS',
  'IMPLANTOLOGY',
  'OTHER',
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

/**
 * Calendar colours identify a practitioner or appointment type. Stored as keys; each
 * key maps to light/dark tokens in the web app, so contrast is controlled centrally.
 */
export const CALENDAR_COLORS = ['blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'slate'] as const;
export type CalendarColor = (typeof CALENDAR_COLORS)[number];

export const practitionerSchema = z.object({
  firstName: requiredText(100),
  lastName: requiredText(100),
  specialty: z.enum(SPECIALTIES).default('GENERAL'),
  phone: optionalPhone,
  email: optionalEmail,
  color: z.enum(CALENDAR_COLORS).default('blue'),
  /** Optional link to the staff account of this practitioner. */
  userId: optionalIdSchema,
  branchIds: z.array(idSchema).min(1, 'errors.branchRequired').max(50),
  isActive: z.boolean().default(true),
});
export type PractitionerInput = z.input<typeof practitionerSchema>;

export interface PractitionerDto {
  id: string;
  firstName: string;
  lastName: string;
  specialty: Specialty;
  phone: string | null;
  email: string | null;
  color: CalendarColor;
  userId: string | null;
  userName: string | null;
  branchIds: string[];
  isActive: boolean;
  createdAt: string;
}
