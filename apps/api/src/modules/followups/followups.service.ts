import { HttpStatus, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  FOLLOW_UP_LOOKBACK_DAYS,
  FOLLOW_UP_PURPOSE,
  localIsoDate,
  type FollowUpRuleDto,
  type FollowUpRunResult,
  type FollowUpTrigger,
  type Paginated,
  type TaskDto,
  type TaskSummaryDto,
  type TaskType,
  type followUpRuleSchema,
  type taskCloseSchema,
  type taskCreateSchema,
  type taskListQuerySchema,
  type taskUpdateSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { endOfLocalDayExclusive, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { MessagingService, contactPhone } from '../communications/messaging.service.js';
import { NotificationsService } from '../communications/notifications.service.js';

type RuleInput = z.output<typeof followUpRuleSchema>;
type RuleRow = Prisma.FollowUpRuleGetPayload<object>;

const DAY_MS = 86_400_000;
/** Candidates examined per rule and pass (the next pass continues). */
const RULE_BATCH = 200;
const TASK_TYPE: Record<FollowUpTrigger, TaskType> = { AFTER_COMPLETED: 'FOLLOW_UP', NO_SHOW: 'NO_SHOW', RECALL: 'RECALL' };

const taskInclude = {
  patient: { select: { firstName: true, lastName: true, fileNumber: true, phone: true, guardianPhone: true } },
  rule: { select: { name: true } },
  assignedTo: { select: { id: true, firstName: true, lastName: true } },
  completedBy: { select: { firstName: true, lastName: true } },
  createdBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.FollowUpTaskInclude;
type TaskRow = Prisma.FollowUpTaskGetPayload<{ include: typeof taskInclude }>;

const fullName = (u: { firstName: string; lastName: string } | null) => (u ? `${u.firstName} ${u.lastName}` : null);
const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

export const taskDto = (t: TaskRow): TaskDto => ({
  id: t.id,
  type: t.type,
  status: t.status,
  title: t.title,
  patientId: t.patientId,
  patientName: t.patient ? `${t.patient.lastName} ${t.patient.firstName}` : null,
  fileNumber: t.patient?.fileNumber ?? null,
  phone: t.phone ?? (t.patient ? contactPhone(t.patient) : null),
  appointmentId: t.appointmentId,
  ruleId: t.ruleId,
  ruleName: t.rule?.name ?? null,
  callLogId: t.callLogId,
  dueAt: t.dueAt.toISOString(),
  assignedTo: t.assignedTo ? { id: t.assignedTo.id, name: `${t.assignedTo.firstName} ${t.assignedTo.lastName}` } : null,
  outcome: t.outcome,
  completedAt: t.completedAt?.toISOString() ?? null,
  completedBy: fullName(t.completedBy),
  createdBy: fullName(t.createdBy),
  automatic: !t.createdById,
  createdAt: t.createdAt.toISOString(),
});

export interface SystemTaskInput {
  type: TaskType;
  title: string;
  patientId?: string | null;
  phone?: string | null;
  appointmentId?: string | null;
  ruleId?: string | null;
  callLogId?: string | null;
  dueAt: Date;
  dedupeKey: string;
}

/**
 * Follow-up automation: rules evaluated on every messaging pass (in-process worker or
 * cron) and the staff task list. Rules never reach further back than
 * FOLLOW_UP_LOOKBACK_DAYS, and each appointment is handled at most once per rule.
 */
@Injectable()
export class FollowUpsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FollowUpsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.messaging.setPassHook((now) => this.run(now));
  }

  onModuleDestroy() {
    this.messaging.setPassHook(null);
  }

  // ── Rules ──

  async listRules(): Promise<FollowUpRuleDto[]> {
    const rules = await this.prisma.followUpRule.findMany({
      orderBy: [{ trigger: 'asc' }, { delayDays: 'asc' }],
      include: { appointmentType: { select: { name: true } }, _count: { select: { messages: true, tasks: true } } },
    });
    return rules.map((r) => ({
      id: r.id,
      name: r.name,
      trigger: r.trigger,
      delayDays: r.delayDays,
      appointmentTypeId: r.appointmentTypeId,
      appointmentTypeName: r.appointmentType?.name ?? null,
      action: r.action,
      isActive: r.isActive,
      stats: { messages: r._count.messages, tasks: r._count.tasks },
      createdAt: r.createdAt.toISOString(),
    }));
  }

  private async assertType(id: string | null) {
    if (id && !(await this.prisma.appointmentType.count({ where: { id } }))) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown appointment type');
  }

  async createRule(auth: AuthContext, input: RuleInput, meta: RequestMeta): Promise<FollowUpRuleDto> {
    await this.assertType(input.appointmentTypeId);
    const row = await this.prisma.followUpRule.create({ data: input });
    await this.audit.log({ action: AuditAction.followUpRuleCreated, actorId: auth.user.id, entityType: 'follow_up_rule', entityId: row.id, meta, metadata: { trigger: row.trigger, action: row.action } });
    return (await this.listRules()).find((r) => r.id === row.id)!;
  }

  async updateRule(auth: AuthContext, id: string, input: RuleInput, meta: RequestMeta): Promise<FollowUpRuleDto> {
    const current = await this.prisma.followUpRule.findUnique({ where: { id } });
    if (!current) throw Errors.notFound('Follow-up rule');
    await this.assertType(input.appointmentTypeId);
    await this.prisma.followUpRule.update({ where: { id }, data: input });
    await this.audit.log({ action: AuditAction.followUpRuleUpdated, actorId: auth.user.id, entityType: 'follow_up_rule', entityId: id, meta, metadata: { isActive: input.isActive } });
    return (await this.listRules()).find((r) => r.id === id)!;
  }

  /** Deleting a rule keeps the messages and tasks it created (their link is cleared). */
  async deleteRule(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    if (!(await this.prisma.followUpRule.findUnique({ where: { id } }))) throw Errors.notFound('Follow-up rule');
    await this.prisma.$transaction(async (tx) => {
      // Messages still waiting for this rule are no longer wanted.
      await tx.message.updateMany({ where: { followUpRuleId: id, status: 'QUEUED' }, data: { status: 'CANCELLED', errorCode: 'obsolete', errorMessage: 'The follow-up rule was deleted.' } });
      await tx.followUpRule.delete({ where: { id } });
      await this.audit.log({ action: AuditAction.followUpRuleDeleted, actorId: auth.user.id, entityType: 'follow_up_rule', entityId: id, meta }, tx);
    });
  }

  // ── Engine ──

  /** One pass over every active rule. Safe to run concurrently (dedupe keys are unique). */
  async run(now = new Date()): Promise<FollowUpRunResult> {
    const result: FollowUpRunResult = { messagesQueued: 0, tasksCreated: 0 };
    const rules = await this.prisma.followUpRule.findMany({ where: { isActive: true } });
    for (const rule of rules) {
      try {
        const r = await this.runRule(rule, now);
        result.messagesQueued += r.messagesQueued;
        result.tasksCreated += r.tasksCreated;
      } catch (e) {
        this.logger.error(`Follow-up rule ${rule.id} failed: ${(e as Error).message}`);
      }
    }
    return result;
  }

  /** Appointments whose follow-up is due now, oldest first. */
  private async candidates(rule: RuleRow, now: Date): Promise<{ id: string; patientId: string; startAt: Date }[]> {
    const delay = rule.delayDays * DAY_MS;
    const windowStart = new Date(Math.max(rule.createdAt.getTime(), now.getTime() - FOLLOW_UP_LOOKBACK_DAYS * DAY_MS));
    const range = { gte: new Date(windowStart.getTime() - delay), lte: new Date(now.getTime() - delay) };
    const select = { id: true, patientId: true, startAt: true } as const;
    const activePatient = { archivedAt: null };

    if (rule.trigger === 'RECALL') {
      const visits = await this.prisma.appointment.findMany({
        where: { status: 'COMPLETED', startAt: range, patient: activePatient },
        select,
        orderBy: { startAt: 'asc' },
        take: RULE_BATCH,
      });
      // Only the last visit counts, and only if nothing was booked or attended since.
      const out = [];
      for (const v of visits) {
        const later = await this.prisma.appointment.count({ where: { patientId: v.patientId, startAt: { gt: v.startAt }, status: { notIn: ['CANCELLED', 'NO_SHOW'] } } });
        if (!later) out.push(v);
      }
      return out;
    }

    const status = rule.trigger === 'NO_SHOW' ? 'NO_SHOW' : 'COMPLETED';
    const rows = await this.prisma.appointment.findMany({
      where: {
        status,
        patient: activePatient,
        ...(rule.appointmentTypeId ? { typeId: rule.appointmentTypeId } : {}),
        OR: [{ statusChangedAt: range }, { statusChangedAt: null, endAt: range }],
      },
      select,
      orderBy: { startAt: 'asc' },
      take: RULE_BATCH,
    });
    if (rule.trigger !== 'NO_SHOW') return rows;
    // A patient who has already booked again needs no "missed appointment" follow-up.
    const out = [];
    for (const a of rows) {
      const rebooked = await this.prisma.appointment.count({ where: { patientId: a.patientId, startAt: { gt: a.startAt }, status: { notIn: ['CANCELLED', 'NO_SHOW'] } } });
      if (!rebooked) out.push(a);
    }
    return out;
  }

  private async runRule(rule: RuleRow, now: Date): Promise<FollowUpRunResult> {
    const result: FollowUpRunResult = { messagesQueued: 0, tasksCreated: 0 };
    const candidates = await this.candidates(rule, now);
    if (!candidates.length) return result;
    const key = (appointmentId: string) => `fu:${rule.id}:${appointmentId}`;
    const keys = candidates.map((c) => key(c.id));
    const [messages, tasks] = await Promise.all([
      this.prisma.message.findMany({ where: { dedupeKey: { in: keys } }, select: { dedupeKey: true } }),
      this.prisma.followUpTask.findMany({ where: { dedupeKey: { in: keys } }, select: { dedupeKey: true } }),
    ]);
    const done = new Set([...messages, ...tasks].map((r) => r.dedupeKey));
    const purpose = FOLLOW_UP_PURPOSE[rule.trigger];

    for (const c of candidates) {
      const dedupeKey = key(c.id);
      if (done.has(dedupeKey)) continue;
      if (rule.action !== 'TASK') {
        const message = await this.messaging.queueFollowUpMessage(c.id, purpose, rule.id, dedupeKey, now);
        if (message) {
          result.messagesQueued++;
          continue;
        }
        if (rule.action === 'WHATSAPP') continue; // not possible for this patient: nothing to do
      }
      const task = await this.createSystemTask({ type: TASK_TYPE[rule.trigger], title: rule.name, patientId: c.patientId, appointmentId: c.id, ruleId: rule.id, dueAt: now, dedupeKey });
      if (task) result.tasksCreated++;
    }
    if (result.messagesQueued) this.messaging.kick();
    return result;
  }

  // ── Tasks ──

  /** Task created by the system (rule, missed call). Returns null if it already exists. */
  async createSystemTask(input: SystemTaskInput): Promise<TaskDto | null> {
    try {
      const row = await this.prisma.followUpTask.create({
        data: {
          type: input.type,
          title: input.title.slice(0, 200),
          patientId: input.patientId ?? null,
          phone: input.phone ?? null,
          appointmentId: input.appointmentId ?? null,
          ruleId: input.ruleId ?? null,
          callLogId: input.callLogId ?? null,
          dueAt: input.dueAt,
          dedupeKey: input.dedupeKey,
        },
        include: taskInclude,
      });
      return taskDto(row);
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  private listWhere(auth: AuthContext, q: z.output<typeof taskListQuerySchema>, now: Date): Prisma.FollowUpTaskWhereInput {
    const today = localIsoDate(now, DEFAULT_TIMEZONE);
    const where: Prisma.FollowUpTaskWhereInput = {
      ...(q.status !== 'all' ? { status: q.status } : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(q.assignee === 'me' ? { assignedToId: auth.user.id } : q.assignee === 'unassigned' ? { assignedToId: null } : {}),
      ...(q.due === 'overdue' ? { dueAt: { lt: startOfLocalDay(today, DEFAULT_TIMEZONE) } } : {}),
      ...(q.due === 'today' ? { dueAt: { gte: startOfLocalDay(today, DEFAULT_TIMEZONE), lt: endOfLocalDayExclusive(today, DEFAULT_TIMEZONE) } } : {}),
    };
    if (q.search) {
      const s = q.search;
      where.OR = [
        { title: { contains: s } },
        { phone: { contains: s.replace(/\s/g, '') } },
        { patient: { OR: [{ lastName: { contains: s } }, { firstName: { contains: s } }, { fileNumber: { contains: s } }] } },
      ];
    }
    return where;
  }

  async list(auth: AuthContext, q: z.output<typeof taskListQuerySchema>): Promise<Paginated<TaskDto>> {
    const where = this.listWhere(auth, q, new Date());
    const [rows, total] = await Promise.all([
      this.prisma.followUpTask.findMany({
        where,
        include: taskInclude,
        orderBy: q.status === 'OPEN' ? [{ dueAt: 'asc' }, { createdAt: 'asc' }] : [{ createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.followUpTask.count({ where }),
    ]);
    return { items: rows.map(taskDto), total, page: q.page, pageSize: q.pageSize };
  }

  async summary(auth: AuthContext, now = new Date()): Promise<TaskSummaryDto> {
    const today = localIsoDate(now, DEFAULT_TIMEZONE);
    const start = startOfLocalDay(today, DEFAULT_TIMEZONE);
    const end = endOfLocalDayExclusive(today, DEFAULT_TIMEZONE);
    const [open, overdue, dueToday, mine] = await Promise.all([
      this.prisma.followUpTask.count({ where: { status: 'OPEN' } }),
      this.prisma.followUpTask.count({ where: { status: 'OPEN', dueAt: { lt: start } } }),
      this.prisma.followUpTask.count({ where: { status: 'OPEN', dueAt: { gte: start, lt: end } } }),
      this.prisma.followUpTask.count({ where: { status: 'OPEN', assignedToId: auth.user.id } }),
    ]);
    return { open, overdue, dueToday, mine };
  }

  async byId(id: string): Promise<TaskDto> {
    const row = await this.prisma.followUpTask.findUnique({ where: { id }, include: taskInclude });
    if (!row) throw Errors.notFound('Task');
    return taskDto(row);
  }

  /** Active staff members a task can be assigned to (names only). */
  async assignees(): Promise<{ id: string; name: string }[]> {
    const users = await this.prisma.user.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] });
    return users.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}` }));
  }

  private async assertAssignee(id: string | null) {
    if (id && !(await this.prisma.user.count({ where: { id, isActive: true, deletedAt: null } }))) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown user');
  }

  private async notifyAssignee(task: TaskDto, actorId: string) {
    if (!task.assignedTo || task.assignedTo.id === actorId) return;
    await this.notifications.notifyUser(task.assignedTo.id, 'TASK_ASSIGNED', { title: task.title, name: task.patientName ?? task.phone ?? '' }, `/follow-ups?task=${task.id}`);
  }

  async create(auth: AuthContext, input: z.output<typeof taskCreateSchema>, meta: RequestMeta): Promise<TaskDto> {
    if (input.patientId && !(await this.prisma.patient.count({ where: { id: input.patientId } }))) throw Errors.notFound('Patient');
    if (input.appointmentId && !(await this.prisma.appointment.count({ where: { id: input.appointmentId, ...(input.patientId ? { patientId: input.patientId } : {}) } }))) {
      throw Errors.notFound('Appointment');
    }
    await this.assertAssignee(input.assignedToId);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.followUpTask.create({
        data: {
          type: input.type,
          title: input.title,
          patientId: input.patientId,
          phone: input.patientId ? null : (input.phone ?? null),
          appointmentId: input.appointmentId,
          dueAt: new Date(input.dueAt),
          assignedToId: input.assignedToId,
          createdById: auth.user.id,
        },
        include: taskInclude,
      });
      await this.audit.log({ action: AuditAction.taskCreated, actorId: auth.user.id, entityType: 'task', entityId: created.id, meta, metadata: { type: created.type } }, tx);
      return created;
    });
    const dto = taskDto(row);
    await this.notifyAssignee(dto, auth.user.id);
    return dto;
  }

  async update(auth: AuthContext, id: string, input: z.output<typeof taskUpdateSchema>, meta: RequestMeta): Promise<TaskDto> {
    const current = await this.prisma.followUpTask.findUnique({ where: { id } });
    if (!current) throw Errors.notFound('Task');
    if (current.status !== 'OPEN') throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.taskClosed, 'The task is closed');
    await this.assertAssignee(input.assignedToId);
    const row = await this.prisma.followUpTask.update({ where: { id }, data: { title: input.title, dueAt: new Date(input.dueAt), assignedToId: input.assignedToId }, include: taskInclude });
    await this.audit.log({ action: AuditAction.taskUpdated, actorId: auth.user.id, entityType: 'task', entityId: id, meta });
    const dto = taskDto(row);
    if (input.assignedToId !== current.assignedToId) await this.notifyAssignee(dto, auth.user.id);
    return dto;
  }

  async close(auth: AuthContext, id: string, input: z.output<typeof taskCloseSchema>, meta: RequestMeta): Promise<TaskDto> {
    const now = new Date();
    const row = await this.prisma.$transaction(async (tx) => {
      // Conditional update: two people closing the same task cannot both succeed.
      const res = await tx.followUpTask.updateMany({
        where: { id, status: 'OPEN' },
        data: { status: input.status, outcome: input.outcome, completedAt: now, completedById: auth.user.id },
      });
      if (!res.count) {
        if (!(await tx.followUpTask.count({ where: { id } }))) throw Errors.notFound('Task');
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.taskClosed, 'The task is already closed');
      }
      await this.audit.log({ action: AuditAction.taskClosed, actorId: auth.user.id, entityType: 'task', entityId: id, meta, metadata: { status: input.status } }, tx);
      return tx.followUpTask.findUniqueOrThrow({ where: { id }, include: taskInclude });
    });
    return taskDto(row);
  }
}
