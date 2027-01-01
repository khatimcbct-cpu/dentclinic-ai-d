import { z } from 'zod';
import { idSchema, optionalText, paginationQuerySchema, requiredText } from './common.js';
import { optionalIdSchema } from './patients.js';

/** What starts an automatic follow-up. */
export const FOLLOW_UP_TRIGGERS = ['AFTER_COMPLETED', 'NO_SHOW', 'RECALL'] as const;
export type FollowUpTrigger = (typeof FOLLOW_UP_TRIGGERS)[number];

/** WHATSAPP_OR_TASK: a WhatsApp template when possible, otherwise a task for the staff. */
export const FOLLOW_UP_ACTIONS = ['WHATSAPP', 'TASK', 'WHATSAPP_OR_TASK'] as const;
export type FollowUpAction = (typeof FOLLOW_UP_ACTIONS)[number];

/** The message purpose (template) used by each trigger. */
export const FOLLOW_UP_PURPOSE = { AFTER_COMPLETED: 'FOLLOW_UP', NO_SHOW: 'NO_SHOW', RECALL: 'RECALL' } as const satisfies Record<FollowUpTrigger, string>;

/** Delay limits in days, per trigger (a recall is counted from the last visit). */
export const FOLLOW_UP_DELAY_LIMITS: Record<FollowUpTrigger, { min: number; max: number }> = {
  AFTER_COMPLETED: { min: 1, max: 365 },
  NO_SHOW: { min: 0, max: 60 },
  RECALL: { min: 30, max: 1095 },
};

/**
 * Candidates older than this are ignored: a rule never reaches back further, so creating
 * or re-enabling a rule does not flood patients with messages about old appointments.
 */
export const FOLLOW_UP_LOOKBACK_DAYS = 7;

export const followUpRuleSchema = z
  .object({
    name: requiredText(120),
    trigger: z.enum(FOLLOW_UP_TRIGGERS),
    delayDays: z.coerce.number().int(),
    /** AFTER_COMPLETED only: restrict to one appointment type. */
    appointmentTypeId: optionalIdSchema,
    action: z.enum(FOLLOW_UP_ACTIONS),
    isActive: z.boolean().default(true),
  })
  .refine((r) => r.delayDays >= FOLLOW_UP_DELAY_LIMITS[r.trigger].min && r.delayDays <= FOLLOW_UP_DELAY_LIMITS[r.trigger].max, {
    message: 'errors.followUpDelayRange',
    path: ['delayDays'],
  })
  .refine((r) => r.trigger === 'AFTER_COMPLETED' || !r.appointmentTypeId, { message: 'errors.invalidValue', path: ['appointmentTypeId'] });
export type FollowUpRuleInput = z.input<typeof followUpRuleSchema>;

export interface FollowUpRuleDto {
  id: string;
  name: string;
  trigger: FollowUpTrigger;
  delayDays: number;
  appointmentTypeId: string | null;
  appointmentTypeName: string | null;
  action: FollowUpAction;
  isActive: boolean;
  /** Messages and tasks created by the rule. */
  stats: { messages: number; tasks: number };
  createdAt: string;
}

export const TASK_TYPES = ['CALL_BACK', 'FOLLOW_UP', 'RECALL', 'NO_SHOW', 'OTHER'] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const TASK_STATUSES = ['OPEN', 'DONE', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

const dateTimeSchema = z.iso.datetime({ offset: true });
const e164 = z.string().trim().regex(/^\+\d{8,15}$/, 'errors.invalidPhone');

export const taskCreateSchema = z
  .object({
    type: z.enum(TASK_TYPES).default('OTHER'),
    /** Administrative wording only (e.g. "Call back to reschedule"); no clinical details. */
    title: requiredText(200),
    patientId: optionalIdSchema,
    /** For a person with no patient record. */
    phone: z.preprocess((v) => (v === '' ? undefined : v), e164.optional()),
    appointmentId: optionalIdSchema,
    dueAt: dateTimeSchema,
    assignedToId: optionalIdSchema,
  })
  .refine((t) => Boolean(t.patientId || t.phone), { message: 'errors.taskSubjectRequired', path: ['patientId'] });
export type TaskCreateInput = z.input<typeof taskCreateSchema>;

export const taskUpdateSchema = z.object({
  title: requiredText(200),
  dueAt: dateTimeSchema,
  assignedToId: optionalIdSchema,
});
export type TaskUpdateInput = z.input<typeof taskUpdateSchema>;

export const taskCloseSchema = z.object({
  status: z.enum(['DONE', 'CANCELLED']),
  outcome: optionalText(500),
});
export type TaskCloseInput = z.input<typeof taskCloseSchema>;

export const taskListQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...TASK_STATUSES, 'all']).default('OPEN'),
  assignee: z.enum(['all', 'me', 'unassigned']).default('all'),
  due: z.enum(['all', 'overdue', 'today']).default('all'),
  type: z.enum(TASK_TYPES).optional(),
  patientId: idSchema.optional(),
});
export type TaskListQuery = z.input<typeof taskListQuerySchema>;

export interface TaskDto {
  id: string;
  type: TaskType;
  status: TaskStatus;
  title: string;
  patientId: string | null;
  patientName: string | null;
  fileNumber: string | null;
  /** Number to call: the task's own, else the patient's contact number. */
  phone: string | null;
  appointmentId: string | null;
  ruleId: string | null;
  ruleName: string | null;
  callLogId: string | null;
  dueAt: string;
  assignedTo: { id: string; name: string } | null;
  outcome: string | null;
  completedAt: string | null;
  completedBy: string | null;
  createdBy: string | null;
  /** Created by a rule or a missed call rather than a person. */
  automatic: boolean;
  createdAt: string;
}

export interface TaskSummaryDto {
  open: number;
  overdue: number;
  dueToday: number;
  mine: number;
}

/** Result of one automatic follow-up pass. */
export interface FollowUpRunResult {
  messagesQueued: number;
  tasksCreated: number;
}
