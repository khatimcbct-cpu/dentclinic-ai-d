import { z } from 'zod';
import type { AppointmentDto } from './appointments.js';
import { idSchema, isoDateSchema } from './common.js';

export const dashboardQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    branchId: idSchema.optional(),
  })
  .refine((v) => v.from <= v.to, { message: 'errors.invalidDateRange', path: ['to'] });
export type DashboardQuery = z.input<typeof dashboardQuerySchema>;

/**
 * A module-provided dashboard section. Modules that are not installed yet
 * report `available: false` so the UI can say so instead of showing invented figures.
 */
export interface DashboardModuleStatus {
  module: string;
  available: boolean;
  phase: number;
}

export interface DashboardSummary {
  range: { from: string; to: string; branchId: string | null };
  system: {
    activeUsers: number;
    inactiveUsers: number;
    branches: number;
    activeSessions: number;
    logins: number;
    failedLogins: number;
  };
  loginActivity: { date: string; success: number; failed: number }[];
  /** null when the user lacks `audit.view`. */
  recentActivity: { id: string; action: string; actorName: string | null; createdAt: string }[] | null;
  /** null when the user lacks `patients.view`. */
  patients: { active: number; newInRange: number } | null;
  /** null when the user lacks `appointments.view`. Scoped to the user's branches (or the selected one). */
  appointments: {
    today: number;
    todayRemaining: number;
    inRange: number;
    completed: number;
    noShows: number;
    cancelled: number;
    perDay: { date: string; booked: number; completed: number }[];
    /** Next appointments of the day (not yet completed). */
    agenda: AppointmentDto[];
  } | null;
  /** null when the user lacks `communications.view`. WhatsApp messages in the period (all branches). */
  messaging: { enabled: boolean; sent: number; delivered: number; read: number; failed: number; received: number } | null;
  /** null when the user lacks `ai.view`. AI receptionist activity in the period. */
  ai: { enabled: boolean; conversations: number; replies: number; booked: number; handedOff: number } | null;
  /** null when the user lacks `followups.view`. Tasks currently open (not limited to the period). */
  followUps: { open: number; overdue: number; dueToday: number } | null;
  /** null when the user lacks `calls.view`. Calls in the period. */
  calls: { inbound: number; outbound: number; missed: number; awaitingCallback: number } | null;
  /** null when the user lacks `marketing.view`. Campaign messages sent in the period. */
  marketing: { campaigns: number; sent: number; delivered: number; read: number; optOuts: number } | null;
  /**
   * null when the user lacks `reports.finance`. Amounts in centimes, scoped to the user's branches
   * (or the selected one). `outstanding` is as of now; the other figures cover the period.
   */
  finance: {
    collectedToday: number;
    collectedMonth: number;
    collected: number;
    invoiced: number;
    expenses: number;
    outstanding: number;
    outstandingInvoices: number;
  } | null;
  /** null when the user lacks `reports.activity`. Best practitioners of the period by completed visits. */
  doctors: { practitionerId: string; name: string; completed: number; noShows: number; collected: number | null }[] | null;
  setupChecklist: { key: string; done: boolean }[];
  modules: DashboardModuleStatus[];
}
