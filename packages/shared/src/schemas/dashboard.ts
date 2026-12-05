import { z } from 'zod';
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
  setupChecklist: { key: string; done: boolean }[];
  modules: DashboardModuleStatus[];
}
