import { Injectable } from '@nestjs/common';
import {
  DEFAULT_TIMEZONE,
  FINANCE_DATASETS,
  localIsoDate,
  localTime,
  paymentState,
  type ReportDataset,
  type reportExportQuerySchema,
} from '@dentclinic/shared';
import { getMessages, translate } from '@dentclinic/translations';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { branchWhere, cents, dbDate, isoFromDbDate, patientName } from '../finance/finance.util.js';
import { type Cell, csvFormat, toCsv } from './csv.js';
import { ReportsService, agingBucket } from './reports.service.js';

type ExportQuery = z.output<typeof reportExportQuerySchema>;

/** Detailed lists (invoices, payments, expenses) are capped; narrow the period for more. */
const LIST_CAP = 50_000;

@Injectable()
export class ReportsExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly audit: AuditService,
  ) {}

  /** `reports.export` plus the permission that covers the dataset. */
  private assertAllowed(auth: AuthContext, dataset: ReportDataset) {
    const need = dataset === 'marketing' ? 'marketing.view' : FINANCE_DATASETS.includes(dataset) ? 'reports.finance' : 'reports.activity';
    if (!this.reports.can(auth, 'reports.export') || !this.reports.can(auth, need)) throw Errors.forbidden();
  }

  async export(auth: AuthContext, q: ExportQuery, meta: RequestMeta): Promise<{ filename: string; body: string }> {
    this.assertAllowed(auth, q.dataset);
    const r = await this.reports.range(auth, q);
    const dict = getMessages(q.locale);
    const t = (key: string) => translate(dict, key);
    const h = (...keys: string[]) => keys.map((k) => t(`csv.${k}`));
    const tz = DEFAULT_TIMEZONE;
    const dateTime = (d: Date) => `${localIsoDate(d, tz)} ${localTime(d, tz)}`;
    const scope = branchWhere(auth, r.branchId);
    let header: string[];
    let rows: Cell[][];

    switch (q.dataset) {
      case 'appointments': {
        const a = (await this.reports.activity(auth, r)).appointments;
        header = h('period', 'booked', 'completed', 'cancelled', 'noShow');
        rows = a.series.map((s) => [s.period, s.booked, s.completed, s.cancelled, s.noShow]);
        rows.push([t('csv.total'), a.booked, a.completed, a.cancelled, a.noShow]);
        break;
      }
      case 'patients': {
        const p = (await this.reports.activity(auth, r)).patients;
        header = h('period', 'newPatients');
        rows = p.series.map((s) => [s.period, s.newPatients]);
        rows.push([t('csv.total'), p.newPatients]);
        break;
      }
      case 'doctors': {
        const money = this.reports.can(auth, 'reports.finance');
        const list = await this.reports.doctors(auth, r, money);
        header = h('practitioner', 'appointments', 'completed', 'noShow', 'noShowRate', 'patients', ...(money ? ['invoiced', 'collected'] : []));
        rows = list.map((d) => [
          d.name,
          d.appointments,
          d.completed,
          d.noShows,
          { rate: d.noShowRate },
          d.patients,
          ...(money ? [{ amount: d.invoiced ?? 0 }, { amount: d.collected ?? 0 }] : []),
        ]);
        break;
      }
      case 'revenue': {
        const f = await this.reports.finance(auth, r);
        header = h('period', 'invoiced', 'collected', 'expenses', 'net');
        rows = f.series.map((s) => [s.period, { amount: s.invoiced }, { amount: s.collected }, { amount: s.expenses }, { amount: s.collected - s.expenses }]);
        rows.push([t('csv.total'), { amount: f.invoiced }, { amount: f.collected }, { amount: f.expenses }, { amount: f.net }]);
        break;
      }
      case 'invoices': {
        const list = await this.prisma.invoice.findMany({
          where: { ...scope, status: { in: ['ISSUED', 'CANCELLED'] }, issueDate: { gte: dbDate(r.fromIso), lte: dbDate(r.toIso) } },
          include: { patient: true, branch: true, practitioner: true },
          orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
          take: LIST_CAP,
        });
        header = h('number', 'date', 'status', 'fileNumber', 'patient', 'branch', 'practitioner', 'subtotal', 'discount', 'total', 'paid', 'balance');
        rows = list.map((i) => {
          const total = cents(i.total);
          const paid = cents(i.paidAmount);
          const status = i.status === 'CANCELLED' ? t('invoiceStatuses.CANCELLED') : t(`paymentStates.${paymentState(total, paid)}`);
          return [
            i.number,
            i.issueDate ? isoFromDbDate(i.issueDate) : '',
            status,
            i.patient.fileNumber,
            patientName(i.patient),
            i.branch.name,
            i.practitioner ? `${i.practitioner.firstName} ${i.practitioner.lastName}` : '',
            { amount: cents(i.subtotal) },
            { amount: cents(i.discount) },
            { amount: total },
            { amount: paid },
            { amount: i.status === 'ISSUED' ? total - paid : 0 },
          ];
        });
        break;
      }
      case 'payments': {
        const list = await this.prisma.payment.findMany({
          where: { ...scope, paidAt: { gte: r.from, lt: r.to } },
          include: { patient: true, invoice: { select: { number: true } }, receivedBy: true },
          orderBy: { paidAt: 'asc' },
          take: LIST_CAP,
        });
        header = h('number', 'paidAt', 'invoice', 'fileNumber', 'patient', 'method', 'reference', 'amount', 'receivedBy', 'voided');
        rows = list.map((p) => [
          p.number,
          dateTime(p.paidAt),
          p.invoice.number,
          p.patient.fileNumber,
          patientName(p.patient),
          t(`paymentMethods.${p.method}`),
          p.reference,
          { amount: cents(p.amount) },
          p.receivedBy ? `${p.receivedBy.firstName} ${p.receivedBy.lastName}` : '',
          p.voidedAt ? `${t('csv.yes')} — ${p.voidReason ?? ''}` : '',
        ]);
        break;
      }
      case 'expenses': {
        const list = await this.prisma.expense.findMany({
          where: { ...scope, deletedAt: null, expenseDate: { gte: dbDate(r.fromIso), lte: dbDate(r.toIso) } },
          include: { branch: true },
          orderBy: { expenseDate: 'asc' },
          take: LIST_CAP,
        });
        header = h('date', 'branch', 'category', 'description', 'supplier', 'method', 'reference', 'amount');
        rows = list.map((e) => [
          isoFromDbDate(e.expenseDate),
          e.branch.name,
          t(`expenseCategories.${e.category}`),
          e.description,
          e.supplier,
          t(`paymentMethods.${e.method}`),
          e.reference,
          { amount: cents(e.amount) },
        ]);
        break;
      }
      case 'outstanding': {
        const today = localIsoDate(new Date(), tz);
        const list = await this.prisma.invoice.findMany({
          where: { ...scope, status: 'ISSUED', paidAmount: { lt: this.prisma.invoice.fields.total } },
          include: { patient: true },
          orderBy: { issueDate: 'asc' },
          take: LIST_CAP,
        });
        header = h('number', 'date', 'aging', 'fileNumber', 'patient', 'phone', 'total', 'paid', 'balance');
        rows = list.map((i) => {
          const issue = i.issueDate ? isoFromDbDate(i.issueDate) : today;
          return [
            i.number,
            issue,
            t(`agingBuckets.${agingBucket(issue, today)}`),
            i.patient.fileNumber,
            patientName(i.patient),
            i.patient.phone,
            { amount: cents(i.total) },
            { amount: cents(i.paidAmount) },
            { amount: cents(i.total) - cents(i.paidAmount) },
          ];
        });
        break;
      }
      case 'marketing': {
        const m = await this.reports.marketing(r);
        header = h('campaign', 'status', 'startedAt', 'recipients', 'sent', 'delivered', 'read', 'failed', 'bookedAfter');
        rows = m.campaigns.map((c) => [
          c.name,
          t(`campaignStatuses.${c.status}`),
          c.startedAt ? dateTime(new Date(c.startedAt)) : '',
          c.recipients,
          c.sent,
          c.delivered,
          c.read,
          c.failed,
          c.booked,
        ]);
        break;
      }
      case 'telephony': {
        const tel = await this.reports.telephony(r);
        header = h('period', 'inbound', 'outbound', 'missed');
        rows = tel.series.map((s) => [s.period, s.inbound, s.outbound, s.missed]);
        rows.push([t('csv.total'), tel.inbound, tel.outbound, tel.missed]);
        break;
      }
      case 'ai': {
        const ai = await this.reports.ai(r);
        header = h('metric', 'value');
        rows = [
          [t('csv.aiConversations'), ai.conversations],
          [t('csv.aiHandedOff'), ai.handedOff],
          [t('csv.aiHandoffRate'), { rate: ai.handoffRate }],
          [t('csv.aiBooked'), ai.booked],
          [t('csv.aiCancelled'), ai.cancelled],
          [t('csv.aiReplies'), ai.replies],
          [t('csv.aiPromptTokens'), ai.promptTokens],
          [t('csv.aiCompletionTokens'), ai.completionTokens],
        ];
        break;
      }
    }

    await this.audit.log({
      action: AuditAction.reportExported,
      actorId: auth.user.id,
      entityType: 'report',
      meta,
      metadata: { dataset: q.dataset, from: q.from, to: q.to, branchId: r.branchId, rows: rows.length },
    });
    return { filename: `dentclinic-${q.dataset}-${q.from}_${q.to}.csv`, body: toCsv(header, rows, csvFormat(q.locale)) };
  }
}
