import { Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  PAYMENT_METHODS,
  localIsoDate,
  type CashClosingDto,
  type CashDayDto,
  type CashMovementDto,
  type Paginated,
  type cashCloseSchema,
  type cashClosingListQuerySchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { endOfLocalDayExclusive, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { branchWhere, canUseBranch, cents, dbDate, dec, fullName, isoFromDbDate, patientName } from './finance.util.js';

type CloseInput = z.output<typeof cashCloseSchema>;

const closingInclude = {
  branch: { select: { id: true, name: true } },
  closedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.CashClosingInclude;
type ClosingRow = Prisma.CashClosingGetPayload<{ include: typeof closingInclude }>;

const closingDto = (c: ClosingRow): CashClosingDto => ({
  id: c.id,
  branch: c.branch,
  date: isoFromDbDate(c.date),
  openingCash: cents(c.openingCash),
  cashIn: cents(c.cashIn),
  cashOut: cents(c.cashOut),
  expected: cents(c.expected),
  counted: cents(c.counted),
  difference: cents(c.difference),
  note: c.note,
  closedByName: fullName(c.closedBy),
  closedAt: c.closedAt.toISOString(),
});

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class CashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async assertBranch(auth: AuthContext, branchId: string, db: Tx | PrismaService) {
    if (!canUseBranch(auth, branchId)) throw Errors.forbidden('Branch outside your scope');
    const ok = await db.branch.count({ where: { id: branchId, deletedAt: null } });
    if (!ok) throw Errors.notFound('Branch');
  }

  /** Movements of one branch and local day, computed from non-voided payments and non-deleted expenses. */
  private async movements(branchId: string, date: string, db: Tx | PrismaService) {
    const tz = DEFAULT_TIMEZONE;
    const [payments, expenses] = await Promise.all([
      db.payment.findMany({
        where: { branchId, voidedAt: null, paidAt: { gte: startOfLocalDay(date, tz), lt: endOfLocalDayExclusive(date, tz) } },
        include: { patient: { select: { firstName: true, lastName: true } } },
        orderBy: { paidAt: 'asc' },
      }),
      db.expense.findMany({ where: { branchId, deletedAt: null, expenseDate: dbDate(date) }, orderBy: { createdAt: 'asc' } }),
    ]);
    const byMethod = PAYMENT_METHODS.map((method) => ({ method, received: 0, spent: 0 }));
    const get = (m: string) => byMethod.find((b) => b.method === m)!;
    const list: CashMovementDto[] = [];
    for (const p of payments) {
      const amount = cents(p.amount);
      get(p.method).received += amount;
      list.push({ kind: 'PAYMENT', id: p.id, label: p.number, party: patientName(p.patient), method: p.method, amount, at: p.paidAt.toISOString() });
    }
    for (const e of expenses) {
      const amount = cents(e.amount);
      get(e.method).spent += amount;
      list.push({ kind: 'EXPENSE', id: e.id, label: e.description, party: e.supplier, method: e.method, amount: -amount, at: e.createdAt.toISOString() });
    }
    const cash = get('CASH');
    return { byMethod, cashIn: cash.received, cashOut: cash.spent, movements: list };
  }

  private async suggestedOpening(branchId: string, date: string, db: Tx | PrismaService): Promise<number> {
    const previous = await db.cashClosing.findFirst({ where: { branchId, date: { lt: dbDate(date) } }, orderBy: { date: 'desc' } });
    return previous ? cents(previous.counted) : 0;
  }

  async day(auth: AuthContext, branchId: string, date: string): Promise<CashDayDto> {
    await this.assertBranch(auth, branchId, this.prisma);
    const [m, closing, suggestedOpening] = await Promise.all([
      this.movements(branchId, date, this.prisma),
      this.prisma.cashClosing.findUnique({ where: { branchId_date: { branchId, date: dbDate(date) } }, include: closingInclude }),
      this.suggestedOpening(branchId, date, this.prisma),
    ]);
    return {
      branchId,
      date,
      suggestedOpening,
      ...m,
      closing: closing ? closingDto(closing) : null,
      future: date > localIsoDate(new Date(), DEFAULT_TIMEZONE),
    };
  }

  /**
   * Closes a day: the expected cash (opening + cash received − cash spent) is computed by the server
   * from the recorded movements, then compared to the counted amount. Cash movements of the day are locked.
   */
  async close(auth: AuthContext, input: CloseInput, meta: RequestMeta): Promise<CashClosingDto> {
    if (input.date > localIsoDate(new Date(), DEFAULT_TIMEZONE)) throw Errors.badRequest(ERROR_CODES.cashDayFuture, 'A future day cannot be closed');
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        await this.assertBranch(auth, input.branchId, tx);
        const m = await this.movements(input.branchId, input.date, tx);
        const expected = input.openingCash + m.cashIn - m.cashOut;
        const created = await tx.cashClosing.create({
          data: {
            branchId: input.branchId,
            date: dbDate(input.date),
            openingCash: dec(input.openingCash),
            cashIn: dec(m.cashIn),
            cashOut: dec(m.cashOut),
            expected: dec(expected),
            counted: dec(input.counted),
            difference: dec(input.counted - expected),
            note: input.note,
            closedById: auth.user.id,
          },
          include: closingInclude,
        });
        await this.audit.log(
          {
            action: AuditAction.cashClosed,
            actorId: auth.user.id,
            entityType: 'cash_closing',
            entityId: created.id,
            meta,
            metadata: { branchId: input.branchId, date: input.date, expected, counted: input.counted, difference: input.counted - expected },
          },
          tx,
        );
        return created;
      });
      return closingDto(row);
    } catch (e) {
      if (isUniqueViolation(e)) throw Errors.conflict(ERROR_CODES.cashAlreadyClosed, 'This day is already closed');
      throw e;
    }
  }

  /** Reopens a closed day (e.g. to correct a movement). The closing values stay in the audit log. */
  async reopen(auth: AuthContext, id: string, reason: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.cashClosing.findFirst({ where: { id, ...branchWhere(auth) } });
      if (!row) throw Errors.notFound('Cash closing');
      await tx.cashClosing.delete({ where: { id } });
      await this.audit.log(
        {
          action: AuditAction.cashReopened,
          actorId: auth.user.id,
          entityType: 'cash_closing',
          entityId: id,
          meta,
          metadata: {
            branchId: row.branchId,
            date: isoFromDbDate(row.date),
            expected: cents(row.expected),
            counted: cents(row.counted),
            difference: cents(row.difference),
            reason,
          },
        },
        tx,
      );
    });
  }

  async closings(auth: AuthContext, q: z.output<typeof cashClosingListQuerySchema>): Promise<Paginated<CashClosingDto>> {
    const where: Prisma.CashClosingWhereInput = branchWhere(auth, q.branchId);
    const [rows, total] = await Promise.all([
      this.prisma.cashClosing.findMany({ where, include: closingInclude, orderBy: [{ date: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.cashClosing.count({ where }),
    ]);
    return { items: rows.map(closingDto), total, page: q.page, pageSize: q.pageSize };
  }
}
