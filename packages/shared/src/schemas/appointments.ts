import { z } from 'zod';
import { idSchema, isoDateSchema, optionalText } from './common.js';
import { optionalIdSchema } from './patients.js';
import type { CalendarColor } from './practitioners.js';

export const APPOINTMENT_STATUSES = ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that occupy the practitioner, room and patient (used for conflict detection). */
export const BLOCKING_STATUSES: readonly AppointmentStatus[] = ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'];

/** Where the booking came from. AI_RECEPTIONIST and WHATSAPP are used by later modules. */
export const APPOINTMENT_SOURCES = ['FRONT_DESK', 'PHONE', 'WHATSAPP', 'AI_RECEPTIONIST', 'ONLINE'] as const;
export type AppointmentSource = (typeof APPOINTMENT_SOURCES)[number];

/** Allowed status changes. COMPLETED, CANCELLED and NO_SHOW are final. */
export const STATUS_TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  SCHEDULED: ['CONFIRMED', 'ARRIVED', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['SCHEDULED', 'ARRIVED', 'CANCELLED', 'NO_SHOW'],
  ARRIVED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

/** Date, time and duration can only change before the patient arrives. */
export const RESCHEDULABLE_STATUSES: readonly AppointmentStatus[] = ['SCHEDULED', 'CONFIRMED'];

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'errors.invalidTime');

export const appointmentSchema = z
  .object({
    branchId: idSchema,
    patientId: idSchema,
    practitionerId: idSchema,
    roomId: optionalIdSchema,
    typeId: optionalIdSchema,
    /** Local date and time in the clinic timezone. */
    date: isoDateSchema,
    startTime: time,
    durationMinutes: z.coerce.number().int().min(5).max(480).multipleOf(5, 'errors.durationStep'),
    reason: optionalText(255),
    notes: optionalText(2000),
    source: z.enum(APPOINTMENT_SOURCES).default('FRONT_DESK'),
  })
  .refine((a) => {
    const [h, m] = a.startTime.split(':').map(Number) as [number, number];
    return h * 60 + m + a.durationMinutes <= 24 * 60;
  }, { message: 'errors.appointmentPastMidnight', path: ['durationMinutes'] });
export type AppointmentInput = z.input<typeof appointmentSchema>;

export const appointmentStatusSchema = z
  .object({
    status: z.enum(APPOINTMENT_STATUSES),
    cancelReason: optionalText(255),
  });
export type AppointmentStatusInput = z.input<typeof appointmentStatusSchema>;

export const MAX_APPOINTMENT_RANGE_DAYS = 62;

export const appointmentListQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    branchId: idSchema.optional(),
    practitionerId: idSchema.optional(),
    patientId: idSchema.optional(),
    includeCancelled: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .refine((q) => Boolean(q.patientId) || Boolean(q.from && q.to), { message: 'errors.invalidDateRange', path: ['from'] })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'errors.invalidDateRange', path: ['to'] });
export type AppointmentListQuery = z.input<typeof appointmentListQuerySchema>;

export interface AppointmentDto {
  id: string;
  branchId: string;
  branchName: string;
  patient: { id: string; fileNumber: string; firstName: string; lastName: string; phone: string | null };
  practitioner: { id: string; firstName: string; lastName: string; color: CalendarColor };
  room: { id: string; name: string } | null;
  type: { id: string; name: string; color: CalendarColor } | null;
  startAt: string;
  endAt: string;
  /** Local date and time (clinic timezone). */
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  status: AppointmentStatus;
  source: AppointmentSource;
  reason: string | null;
  notes: string | null;
  cancelReason: string | null;
  createdAt: string;
}

/** Details of a scheduling conflict, returned with 409 errors.appointmentConflict. */
export type ConflictKind = 'practitioner' | 'room' | 'patient';
