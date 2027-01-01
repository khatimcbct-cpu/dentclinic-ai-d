import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  localIsoDate,
  type Paginated,
  type PaymentDto,
  type paymentListQuerySchema,
  type paymentSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { endOfLocalDayExclusive, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { assertCashDayOpen } from './cash-lock.js';
import { branchWhere, cents, dec, documentNumber, fullName, nextSequence, patientName } from './finance.util.js';

type PaymentInput = z.output<typeof paymentSchema>;
type ListQuery = z.output<typeof paymentListQuerySchema>;

/** A payment dated slightly ahead (clock skew between devices) is tolerated. */
const FUTURE_TOLERANCE_MS = 5 * 60_000;

export const paymentInclude = {
  invoice: { select: { number: true } },
  patient: { select: { id: true, fileNumber: true, firstName: true, lastName: true } },
  receivedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.PaymentInclude;
type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

export const paymentDto = (p: PaymentRow): PaymentDto => ({
  id: p.id,
  number: p.number,
  invoiceId: p.invoiceId,
  invoiceNumber: p.invoice.number,
  patient: { id: p.patient.id, fileNumber: p.patient.fileNumber, name: patientName(p.patient) },
  branchId: p.branchId,
  amount: cents(p.amount),
  method: p.method,
  reference: p.reference,
  paidAt: p.paidAt.toISOString(),
  note: p.note,
  receivedByName: fullName(p.receivedBy),
  voidedAt: p.voidedAt?.toISOString() ?? null,
  voidReason: p.voidReason,
});

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthContext, q: ListQuery): Promise<Paginated<PaymentDto> & { sum: number }> {
    const tz = DEFAULT_TIMEZONE;
    const and: Prisma.PaymentWhereInput[] = [branchWhere(auth, q.branchId)];
    if (!q.includeVoided) and.push({ voidedAt: null });
    if (q.method) and.push({ method: q.method });
    if (q.patientId) and.push({ patientId: q.patientId });
    if (q.from) and.push({ paidAt: { gte: startOfLocalDay(q.from, tz) } });
    if (q.to) and.push({ paidAt: { lt: endOfLocalDayExclusive(q.to, tz) } });
    if (q.search) {
      const s = q.search.trim();
      and.push({
        OR: [
          { number: { contains: s } },
          { reference: { contains: s } },
          { invoice: { number: { contains: s } } },
          { patient: { fileNumber: { contains: s } } },
          { patient: { lastName: { contains: s } } },
          { patient: { firstName: { contains: s } } },
        ],
      });
    }
    const where: Prisma.PaymentWhereInput = { AND: and };
    const [rows, total, agg] = await Promise.all([
      this.prisma.payment.findMany({ where, include: paymentInclude, orderBy: { paidAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.payment.count({ where }),
      this.prisma.payment.aggregate({ where: { AND: [where, { voidedAt: null }] }, _sum: { amount: true } }),
    ]);
    return { items: rows.map(paymentDto), total, page: q.page, pageSize: q.pageSize, sum: cents(agg._sum.amount) };
  }

  /** Locks the invoice row for the rest of the transaction (serialises payments on one invoice). */
  private async lockInvoice(auth: AuthContext, invoiceId: string, tx: Tx) {
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId} FOR UPDATE`;
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, ...branchWhere(auth) } });
    if (!invoice) throw Errors.notFound('Invoice');
    return invoice;
  }

  async record(auth: AuthContext, input: PaymentInput, meta: RequestMeta): Promise<PaymentDto> {
    const now = new Date();
    const paidAt = input.paidAt ? new Date(input.paidAt) : now;
    if (paidAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
      throw Errors.badRequest(ERROR_CODES.paymentInFuture, 'A payment cannot be dated in the future');
    }
    const id = await this.prisma.$transaction(async (tx) => {
      const invoice = await this.lockInvoice(auth, input.invoiceId, tx);
      if (invoice.status !== 'ISSUED') throw Errors.conflict(ERROR_CODES.invoiceNotIssued, 'Payments are only recorded on issued invoices');
      const balance = cents(invoice.total) - cents(invoice.paidAmount);
      if (input.amount > balance) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.paymentExceedsBalance, `The amount exceeds the balance (${balance} centimes)`, [
          { path: 'amount', message: ERROR_CODES.paymentExceedsBalance },
        ]);
      }
      const day = localIsoDate(paidAt, DEFAULT_TIMEZONE);
      if (input.method === 'CASH') await assertCashDayOpen(tx, invoice.branchId, day);
      const year = day.slice(0, 4);
      const number = documentNumber('R', year, await nextSequence(tx, `receipt:${year}`));
      const payment = await tx.payment.create({
        data: {
          number,
          invoiceId: invoice.id,
          patientId: invoice.patientId,
          branchId: invoice.branchId,
          amount: dec(input.amount),
          method: input.method,
          reference: input.reference,
          paidAt,
          note: input.note,
          receivedById: auth.user.id,
        },
        select: { id: true },
      });
      await tx.invoice.update({ where: { id: invoice.id }, data: { paidAmount: dec(cents(invoice.paidAmount) + input.amount) } });
      await this.audit.log(
        {
          action: AuditAction.paymentRecorded,
          actorId: auth.user.id,
          entityType: 'payment',
          entityId: payment.id,
          meta,
          metadata: { number, invoiceId: invoice.id, invoiceNumber: invoice.number, amount: input.amount, method: input.method },
        },
        tx,
      );
      return payment.id;
    });
    return paymentDto(await this.prisma.payment.findUniqueOrThrow({ where: { id }, include: paymentInclude }));
  }

  async void(auth: AuthContext, id: string, reason: string, meta: RequestMeta): Promise<PaymentDto> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.payment.findFirst({ where: { id, ...branchWhere(auth) }, select: { invoiceId: true } });
      if (!found) throw Errors.notFound('Payment');
      const invoice = await this.lockInvoice(auth, found.invoiceId, tx);
      const payment = await tx.payment.findUniqueOrThrow({ where: { id } });
      if (payment.voidedAt) throw Errors.conflict(ERROR_CODES.paymentVoided, 'This payment is already voided');
      if (payment.method === 'CASH') await assertCashDayOpen(tx, payment.branchId, localIsoDate(payment.paidAt, DEFAULT_TIMEZONE));
      const amount = cents(payment.amount);
      await tx.payment.update({ where: { id }, data: { voidedAt: new Date(), voidedById: auth.user.id, voidReason: reason } });
      await tx.invoice.update({ where: { id: invoice.id }, data: { paidAmount: dec(cents(invoice.paidAmount) - amount) } });
      await this.audit.log(
        {
          action: AuditAction.paymentVoided,
          actorId: auth.user.id,
          entityType: 'payment',
          entityId: id,
          meta,
          metadata: { number: payment.number, invoiceId: invoice.id, amount, method: payment.method, reason },
        },
        tx,
      );
    });
    return paymentDto(await this.prisma.payment.findUniqueOrThrow({ where: { id }, include: paymentInclude }));
  }
}
