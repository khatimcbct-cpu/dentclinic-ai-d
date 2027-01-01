import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import { ERROR_CODES, type BranchDto, type branchSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { LicenseService } from '../license/license.service.js';

type BranchInput = z.output<typeof branchSchema>;

const include = { _count: { select: { users: { where: { user: { deletedAt: null } } } } } } satisfies Prisma.BranchInclude;
type BranchRow = Prisma.BranchGetPayload<{ include: typeof include }>;

function toDto(b: BranchRow): BranchDto {
  return {
    id: b.id,
    name: b.name,
    code: b.code,
    phone: b.phone,
    email: b.email,
    wilayaCode: b.wilayaCode,
    commune: b.commune,
    address: b.address,
    isActive: b.isActive,
    isMain: b.isMain,
    userCount: b._count.users,
    createdAt: b.createdAt.toISOString(),
  };
}

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly license: LicenseService,
  ) {}

  /** Users without all-branch access only see their assigned branches. */
  scope(auth: AuthContext): Prisma.BranchWhereInput {
    if (auth.isSuperAdmin || auth.user.allBranches) return {};
    return { id: { in: auth.branchIds } };
  }

  async list(auth: AuthContext): Promise<BranchDto[]> {
    const rows = await this.prisma.branch.findMany({
      where: { AND: [{ deletedAt: null }, this.scope(auth)] },
      include,
      orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
    });
    return rows.map(toDto);
  }

  private async assertCodeFree(code: string, exceptId: string | undefined, tx: Tx) {
    const existing = await tx.branch.findUnique({ where: { code }, select: { id: true } });
    if (existing && existing.id !== exceptId) throw Errors.conflict(ERROR_CODES.branchCodeTaken, 'Branch code already in use');
  }

  async create(auth: AuthContext, input: BranchInput, meta: RequestMeta): Promise<BranchDto> {
    if (input.isActive) await this.license.assertLimit('branches');
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertCodeFree(input.code, undefined, tx);
      const created = await tx.branch.create({ data: input, include });
      await this.audit.log({ action: AuditAction.branchCreated, actorId: auth.user.id, entityType: 'branch', entityId: created.id, meta }, tx);
      return created;
    });
    return toDto(row);
  }

  async update(auth: AuthContext, id: string, input: BranchInput, meta: RequestMeta): Promise<BranchDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.branch.findFirst({ where: { AND: [{ id, deletedAt: null }, this.scope(auth)] } });
      if (!current) throw Errors.notFound('Branch');
      if (current.isMain && !input.isActive) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.mainBranchLocked, 'The main branch cannot be deactivated');
      }
      if (input.isActive && !current.isActive) await this.license.assertLimit('branches');
      await this.assertCodeFree(input.code, id, tx);
      const updated = await tx.branch.update({ where: { id }, data: input, include });
      await this.audit.log({ action: AuditAction.branchUpdated, actorId: auth.user.id, entityType: 'branch', entityId: id, meta }, tx);
      return updated;
    });
    return toDto(row);
  }

  /** Soft delete: the row is kept for history; user assignments are removed. */
  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.branch.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw Errors.notFound('Branch');
      if (current.isMain) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.mainBranchLocked, 'The main branch cannot be deleted');
      await tx.userBranch.deleteMany({ where: { branchId: id } });
      // Free the unique code so it can be reused.
      await tx.branch.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false, code: `${current.code.slice(0, 7)}-DEL-${Date.now().toString(36)}`.slice(0, 20) },
      });
      await this.audit.log(
        { action: AuditAction.branchDeleted, actorId: auth.user.id, entityType: 'branch', entityId: id, meta, metadata: { code: current.code } },
        tx,
      );
    });
  }
}
