import { Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import { ERROR_CODES, type TreatmentDto, type treatmentListQuerySchema, type treatmentSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { cents, dec } from './finance.util.js';

type TreatmentInput = z.output<typeof treatmentSchema>;
type Row = Prisma.TreatmentGetPayload<object>;

const toDto = (t: Row): TreatmentDto => ({ id: t.id, code: t.code, name: t.name, category: t.category, price: cents(t.price), isActive: t.isActive });
const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class TreatmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: z.output<typeof treatmentListQuerySchema>): Promise<TreatmentDto[]> {
    const rows = await this.prisma.treatment.findMany({
      where: {
        deletedAt: null,
        ...(q.includeInactive ? {} : { isActive: true }),
        ...(q.search ? { OR: [{ name: { contains: q.search } }, { code: { contains: q.search } }, { category: { contains: q.search } }] } : {}),
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 500,
    });
    return rows.map(toDto);
  }

  async create(auth: AuthContext, input: TreatmentInput, meta: RequestMeta): Promise<TreatmentDto> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.treatment.create({ data: { ...input, price: dec(input.price) } });
        await this.audit.log({ action: AuditAction.treatmentCreated, actorId: auth.user.id, entityType: 'treatment', entityId: created.id, meta, metadata: { price: input.price } }, tx);
        return created;
      });
      return toDto(row);
    } catch (e) {
      if (isUniqueViolation(e)) throw Errors.conflict(ERROR_CODES.treatmentCodeTaken, 'This code is already used');
      throw e;
    }
  }

  async update(auth: AuthContext, id: string, input: TreatmentInput, meta: RequestMeta): Promise<TreatmentDto> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const current = await tx.treatment.findFirst({ where: { id, deletedAt: null } });
        if (!current) throw Errors.notFound('Treatment');
        const updated = await tx.treatment.update({ where: { id }, data: { ...input, price: dec(input.price) } });
        // Price changes are logged: issued invoices keep the price they were issued with.
        await this.audit.log(
          { action: AuditAction.treatmentUpdated, actorId: auth.user.id, entityType: 'treatment', entityId: id, meta, metadata: { price: input.price, previousPrice: cents(current.price) } },
          tx,
        );
        return updated;
      });
      return toDto(row);
    } catch (e) {
      if (isUniqueViolation(e)) throw Errors.conflict(ERROR_CODES.treatmentCodeTaken, 'This code is already used');
      throw e;
    }
  }

  /** Soft deletion: invoice lines keep their copy of the description and price. The code is released. */
  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.treatment.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw Errors.notFound('Treatment');
      await tx.treatment.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, code: null } });
      await this.audit.log({ action: AuditAction.treatmentDeleted, actorId: auth.user.id, entityType: 'treatment', entityId: id, meta, metadata: { code: current.code, name: current.name } }, tx);
    });
  }
}
