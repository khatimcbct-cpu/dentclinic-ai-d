import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import { ERROR_CODES, type PractitionerDto, type practitionerSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';

type Input = z.output<typeof practitionerSchema>;

const include = {
  branches: { select: { branchId: true } },
  user: { select: { firstName: true, lastName: true } },
} satisfies Prisma.PractitionerInclude;
type Row = Prisma.PractitionerGetPayload<{ include: typeof include }>;

function toDto(p: Row): PractitionerDto {
  return {
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    specialty: p.specialty,
    phone: p.phone,
    email: p.email,
    color: p.color,
    userId: p.userId,
    userName: p.user ? `${p.user.firstName} ${p.user.lastName}` : null,
    branchIds: p.branches.map((b) => b.branchId),
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
  };
}

@Injectable()
export class PractitionersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private scope(auth: AuthContext): Prisma.PractitionerWhereInput {
    if (auth.isSuperAdmin || auth.user.allBranches) return {};
    return { branches: { some: { branchId: { in: auth.branchIds } } } };
  }

  private canUseBranch(auth: AuthContext, branchId: string) {
    return auth.isSuperAdmin || auth.user.allBranches || auth.branchIds.includes(branchId);
  }

  async list(auth: AuthContext, opts: { includeInactive: boolean; branchId?: string }): Promise<PractitionerDto[]> {
    const rows = await this.prisma.practitioner.findMany({
      where: {
        AND: [
          { deletedAt: null },
          opts.includeInactive ? {} : { isActive: true },
          opts.branchId ? { branches: { some: { branchId: opts.branchId } } } : {},
          this.scope(auth),
        ],
      },
      include,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return rows.map(toDto);
  }

  private async validate(auth: AuthContext, input: Input, exceptId: string | undefined, tx: Tx) {
    if (input.branchIds.some((b) => !this.canUseBranch(auth, b))) throw Errors.forbidden('Branch outside your scope');
    const branches = await tx.branch.count({ where: { id: { in: input.branchIds }, deletedAt: null } });
    if (branches !== new Set(input.branchIds).size) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown branch');
    if (input.userId) {
      const user = await tx.user.findFirst({ where: { id: input.userId, deletedAt: null }, select: { id: true } });
      if (!user) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown user');
      const linked = await tx.practitioner.findFirst({ where: { userId: input.userId, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) } });
      if (linked) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.practitionerUserTaken, 'This account is already linked to a practitioner', [
          { path: 'userId', message: ERROR_CODES.practitionerUserTaken },
        ]);
      }
    }
  }

  async create(auth: AuthContext, input: Input, meta: RequestMeta): Promise<PractitionerDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.validate(auth, input, undefined, tx);
      const { branchIds, ...data } = input;
      const created = await tx.practitioner.create({
        data: { ...data, branches: { create: [...new Set(branchIds)].map((branchId) => ({ branchId })) } },
        include,
      });
      await this.audit.log({ action: AuditAction.practitionerCreated, actorId: auth.user.id, entityType: 'practitioner', entityId: created.id, meta }, tx);
      return created;
    });
    return toDto(row);
  }

  async update(auth: AuthContext, id: string, input: Input, meta: RequestMeta): Promise<PractitionerDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.practitioner.findFirst({ where: { AND: [{ id, deletedAt: null }, this.scope(auth)] } });
      if (!current) throw Errors.notFound('Practitioner');
      await this.validate(auth, input, id, tx);
      const { branchIds, ...data } = input;
      await tx.practitionerBranch.deleteMany({ where: { practitionerId: id } });
      const updated = await tx.practitioner.update({
        where: { id },
        data: { ...data, branches: { create: [...new Set(branchIds)].map((branchId) => ({ branchId })) } },
        include,
      });
      await this.audit.log({ action: AuditAction.practitionerUpdated, actorId: auth.user.id, entityType: 'practitioner', entityId: id, meta }, tx);
      return updated;
    });
    return toDto(row);
  }

  /** Soft delete. Refused while upcoming appointments exist (reassign or cancel them first). */
  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.practitioner.findFirst({ where: { AND: [{ id, deletedAt: null }, this.scope(auth)] } });
      if (!current) throw Errors.notFound('Practitioner');
      const upcoming = await tx.appointment.count({
        where: { practitionerId: id, startAt: { gte: new Date() }, status: { in: ['SCHEDULED', 'CONFIRMED'] } },
      });
      if (upcoming > 0) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.practitionerHasAppointments, `${upcoming} upcoming appointment(s)`);
      }
      await tx.practitioner.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, userId: null } });
      await this.audit.log({ action: AuditAction.practitionerDeleted, actorId: auth.user.id, entityType: 'practitioner', entityId: id, meta }, tx);
    });
  }
}
