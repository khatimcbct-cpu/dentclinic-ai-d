import { Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  AGING_BUCKETS,
  CAMPAIGN_ATTRIBUTION_DAYS,
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  REPORT_MAX_DAYS,
  eachIsoDate,
  localIsoDate,
  type ActivityReport,
  type PermissionKey,
  type AgingBucket,
  type AiReport,
  type DoctorReportRow,
  type FinanceReport,
  type MarketingReport,
  type ReportDto,
  type ReportGranularity,
  type TelephonyReport,
  type reportQuerySchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext } from '../../common/request-context.js';
import { endOfLocalDayExclusive, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction } from '../audit/audit.service.js';
import { branchWhere, cents, dbDate, isoFromDbDate } from '../finance/finance.util.js';

export type ReportQuery = z.output<typeof reportQuerySchema>;

/** Rows examined per query; a clinic stays far below this in a year. */
const ROW_CAP = 200_000;
const DAY_MS = 86_400_000;

export interface Range {
  from: Date;
  to: Date;
  fromIso: string;
  toIso: string;
  branchId: string | null;
  granularity: ReportGranularity;
  periods: string[];
  period: (d: Date) => string;
  periodOfIso: (iso: string) => string;
}

const rate = (num: number, den: number): number | null => (den > 0 ? num / den : null);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Aging bucket of an outstanding invoice, by days since its issue date. */
export function agingBucket(issueIso: string, todayIso: string): AgingBucket {
  const days = Math.round((Date.parse(todayIso) - Date.parse(issueIso)) / DAY_MS);
  if (days <= 30) return 'd0_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90_plus';
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  can(auth: AuthContext, permission: PermissionKey): boolean {
    return auth.isSuperAdmin || auth.permissions.has(permission);
  }

  async range(auth: AuthContext, q: ReportQuery): Promise<Range> {
    const tz = DEFAULT_TIMEZONE;
    const days = eachIsoDate(q.from, q.to);
    if (days.length > REPORT_MAX_DAYS) throw Errors.badRequest(ERROR_CODES.validation, 'Date range too large');
    if (q.branchId) {
      if (!(auth.isSuperAdmin || auth.user.allBranches || auth.branchIds.includes(q.branchId))) throw Errors.forbidden('Branch outside your scope');
      const ok = await this.prisma.branch.count({ where: { id: q.branchId, deletedAt: null } });
      if (!ok) throw Errors.notFound('Branch');
    }
    const monthly = q.granularity === 'month';
    const periods = monthly ? [...new Set(days.map((d) => d.slice(0, 7)))] : days;
    return {
      from: startOfLocalDay(q.from, tz),
      to: endOfLocalDayExclusive(q.to, tz),
      fromIso: q.from,
      toIso: q.to,
      branchId: q.branchId ?? null,
      granularity: q.granularity,
      periods,
      period: (d) => (monthly ? localIsoDate(d, tz).slice(0, 7) : localIsoDate(d, tz)),
      periodOfIso: (iso) => (monthly ? iso.slice(0, 7) : iso),
    };
  }

  async report(auth: AuthContext, q: ReportQuery): Promise<ReportDto> {
    const r = await this.range(auth, q);
    const activityAllowed = this.can(auth, 'reports.activity');
    const financeAllowed = this.can(auth, 'reports.finance');
    const [activity, doctors, finance, marketing, telephony, ai] = await Promise.all([
      activityAllowed ? this.activity(auth, r) : null,
      activityAllowed ? this.doctors(auth, r, financeAllowed) : null,
      financeAllowed ? this.finance(auth, r) : null,
      this.can(auth, 'marketing.view') ? this.marketing(r) : null,
      activityAllowed ? this.telephony(r) : null,
      activityAllowed ? this.ai(r) : null,
    ]);
    return { range: { from: r.fromIso, to: r.toIso, branchId: r.branchId, granularity: r.granularity }, activity, doctors, finance, marketing, telephony, ai };
  }

  private appointmentScope(auth: AuthContext, r: Range): Prisma.AppointmentWhereInput {
    return branchWhere(auth, r.branchId);
  }

  private appointmentsInRange(auth: AuthContext, r: Range) {
    return this.prisma.appointment.findMany({
      where: { ...this.appointmentScope(auth, r), startAt: { gte: r.from, lt: r.to } },
      select: { startAt: true, status: true, source: true, patientId: true, practitionerId: true },
      take: ROW_CAP,
    });
  }

  async activity(auth: AuthContext, r: Range): Promise<ActivityReport> {
    const patientScope: Prisma.PatientWhereInput = r.branchId ? { primaryBranchId: r.branchId } : {};
    const [appts, newPatients] = await Promise.all([
      this.appointmentsInRange(auth, r),
      this.prisma.patient.findMany({ where: { ...patientScope, createdAt: { gte: r.from, lt: r.to } }, select: { createdAt: true }, take: ROW_CAP }),
    ]);
    const series = new Map(r.periods.map((p) => [p, { period: p, booked: 0, completed: 0, cancelled: 0, noShow: 0 }]));
    const bySource = new Map<string, number>();
    const seen = new Set<string>();
    let booked = 0;
    let completed = 0;
    let cancelled = 0;
    let noShow = 0;
    for (const a of appts) {
      const b = series.get(r.period(a.startAt));
      if (a.status === 'CANCELLED') {
        cancelled++;
        if (b) b.cancelled++;
        continue;
      }
      booked++;
      if (b) b.booked++;
      bySource.set(a.source, (bySource.get(a.source) ?? 0) + 1);
      if (a.status === 'COMPLETED') {
        completed++;
        if (b) b.completed++;
        seen.add(a.patientId);
      } else if (a.status === 'NO_SHOW') {
        noShow++;
        if (b) b.noShow++;
      }
    }
    // Returning patients: seen in the range and already seen (completed visit) before it.
    let returning = 0;
    const ids = [...seen];
    for (let i = 0; i < ids.length; i += 5000) {
      const chunk = ids.slice(i, i + 5000);
      const before = await this.prisma.appointment.findMany({
        where: { patientId: { in: chunk }, status: 'COMPLETED', startAt: { lt: r.from } },
        select: { patientId: true },
        distinct: ['patientId'],
      });
      returning += before.length;
    }
    const patientSeries = new Map(r.periods.map((p) => [p, { period: p, newPatients: 0 }]));
    for (const p of newPatients) {
      const b = patientSeries.get(r.period(p.createdAt));
      if (b) b.newPatients++;
    }
    return {
      appointments: {
        series: [...series.values()],
        booked,
        completed,
        cancelled,
        noShow,
        noShowRate: rate(noShow, completed + noShow),
        bySource: [...bySource.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
      },
      patients: {
        series: [...patientSeries.values()],
        newPatients: newPatients.length,
        seen: seen.size,
        firstVisits: seen.size - returning,
        returning,
      },
    };
  }

  async doctors(auth: AuthContext, r: Range, withMoney: boolean): Promise<DoctorReportRow[]> {
    const appts = await this.appointmentsInRange(auth, r);
    const rows = new Map<string, { appointments: number; completed: number; noShows: number; patients: Set<string>; invoiced: number; collected: number }>();
    const row = (id: string) => {
      let v = rows.get(id);
      if (!v) rows.set(id, (v = { appointments: 0, completed: 0, noShows: 0, patients: new Set(), invoiced: 0, collected: 0 }));
      return v;
    };
    for (const a of appts) {
      if (a.status === 'CANCELLED') continue;
      const v = row(a.practitionerId);
      v.appointments++;
      if (a.status === 'COMPLETED') {
        v.completed++;
        v.patients.add(a.patientId);
      }
      if (a.status === 'NO_SHOW') v.noShows++;
    }
    if (withMoney) {
      const scope = branchWhere(auth, r.branchId);
      const [invoices, payments] = await Promise.all([
        this.prisma.invoice.groupBy({
          by: ['practitionerId'],
          where: { ...scope, status: 'ISSUED', practitionerId: { not: null }, issueDate: { gte: dbDate(r.fromIso), lte: dbDate(r.toIso) } },
          _sum: { total: true },
        }),
        this.prisma.payment.findMany({
          where: { ...scope, voidedAt: null, paidAt: { gte: r.from, lt: r.to }, invoice: { practitionerId: { not: null } } },
          select: { amount: true, invoice: { select: { practitionerId: true } } },
          take: ROW_CAP,
        }),
      ]);
      for (const i of invoices) if (i.practitionerId) row(i.practitionerId).invoiced += cents(i._sum.total);
      for (const p of payments) if (p.invoice.practitionerId) row(p.invoice.practitionerId).collected += cents(p.amount);
    }
    const practitioners = await this.prisma.practitioner.findMany({
      where: { id: { in: [...rows.keys()] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(practitioners.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
    return [...rows.entries()]
      .map(([id, v]) => ({
        practitionerId: id,
        name: names.get(id) ?? '—',
        appointments: v.appointments,
        completed: v.completed,
        noShows: v.noShows,
        noShowRate: rate(v.noShows, v.completed + v.noShows),
        patients: v.patients.size,
        invoiced: withMoney ? v.invoiced : null,
        collected: withMoney ? v.collected : null,
      }))
      .sort((a, b) => b.completed - a.completed || (b.collected ?? 0) - (a.collected ?? 0) || a.name.localeCompare(b.name));
  }

  async finance(auth: AuthContext, r: Range): Promise<FinanceReport> {
    const scope = branchWhere(auth, r.branchId);
    const issuedInRange: Prisma.InvoiceWhereInput = { ...scope, status: 'ISSUED', issueDate: { gte: dbDate(r.fromIso), lte: dbDate(r.toIso) } };
    const [invoices, lineDiscounts, payments, expenses, outstanding] = await Promise.all([
      this.prisma.invoice.findMany({ where: issuedInRange, select: { issueDate: true, total: true, discount: true }, take: ROW_CAP }),
      this.prisma.invoiceLine.aggregate({ where: { invoice: issuedInRange }, _sum: { discount: true } }),
      this.prisma.payment.findMany({ where: { ...scope, voidedAt: null, paidAt: { gte: r.from, lt: r.to } }, select: { paidAt: true, amount: true, method: true }, take: ROW_CAP }),
      this.prisma.expense.findMany({
        where: { ...scope, deletedAt: null, expenseDate: { gte: dbDate(r.fromIso), lte: dbDate(r.toIso) } },
        select: { expenseDate: true, amount: true, category: true },
        take: ROW_CAP,
      }),
      this.prisma.invoice.findMany({
        where: { ...scope, status: 'ISSUED', paidAmount: { lt: this.prisma.invoice.fields.total } },
        select: { issueDate: true, total: true, paidAmount: true },
        take: ROW_CAP,
      }),
    ]);
    const series = new Map(r.periods.map((p) => [p, { period: p, invoiced: 0, collected: 0, expenses: 0 }]));
    let invoiced = 0;
    let discounts = cents(lineDiscounts._sum.discount);
    for (const i of invoices) {
      const amount = cents(i.total);
      invoiced += amount;
      discounts += cents(i.discount);
      const b = i.issueDate ? series.get(r.periodOfIso(isoFromDbDate(i.issueDate))) : undefined;
      if (b) b.invoiced += amount;
    }
    const byMethod = PAYMENT_METHODS.map((method) => ({ method, amount: 0, count: 0 }));
    let collected = 0;
    for (const p of payments) {
      const amount = cents(p.amount);
      collected += amount;
      const m = byMethod.find((x) => x.method === p.method)!;
      m.amount += amount;
      m.count++;
      const b = series.get(r.period(p.paidAt));
      if (b) b.collected += amount;
    }
    const byCategory = EXPENSE_CATEGORIES.map((category) => ({ category, amount: 0, count: 0 }));
    let spent = 0;
    for (const e of expenses) {
      const amount = cents(e.amount);
      spent += amount;
      const c = byCategory.find((x) => x.category === e.category)!;
      c.amount += amount;
      c.count++;
      const b = series.get(r.periodOfIso(isoFromDbDate(e.expenseDate)));
      if (b) b.expenses += amount;
    }
    const today = localIsoDate(new Date(), DEFAULT_TIMEZONE);
    const aging = Object.fromEntries(AGING_BUCKETS.map((k) => [k, 0])) as Record<AgingBucket, number>;
    let outstandingTotal = 0;
    for (const i of outstanding) {
      const balance = cents(i.total) - cents(i.paidAmount);
      outstandingTotal += balance;
      aging[agingBucket(i.issueDate ? isoFromDbDate(i.issueDate) : today, today)] += balance;
    }
    return {
      series: [...series.values()],
      invoiced,
      invoiceCount: invoices.length,
      discounts,
      collected,
      paymentCount: payments.length,
      expenses: spent,
      net: collected - spent,
      byMethod: byMethod.filter((m) => m.count > 0),
      expensesByCategory: byCategory.filter((c) => c.count > 0).sort((a, b) => b.amount - a.amount),
      outstanding: { total: outstandingTotal, invoices: outstanding.length, aging },
    };
  }

  /** Campaign figures (no branch dimension: campaigns address the whole clinic). */
  async marketing(r: Range): Promise<MarketingReport> {
    const inRange = { gte: r.from, lt: r.to };
    const [campaigns, optOuts, newConsents] = await Promise.all([
      this.prisma.campaign.findMany({ where: { startedAt: inRange }, orderBy: { startedAt: 'desc' }, take: 200 }),
      this.prisma.auditLog.count({ where: { action: AuditAction.marketingOptedOut, createdAt: inRange } }),
      this.prisma.patient.count({ where: { marketingConsentAt: inRange } }),
    ]);
    const rows = await Promise.all(
      campaigns.map(async (c) => {
        const [byStatus, reached] = await Promise.all([
          this.prisma.message.groupBy({ by: ['status'], where: { campaignId: c.id }, _count: { _all: true } }),
          this.prisma.message.findMany({
            where: { campaignId: c.id, status: { in: ['SENT', 'DELIVERED', 'READ'] }, patientId: { not: null } },
            select: { patientId: true },
          }),
        ]);
        const by = (st: string) => byStatus.find((s) => s.status === st)?._count._all ?? 0;
        const patientIds = [...new Set(reached.map((m) => m.patientId!))];
        const start = c.startedAt!;
        const bookedRows = patientIds.length
          ? await this.prisma.appointment.findMany({
              where: { patientId: { in: patientIds }, createdAt: { gte: start, lt: new Date(start.getTime() + CAMPAIGN_ATTRIBUTION_DAYS * DAY_MS) } },
              select: { patientId: true },
              distinct: ['patientId'],
            })
          : [];
        return {
          id: c.id,
          name: c.name,
          status: c.status,
          startedAt: start.toISOString(),
          recipients: c.recipientCount,
          sent: by('SENT') + by('DELIVERED') + by('READ'),
          delivered: by('DELIVERED') + by('READ'),
          read: by('READ'),
          failed: by('FAILED'),
          booked: bookedRows.length,
        };
      }),
    );
    return { campaigns: rows, optOuts, newConsents };
  }

  /** Calls (the call log has no branch dimension). */
  async telephony(r: Range): Promise<TelephonyReport> {
    const inRange = { gte: r.from, lt: r.to };
    const [calls, callbacks] = await Promise.all([
      this.prisma.callLog.findMany({ where: { startedAt: inRange }, select: { startedAt: true, direction: true, status: true }, take: ROW_CAP }),
      this.prisma.followUpTask.findMany({
        where: { type: 'CALL_BACK', createdAt: inRange },
        select: { status: true, createdAt: true, completedAt: true, callLog: { select: { startedAt: true } } },
        take: ROW_CAP,
      }),
    ]);
    const series = new Map(r.periods.map((p) => [p, { period: p, inbound: 0, outbound: 0, missed: 0 }]));
    let inbound = 0;
    let outbound = 0;
    let answered = 0;
    let missed = 0;
    for (const c of calls) {
      const b = series.get(r.period(c.startedAt));
      if (c.status === 'ANSWERED') answered++;
      if (c.direction === 'INBOUND') {
        inbound++;
        if (b) b.inbound++;
        if (c.status !== 'ANSWERED') {
          missed++;
          if (b) b.missed++;
        }
      } else {
        outbound++;
        if (b) b.outbound++;
      }
    }
    const delays = callbacks
      .filter((t) => t.status === 'DONE' && t.completedAt)
      .map((t) => Math.max(0, (t.completedAt!.getTime() - (t.callLog?.startedAt ?? t.createdAt).getTime()) / 60_000));
    const med = median(delays);
    return {
      series: [...series.values()],
      inbound,
      outbound,
      answered,
      missed,
      missedRate: rate(missed, inbound),
      callbacksDone: callbacks.filter((t) => t.status === 'DONE').length,
      callbacksOpen: callbacks.filter((t) => t.status === 'OPEN').length,
      medianCallbackMinutes: med === null ? null : Math.round(med),
    };
  }

  /** WhatsApp assistant only (console tests are excluded: they are made under a staff account). */
  async ai(r: Range): Promise<AiReport> {
    const inRange = { gte: r.from, lt: r.to };
    const [config, conversations, handedOff, booked, cancelled, replies, tokens] = await Promise.all([
      this.prisma.aiConfig.findUnique({ where: { id: 1 }, select: { enabled: true } }),
      this.prisma.aiConversation.count({ where: { channel: 'WHATSAPP', createdAt: inRange } }),
      this.prisma.aiConversation.count({ where: { channel: 'WHATSAPP', createdAt: inRange, status: 'HANDED_OFF' } }),
      this.prisma.auditLog.count({ where: { action: AuditAction.aiAppointmentBooked, actorId: null, createdAt: inRange } }),
      this.prisma.auditLog.count({ where: { action: AuditAction.aiAppointmentCancelled, actorId: null, createdAt: inRange } }),
      // Final replies only: assistant steps that request tools are not messages to the patient.
      this.prisma.aiMessage.count({ where: { role: 'ASSISTANT', toolCalls: { equals: Prisma.DbNull }, createdAt: inRange, conversation: { channel: 'WHATSAPP' } } }),
      this.prisma.aiMessage.aggregate({
        where: { createdAt: inRange, conversation: { channel: 'WHATSAPP' } },
        _sum: { promptTokens: true, completionTokens: true },
      }),
    ]);
    return {
      enabled: Boolean(config?.enabled),
      conversations,
      handedOff,
      handoffRate: rate(handedOff, conversations),
      booked,
      cancelled,
      replies,
      promptTokens: tokens._sum.promptTokens ?? 0,
      completionTokens: tokens._sum.completionTokens ?? 0,
    };
  }
}

