import { Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import { DEFAULT_TIMEZONE, ERROR_CODES, type DashboardModuleStatus, type DashboardSummary, type dashboardQuerySchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext } from '../../common/request-context.js';
import { eachIsoDate, endOfLocalDayExclusive, localIsoDate, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { appointmentInclude, toAppointmentDto } from '../appointments/appointments.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { branchWhere, cents, dbDate } from '../finance/finance.util.js';

type Query = z.output<typeof dashboardQuerySchema>;
const MAX_RANGE_DAYS = 366;

/**
 * Modules that will contribute dashboard figures. They are reported as unavailable
 * until they are implemented, so the dashboard never displays invented numbers.
 */
const MODULES: DashboardModuleStatus[] = [
  { module: 'patients', available: true, phase: 2 },
  { module: 'appointments', available: true, phase: 2 },
  { module: 'whatsapp', available: true, phase: 3 },
  { module: 'aiReceptionist', available: true, phase: 4 },
  { module: 'followUps', available: true, phase: 5 },
  { module: 'telephony', available: true, phase: 5 },
  { module: 'marketing', available: true, phase: 5 },
  { module: 'finance', available: true, phase: 6 },
  { module: 'analytics', available: true, phase: 6 },
];

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly branches: BranchesService,
    private readonly reports: ReportsService,
  ) {}

  async summary(auth: AuthContext, q: Query): Promise<DashboardSummary> {
    const days = eachIsoDate(q.from, q.to);
    if (days.length > MAX_RANGE_DAYS) throw Errors.badRequest(ERROR_CODES.validation, 'Date range too large');
    const tz = DEFAULT_TIMEZONE;
    const from = startOfLocalDay(q.from, tz);
    const to = endOfLocalDayExclusive(q.to, tz);

    const branchScope = this.branches.scope(auth);
    if (q.branchId) {
      const ok = await this.prisma.branch.count({ where: { AND: [{ id: q.branchId, deletedAt: null }, branchScope] } });
      if (!ok) throw Errors.forbidden('Branch outside your scope');
    }
    const userBranchFilter: Prisma.UserWhereInput = q.branchId
      ? { OR: [{ allBranches: true }, { branches: { some: { branchId: q.branchId } } }] }
      : {};

    const loginWhere = (action: string): Prisma.AuditLogWhereInput => ({ action, createdAt: { gte: from, lt: to } });

    const [activeUsers, inactiveUsers, branches, logins, failedLogins, loginRows, settings, activeSessions] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null, isActive: true, ...userBranchFilter } }),
      this.prisma.user.count({ where: { deletedAt: null, isActive: false, ...userBranchFilter } }),
      this.prisma.branch.count({ where: { AND: [{ deletedAt: null, isActive: true }, branchScope] } }),
      this.prisma.auditLog.count({ where: loginWhere(AuditAction.loginSuccess) }),
      this.prisma.auditLog.count({ where: loginWhere(AuditAction.loginFailed) }),
      this.prisma.auditLog.findMany({
        where: { action: { in: [AuditAction.loginSuccess, AuditAction.loginFailed] }, createdAt: { gte: from, lt: to } },
        select: { action: true, createdAt: true },
        take: 50_000,
      }),
      this.prisma.clinicSettings.findUnique({ where: { id: 1 } }),
      this.sessions.countActive(),
    ]);

    const perDay = new Map(days.map((d) => [d, { date: d, success: 0, failed: 0 }]));
    for (const row of loginRows) {
      const bucket = perDay.get(localIsoDate(row.createdAt, tz));
      if (!bucket) continue;
      if (row.action === AuditAction.loginSuccess) bucket.success++;
      else bucket.failed++;
    }

    let recentActivity: DashboardSummary['recentActivity'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('audit.view')) {
      const rows = await this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { actor: { select: { firstName: true, lastName: true } } },
      });
      recentActivity = rows.map((r) => ({
        id: r.id,
        action: r.action,
        actorName: r.actor ? `${r.actor.firstName} ${r.actor.lastName}` : null,
        createdAt: r.createdAt.toISOString(),
      }));
    }

    const patients =
      auth.isSuperAdmin || auth.permissions.has('patients.view')
        ? {
            active: await this.prisma.patient.count({ where: { archivedAt: null } }),
            newInRange: await this.prisma.patient.count({ where: { createdAt: { gte: from, lt: to } } }),
          }
        : null;

    let appointments: DashboardSummary['appointments'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('appointments.view')) {
      const scope: Prisma.AppointmentWhereInput = q.branchId
        ? { branchId: q.branchId }
        : auth.isSuperAdmin || auth.user.allBranches
          ? {}
          : { branchId: { in: auth.branchIds } };
      const now = new Date();
      const today = localIsoDate(now, tz);
      const todayRange = { gte: startOfLocalDay(today, tz), lt: endOfLocalDayExclusive(today, tz) };
      const active = { not: 'CANCELLED' as const };
      const [todayCount, remaining, rangeRows, agendaRows] = await Promise.all([
        this.prisma.appointment.count({ where: { ...scope, startAt: todayRange, status: active } }),
        this.prisma.appointment.count({ where: { ...scope, startAt: todayRange, status: { in: ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS'] } } }),
        this.prisma.appointment.findMany({
          where: { ...scope, startAt: { gte: from, lt: to } },
          select: { startAt: true, status: true },
          take: 50_000,
        }),
        this.prisma.appointment.findMany({
          where: { ...scope, startAt: todayRange, endAt: { gt: now }, status: { in: ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS'] } },
          include: appointmentInclude,
          orderBy: { startAt: 'asc' },
          take: 6,
        }),
      ]);
      const apptDays = new Map(days.map((d) => [d, { date: d, booked: 0, completed: 0 }]));
      let completed = 0;
      let noShows = 0;
      let cancelled = 0;
      for (const r of rangeRows) {
        if (r.status === 'CANCELLED') {
          cancelled++;
          continue;
        }
        const bucket = apptDays.get(localIsoDate(r.startAt, tz));
        if (bucket) bucket.booked++;
        if (r.status === 'COMPLETED') {
          completed++;
          if (bucket) bucket.completed++;
        }
        if (r.status === 'NO_SHOW') noShows++;
      }
      appointments = {
        today: todayCount,
        todayRemaining: remaining,
        inRange: rangeRows.length - cancelled,
        completed,
        noShows,
        cancelled,
        perDay: [...apptDays.values()],
        agenda: agendaRows.map(toAppointmentDto),
      };
    }

    let messaging: DashboardSummary['messaging'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('communications.view')) {
      // WhatsApp traffic in the range (counts only, no content).
      const [config, outbound, received] = await Promise.all([
        this.prisma.whatsappConfig.findUnique({ where: { id: 1 }, select: { enabled: true } }),
        this.prisma.message.groupBy({
          by: ['status'],
          where: { channel: 'WHATSAPP', direction: 'OUTBOUND', createdAt: { gte: from, lt: to } },
          _count: { _all: true },
        }),
        this.prisma.message.count({ where: { channel: 'WHATSAPP', direction: 'INBOUND', createdAt: { gte: from, lt: to } } }),
      ]);
      const by = (st: string) => outbound.find((r) => r.status === st)?._count._all ?? 0;
      messaging = {
        enabled: Boolean(config?.enabled),
        sent: by('SENT') + by('DELIVERED') + by('READ'),
        delivered: by('DELIVERED') + by('READ'),
        read: by('READ'),
        failed: by('FAILED'),
        received,
      };
    }

    let ai: DashboardSummary['ai'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('ai.view')) {
      // AI receptionist activity in the range (counts only).
      const inRange = { gte: from, lt: to };
      const [config, conversations, replies, booked, handedOff] = await Promise.all([
        this.prisma.aiConfig.findUnique({ where: { id: 1 }, select: { enabled: true } }),
        this.prisma.aiConversation.count({ where: { channel: 'WHATSAPP', createdAt: inRange } }),
        this.prisma.aiMessage.count({ where: { role: 'ASSISTANT', toolCalls: { equals: Prisma.DbNull }, createdAt: inRange, conversation: { channel: 'WHATSAPP' } } }),
        // WhatsApp bookings only: console tests are made under a staff account.
        this.prisma.appointment.count({ where: { source: 'AI_RECEPTIONIST', createdById: null, createdAt: inRange } }),
        this.prisma.aiConversation.count({ where: { channel: 'WHATSAPP', status: 'HANDED_OFF', lastActivityAt: inRange } }),
      ]);
      ai = { enabled: Boolean(config?.enabled), conversations, replies, booked, handedOff };
    }

    let followUps: DashboardSummary['followUps'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('followups.view')) {
      const today = localIsoDate(new Date(), tz);
      const start = startOfLocalDay(today, tz);
      const [open, overdue, dueToday] = await Promise.all([
        this.prisma.followUpTask.count({ where: { status: 'OPEN' } }),
        this.prisma.followUpTask.count({ where: { status: 'OPEN', dueAt: { lt: start } } }),
        this.prisma.followUpTask.count({ where: { status: 'OPEN', dueAt: { gte: start, lt: endOfLocalDayExclusive(today, tz) } } }),
      ]);
      followUps = { open, overdue, dueToday };
    }

    let calls: DashboardSummary['calls'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('calls.view')) {
      const startedAt = { gte: from, lt: to };
      const [inbound, outbound, missed, awaitingCallback] = await Promise.all([
        this.prisma.callLog.count({ where: { startedAt, direction: 'INBOUND' } }),
        this.prisma.callLog.count({ where: { startedAt, direction: 'OUTBOUND' } }),
        this.prisma.callLog.count({ where: { startedAt, direction: 'INBOUND', status: { not: 'ANSWERED' } } }),
        this.prisma.followUpTask.count({ where: { status: 'OPEN', type: 'CALL_BACK' } }),
      ]);
      calls = { inbound, outbound, missed, awaitingCallback };
    }

    let marketing: DashboardSummary['marketing'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('marketing.view')) {
      const inRange = { gte: from, lt: to };
      const [campaigns, rows, optOuts] = await Promise.all([
        this.prisma.campaign.count({ where: { startedAt: inRange } }),
        this.prisma.message.groupBy({ by: ['status'], where: { purpose: 'MARKETING', direction: 'OUTBOUND', createdAt: inRange }, _count: { _all: true } }),
        this.prisma.auditLog.count({ where: { action: AuditAction.marketingOptedOut, createdAt: inRange } }),
      ]);
      const by = (st: string) => rows.find((r) => r.status === st)?._count._all ?? 0;
      marketing = { campaigns, sent: by('SENT') + by('DELIVERED') + by('READ'), delivered: by('DELIVERED') + by('READ'), read: by('READ'), optOuts };
    }

    let finance: DashboardSummary['finance'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('reports.finance')) {
      const scope = branchWhere(auth, q.branchId);
      const today = localIsoDate(new Date(), tz);
      const monthStart = startOfLocalDay(`${today.slice(0, 7)}-01`, tz);
      const paidSum = async (gte: Date, lt: Date) =>
        cents((await this.prisma.payment.aggregate({ where: { ...scope, voidedAt: null, paidAt: { gte, lt } }, _sum: { amount: true } }))._sum.amount);
      const [collectedToday, collectedMonth, collected, invoiced, expenses, outstanding] = await Promise.all([
        paidSum(startOfLocalDay(today, tz), endOfLocalDayExclusive(today, tz)),
        paidSum(monthStart, endOfLocalDayExclusive(today, tz)),
        paidSum(from, to),
        this.prisma.invoice.aggregate({ where: { ...scope, status: 'ISSUED', issueDate: { gte: dbDate(q.from), lte: dbDate(q.to) } }, _sum: { total: true } }),
        this.prisma.expense.aggregate({ where: { ...scope, deletedAt: null, expenseDate: { gte: dbDate(q.from), lte: dbDate(q.to) } }, _sum: { amount: true } }),
        this.prisma.invoice.aggregate({
          where: { ...scope, status: 'ISSUED', paidAmount: { lt: this.prisma.invoice.fields.total } },
          _sum: { total: true, paidAmount: true },
          _count: { _all: true },
        }),
      ]);
      finance = {
        collectedToday,
        collectedMonth,
        collected,
        invoiced: cents(invoiced._sum.total),
        expenses: cents(expenses._sum.amount),
        outstanding: cents(outstanding._sum.total) - cents(outstanding._sum.paidAmount),
        outstandingInvoices: outstanding._count._all,
      };
    }

    let doctors: DashboardSummary['doctors'] = null;
    if (auth.isSuperAdmin || auth.permissions.has('reports.activity')) {
      const range = await this.reports.range(auth, { from: q.from, to: q.to, branchId: q.branchId, granularity: 'day' });
      const rows = await this.reports.doctors(auth, range, auth.isSuperAdmin || auth.permissions.has('reports.finance'));
      doctors = rows.slice(0, 5).map((d) => ({ practitionerId: d.practitionerId, name: d.name, completed: d.completed, noShows: d.noShows, collected: d.collected }));
    }

    return {
      patients,
      appointments,
      messaging,
      ai,
      followUps,
      calls,
      marketing,
      finance,
      doctors,
      range: { from: q.from, to: q.to, branchId: q.branchId ?? null },
      system: { activeUsers, inactiveUsers, branches, activeSessions, logins, failedLogins },
      loginActivity: [...perDay.values()],
      recentActivity,
      setupChecklist: [
        { key: 'clinicProfile', done: Boolean(settings?.phone && settings.address && settings.wilayaCode) },
        { key: 'taxIdentifiers', done: Boolean(settings?.nif && settings.rc) },
        { key: 'teamMembers', done: activeUsers + inactiveUsers > 1 },
      ],
      modules: MODULES,
    };
  }
}
