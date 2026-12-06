import { z } from 'zod';
import { idSchema, requiredText } from './common.js';
import { CALENDAR_COLORS, type CalendarColor } from './practitioners.js';

/** Treatment room / dental chair of a branch. */
export const roomSchema = z.object({
  branchId: idSchema,
  name: requiredText(100),
  isActive: z.boolean().default(true),
});
export type RoomInput = z.input<typeof roomSchema>;

export interface RoomDto {
  id: string;
  branchId: string;
  name: string;
  isActive: boolean;
}

export const appointmentTypeSchema = z.object({
  name: requiredText(100),
  durationMinutes: z.coerce.number().int().min(5).max(480).multipleOf(5, 'errors.durationStep'),
  color: z.enum(CALENDAR_COLORS).default('blue'),
  isActive: z.boolean().default(true),
});
export type AppointmentTypeInput = z.input<typeof appointmentTypeSchema>;

export interface AppointmentTypeDto {
  id: string;
  name: string;
  durationMinutes: number;
  color: CalendarColor;
  isActive: boolean;
}
