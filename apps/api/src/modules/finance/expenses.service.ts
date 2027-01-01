import { Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import { DEFAULT_TIMEZONE, ERROR_CODES, localIsoDate, type ExpenseDto, type Paginated, type expenseListQuerySchema, type expenseSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { assertCashDayOpen } from './cash-lock.js';
import { branchWhere, canUseBranch, cents, dbDate, dec, fullName, isoFromDbDate } from './finance.util.js';

type ExpenseInput = z.output<typeof expenseSchema>;
type ListQuery = z.output<typeof expenseListQuerySchema>;

const include = {
  branch: { select: { id: true, name: true } },
  createdBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.ExpenseInclude;
type Row = Prisma.ExpenseGetPayload<{ include: typeof include }>;

const toDto = (e: Row): ExpenseDto => ({
  id: e.id,
  branch: e.branch,
  category: e.category,
  description: e.description,
  supplier: e.supplier,
  amount: cents(e.amount),
  method: e.method,
  reference: e.reference,
  expenseDate: isoFromDbDate(e.expenseDate),
  createdByName: fullName(e.createdBy),
  createdAt: e.createdAt.toISOString(),
});

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthContext, q: ListQuery): Promise<Paginated<ExpenseDto> & { sum: number }> {
    const and: Prisma.ExpenseWhereInput[] = [{ deletedAt: null }, branchWhere(auth, q.branchId)];
    if (q.category) and.push({ category: q.category });
    if (q.from) and.push({ expenseDate: { gte: dbDate(q.from) } });
    if (q.to) and.push({ expenseDate: { lte: dbDate(q.to) } });
    if (q.search) and.push({ OR: [{ description: { contains: q.search } }, { supplier: { contains: q.search } }, { reference: { contains: q.search } }] });
    const where: Prisma.ExpenseWhereInput = { AND: and };
    const [rows, total, agg] = await Promise.all([
      this.prisma.expense.findMany({ where, include, orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.expense.count({ where }),
      this.prisma.expense.aggregate({ where, _sum: { amount: true } }),
    ]);
    return { items: rows.map(toDto), total, page: q.page, pageSize: q.pageSize, sum: cents(agg._sum.amount) };
  }

  private async check(auth: AuthContext, input: ExpenseInput, tx: Tx) {
    if (!canUseBranch(auth, input.branchId)) throw Errors.forbidden('Branch outside your scope');
    const branch = await tx.branch.count({ where: { id: input.branchId, deletedAt: null } });
    if (!branch) throw Errors.notFound('Branch');
    if (input.expenseDate > localIsoDate(new Date(), DEFAULT_TIMEZONE)) {
      throw Errors.badRequest(ERROR_CODES.expenseInFuture, 'An expense cannot be dated in the future');
    }
    if (input.method === 'CASH') await assertCashDayOpen(tx, input.branchId, input.expenseDate);
  }

  private data(input: ExpenseInput) {
    return { ...input, amount: dec(input.amount), expenseDate: dbDate(input.expenseDate) };
  }

  private async findScoped(auth: AuthContext, id: string, tx: Tx) {
    const row = await tx.expense.findFirst({ where: { id, deletedAt: null, ...branchWhere(auth) } });
    if (!row) throw Errors.notFound('Expense');
    // The original day must still be open too when the expense was paid in cash.
    if (row.method === 'CASH') await assertCashDayOpen(tx, row.branchId, isoFromDbDate(row.expenseDate));
    return row;
  }

  async create(auth: AuthContext, input: ExpenseInput, meta: RequestMeta): Promise<ExpenseDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.check(auth, input, tx);
      const created = await tx.expense.create({ data: { ...this.data(input), createdById: auth.user.id }, include });
      await this.audit.log(
        { action: AuditAction.expenseCreated, actorId: auth.user.id, entityType: 'expense', entityId: created.id, meta, metadata: { amount: input.amount, category: input.category } },
        tx,
      );
      return created;
    });
    return toDto(row);
  }

  async update(auth: AuthContext, id: string, input: ExpenseInput, meta: RequestMeta): Promise<ExpenseDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      await this.check(auth, input, tx);
      const updated = await tx.expense.update({ where: { id }, data: this.data(input), include });
      await this.audit.log(
        {
          action: AuditAction.expenseUpdated,
          actorId: auth.user.id,
          entityType: 'expense',
          entityId: id,
          meta,
          metadata: { amount: input.amount, previousAmount: cents(current.amount), category: input.category },
        },
        tx,
      );
      return updated;
    });
    return toDto(row);
  }

  /** Soft deletion with a reason: the row stays in the database for the audit trail. */
  async remove(auth: AuthContext, id: string, reason: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      await tx.expense.update({ where: { id }, data: { deletedAt: new Date(), deletedById: auth.user.id, deleteReason: reason } });
      await this.audit.log(
        { action: AuditAction.expenseDeleted, actorId: auth.user.id, entityType: 'expense', entityId: id, meta, metadata: { amount: cents(current.amount), reason } },
        tx,
      );
    });
  }
}
