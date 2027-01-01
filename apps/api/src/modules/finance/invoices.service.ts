import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  invoiceTotals,
  lineTotal,
  localIsoDate,
  paymentState,
  type InvoiceDetailDto,
  InvoiceDocumentDto,
  type InvoiceDto,
  type InvoiceTotalsDto,
  type Paginated,
  type invoiceListQuerySchema,
  type invoiceSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { branchWhere, canUseBranch, cents, dbDate, dec, documentNumber, fullName, isoFromDbDate, nextSequence, patientName } from './finance.util.js';
import { paymentDto, paymentInclude } from './payments.service.js';

type InvoiceInput = z.output<typeof invoiceSchema>;
type ListQuery = z.output<typeof invoiceListQuerySchema>;

export const invoiceInclude = {
  patient: { select: { id: true, fileNumber: true, firstName: true, lastName: true, phone: true } },
  branch: { select: { id: true, name: true } },
  practitioner: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.InvoiceInclude;
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

const detailInclude = {
  ...invoiceInclude,
  lines: { orderBy: { position: 'asc' } },
  payments: { include: paymentInclude, orderBy: { paidAt: 'asc' } },
  issuedBy: { select: { firstName: true, lastName: true } },
  createdBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.InvoiceInclude;
type DetailRow = Prisma.InvoiceGetPayload<{ include: typeof detailInclude }>;

export function invoiceDto(r: InvoiceRow): InvoiceDto {
  const total = cents(r.total);
  const paid = cents(r.paidAmount);
  return {
    id: r.id,
    number: r.number,
    status: r.status,
    paymentState: paymentState(total, paid),
    patient: { id: r.patient.id, fileNumber: r.patient.fileNumber, name: patientName(r.patient), phone: r.patient.phone },
    branch: r.branch,
    practitioner: r.practitioner ? { id: r.practitioner.id, name: `${r.practitioner.firstName} ${r.practitioner.lastName}` } : null,
    appointmentId: r.appointmentId,
    issueDate: r.issueDate ? isoFromDbDate(r.issueDate) : null,
    dueDate: r.dueDate ? isoFromDbDate(r.dueDate) : null,
    subtotal: cents(r.subtotal),
    discount: cents(r.discount),
    total,
    paid,
    balance: r.status === 'ISSUED' ? total - paid : 0,
    createdAt: r.createdAt.toISOString(),
  };
}

function detailDto(r: DetailRow): InvoiceDetailDto {
  return {
    ...invoiceDto(r),
    lines: r.lines.map((l) => ({
      id: l.id,
      treatmentId: l.treatmentId,
      description: l.description,
      quantity: l.quantity,
      unitPrice: cents(l.unitPrice),
      discount: cents(l.discount),
      total: cents(l.total),
    })),
    payments: r.payments.map(paymentDto),
    notes: r.notes,
    cancelReason: r.cancelReason,
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    issuedAt: r.issuedAt?.toISOString() ?? null,
    issuedByName: fullName(r.issuedBy),
    createdByName: fullName(r.createdBy),
  };
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private where(auth: AuthContext, q: ListQuery): Prisma.InvoiceWhereInput {
    const and: Prisma.InvoiceWhereInput[] = [branchWhere(auth, q.branchId)];
    if (q.status) and.push({ status: q.status });
    if (q.patientId) and.push({ patientId: q.patientId });
    if (q.practitionerId) and.push({ practitionerId: q.practitionerId });
    if (q.from || q.to) {
      // Drafts have no issue date: a date range only concerns issued/cancelled invoices.
      and.push({ issueDate: { ...(q.from ? { gte: dbDate(q.from) } : {}), ...(q.to ? { lte: dbDate(q.to) } : {}) } });
    }
    if (q.payment) {
      const unpaid: Prisma.InvoiceWhereInput = { paidAmount: 0, total: { gt: 0 } };
      // Column-to-column comparisons (paid vs total) use Prisma field references.
      const partial: Prisma.InvoiceWhereInput = { paidAmount: { gt: 0, lt: this.prisma.invoice.fields.total } };
      const paid: Prisma.InvoiceWhereInput = { paidAmount: { gte: this.prisma.invoice.fields.total } };
      and.push({ status: 'ISSUED' });
      if (q.payment === 'UNPAID') and.push(unpaid);
      else if (q.payment === 'PARTIAL') and.push(partial);
      else if (q.payment === 'PAID') and.push(paid);
      else and.push({ paidAmount: { lt: this.prisma.invoice.fields.total } });
    }
    if (q.search) {
      const s = q.search.trim();
      and.push({
        OR: [
          { number: { contains: s } },
          { patient: { fileNumber: { contains: s } } },
          { patient: { lastName: { contains: s } } },
          { patient: { firstName: { contains: s } } },
          { patient: { phone: { contains: s.replace(/\s/g, '') } } },
        ],
      });
    }
    return { AND: and };
  }

  async list(auth: AuthContext, q: ListQuery): Promise<Paginated<InvoiceDto>> {
    const where = this.where(auth, q);
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include: invoiceInclude,
        // Drafts first (no issue date), then most recent.
        orderBy: [{ issueDate: { sort: 'desc', nulls: 'first' } }, { number: 'desc' }, { createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items: rows.map(invoiceDto), total, page: q.page, pageSize: q.pageSize };
  }

  /** Totals of the issued invoices matching the filter (cancelled and drafts excluded). */
  async totals(auth: AuthContext, q: ListQuery): Promise<InvoiceTotalsDto> {
    const where: Prisma.InvoiceWhereInput = { AND: [this.where(auth, q), { status: 'ISSUED' }] };
    const agg = await this.prisma.invoice.aggregate({ where, _sum: { total: true, paidAmount: true }, _count: { _all: true } });
    const invoiced = cents(agg._sum.total);
    const paid = cents(agg._sum.paidAmount);
    return { count: agg._count._all, invoiced, paid, balance: invoiced - paid };
  }

  private async findScoped(auth: AuthContext, id: string, db: Tx | PrismaService = this.prisma) {
    const row = await db.invoice.findFirst({ where: { id, ...branchWhere(auth) }, include: detailInclude });
    if (!row) throw Errors.notFound('Invoice');
    return row;
  }

  async byId(auth: AuthContext, id: string): Promise<InvoiceDetailDto> {
    return detailDto(await this.findScoped(auth, id));
  }

  /** Invoice plus the issuer identity, for the printable document (readable with finance.view only). */
  async document(auth: AuthContext, id: string): Promise<InvoiceDocumentDto> {
    const invoice = await this.byId(auth, id);
    const [clinic, branch] = await Promise.all([
      this.prisma.clinicSettings.findUnique({ where: { id: 1 } }),
      this.prisma.branch.findUnique({ where: { id: invoice.branch.id }, select: { name: true, address: true, commune: true, wilayaCode: true, phone: true } }),
    ]);
    if (!clinic || !branch) throw Errors.notFound('Clinic settings');
    return {
      invoice,
      issuer: {
        name: clinic.name,
        legalName: clinic.legalName,
        address: clinic.address,
        commune: clinic.commune,
        wilayaCode: clinic.wilayaCode,
        phone: clinic.phone,
        email: clinic.email,
        nif: clinic.nif,
        nis: clinic.nis,
        rc: clinic.rc,
        articleImposition: clinic.articleImposition,
        branch,
      },
    };
  }

  /** Checks references and returns the rows to write. */
  private async prepare(auth: AuthContext, input: InvoiceInput, tx: Tx) {
    if (!canUseBranch(auth, input.branchId)) throw Errors.forbidden('Branch outside your scope');
    const [patient, branch, practitioner, appointment] = await Promise.all([
      tx.patient.findUnique({ where: { id: input.patientId }, select: { id: true, archivedAt: true } }),
      tx.branch.findFirst({ where: { id: input.branchId, deletedAt: null }, select: { id: true } }),
      input.practitionerId ? tx.practitioner.findFirst({ where: { id: input.practitionerId, deletedAt: null }, select: { id: true } }) : null,
      input.appointmentId ? tx.appointment.findUnique({ where: { id: input.appointmentId }, select: { patientId: true } }) : null,
    ]);
    if (!patient || patient.archivedAt) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown or archived patient');
    if (!branch) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown branch');
    if (input.practitionerId && !practitioner) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown practitioner');
    if (input.appointmentId) {
      if (!appointment) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown appointment');
      if (appointment.patientId !== input.patientId) {
        throw Errors.badRequest(ERROR_CODES.invoicePatientMismatch, 'The appointment belongs to another patient');
      }
    }
    const treatmentIds = [...new Set(input.lines.map((l) => l.treatmentId).filter((v): v is string => Boolean(v)))];
    if (treatmentIds.length) {
      const found = await tx.treatment.count({ where: { id: { in: treatmentIds }, deletedAt: null } });
      if (found !== treatmentIds.length) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown treatment');
    }
    const totals = invoiceTotals(input.lines, input.discount);
    const data = {
      patientId: input.patientId,
      branchId: input.branchId,
      practitionerId: input.practitionerId,
      appointmentId: input.appointmentId,
      dueDate: input.dueDate ? dbDate(input.dueDate) : null,
      notes: input.notes,
      subtotal: dec(totals.subtotal),
      discount: dec(totals.discount),
      total: dec(totals.total),
    };
    const lines = input.lines.map((l, i) => ({
      position: i + 1,
      treatmentId: l.treatmentId,
      description: l.description,
      quantity: l.quantity,
      unitPrice: dec(l.unitPrice),
      discount: dec(l.discount),
      total: dec(lineTotal(l)),
    }));
    return { data, lines, total: totals.total };
  }

  /** Assigns the next number of the issue year and freezes the invoice. */
  private async issueInTx(auth: AuthContext, id: string, tx: Tx, meta: RequestMeta) {
    const now = new Date();
    const issueDate = localIsoDate(now, DEFAULT_TIMEZONE);
    const year = issueDate.slice(0, 4);
    const n = await nextSequence(tx, `invoice:${year}`);
    const number = documentNumber('F', year, n);
    const res = await tx.invoice.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'ISSUED', number, issueDate: dbDate(issueDate), issuedAt: now, issuedById: auth.user.id },
    });
    if (res.count !== 1) throw Errors.conflict(ERROR_CODES.invoiceNotEditable, 'Only a draft can be issued');
    await this.audit.log({ action: AuditAction.invoiceIssued, actorId: auth.user.id, entityType: 'invoice', entityId: id, meta, metadata: { number } }, tx);
  }

  async create(auth: AuthContext, input: InvoiceInput, meta: RequestMeta): Promise<InvoiceDetailDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const { data, lines, total } = await this.prepare(auth, input, tx);
      const row = await tx.invoice.create({ data: { ...data, createdById: auth.user.id, lines: { create: lines } }, select: { id: true } });
      await this.audit.log(
        { action: AuditAction.invoiceCreated, actorId: auth.user.id, entityType: 'invoice', entityId: row.id, meta, metadata: { total, lines: lines.length } },
        tx,
      );
      if (input.issue) await this.issueInTx(auth, row.id, tx, meta);
      return row.id;
    });
    return this.byId(auth, id);
  }

  async update(auth: AuthContext, id: string, input: InvoiceInput, meta: RequestMeta): Promise<InvoiceDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      if (current.status !== 'DRAFT') throw Errors.conflict(ERROR_CODES.invoiceNotEditable, 'Issued invoices cannot be modified');
      const { data, lines, total } = await this.prepare(auth, input, tx);
      // Conditional update: a concurrent issue makes this fail instead of editing an issued invoice.
      const res = await tx.invoice.updateMany({ where: { id, status: 'DRAFT' }, data });
      if (res.count !== 1) throw Errors.conflict(ERROR_CODES.invoiceNotEditable, 'Issued invoices cannot be modified');
      await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceLine.createMany({ data: lines.map((l) => ({ ...l, invoiceId: id })) });
      await this.audit.log(
        { action: AuditAction.invoiceUpdated, actorId: auth.user.id, entityType: 'invoice', entityId: id, meta, metadata: { total, previousTotal: cents(current.total) } },
        tx,
      );
      if (input.issue) await this.issueInTx(auth, id, tx, meta);
    });
    return this.byId(auth, id);
  }

  async issue(auth: AuthContext, id: string, meta: RequestMeta): Promise<InvoiceDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      if (current.status !== 'DRAFT') throw Errors.conflict(ERROR_CODES.invoiceNotEditable, 'Only a draft can be issued');
      if (current.lines.length === 0) throw Errors.badRequest(ERROR_CODES.invoiceEmpty, 'An invoice needs at least one line');
      await this.issueInTx(auth, id, tx, meta);
    });
    return this.byId(auth, id);
  }

  /** Drafts only: issued invoices are kept for the legal retention period. */
  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      if (current.status !== 'DRAFT') throw Errors.conflict(ERROR_CODES.invoiceNotEditable, 'Issued invoices cannot be deleted; cancel them instead');
      const res = await tx.invoice.deleteMany({ where: { id, status: 'DRAFT' } });
      if (res.count !== 1) throw Errors.conflict(ERROR_CODES.invoiceNotEditable, 'Issued invoices cannot be deleted');
      await this.audit.log(
        { action: AuditAction.invoiceDeleted, actorId: auth.user.id, entityType: 'invoice', entityId: id, meta, metadata: { total: cents(current.total), patientId: current.patientId } },
        tx,
      );
    });
  }

  /** Cancels an issued invoice. Its payments must be voided first, so no money is left attached to it. */
  async cancel(auth: AuthContext, id: string, reason: string, meta: RequestMeta): Promise<InvoiceDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      // Lock the row: a payment recorded concurrently waits for this transaction.
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id} FOR UPDATE`;
      const current = await this.findScoped(auth, id, tx);
      if (current.status !== 'ISSUED') throw Errors.conflict(ERROR_CODES.invoiceNotIssued, 'Only an issued invoice can be cancelled');
      if (cents(current.paidAmount) > 0) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.invoiceHasPayments, 'Void the payments of this invoice first');
      }
      await tx.invoice.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason, cancelledAt: new Date(), cancelledById: auth.user.id } });
      await this.audit.log(
        { action: AuditAction.invoiceCancelled, actorId: auth.user.id, entityType: 'invoice', entityId: id, meta, metadata: { number: current.number, total: cents(current.total), reason } },
        tx,
      );
    });
    return this.byId(auth, id);
  }
}
