import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  PERMISSION_DEFINITIONS,
  SUPER_ADMIN_ROLE,
  type createRoleSchema,
  type PermissionDto,
  type RoleDto,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';

type RoleInput = z.output<typeof createRoleSchema>;

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  permissions(): PermissionDto[] {
    return PERMISSION_DEFINITIONS.map(({ key, module, sensitive }) => ({ key, module, sensitive }));
  }

  async list(): Promise<RoleDto[]> {
    const roles = await this.prisma.role.findMany({
      include: {
        permissions: { select: { permissionKey: true } },
        _count: { select: { users: { where: { user: { deletedAt: null } } } } },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return roles.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      editable: r.key !== SUPER_ADMIN_ROLE,
      permissions: r.permissions.map((p) => p.permissionKey).sort(),
      userCount: r._count.users,
    }));
  }

  /** A non-super-admin can only grant permissions they already hold (no self-escalation). */
  private assertGrantable(auth: AuthContext, permissions: string[]) {
    if (auth.isSuperAdmin) return;
    if (permissions.some((p) => !auth.permissions.has(p as never))) {
      throw Errors.forbidden('Cannot grant permissions you do not hold');
    }
  }

  private async assertNameFree(name: string, exceptId: string | undefined, tx: Tx) {
    const existing = await tx.role.findUnique({ where: { name }, select: { id: true } });
    if (existing && existing.id !== exceptId) throw Errors.conflict(ERROR_CODES.roleNameTaken, 'Role name already in use');
  }

  async create(auth: AuthContext, input: RoleInput, meta: RequestMeta): Promise<RoleDto> {
    this.assertGrantable(auth, input.permissions);
    const role = await this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(input.name, undefined, tx);
      const created = await tx.role.create({
        data: {
          name: input.name,
          description: input.description,
          permissions: { create: [...new Set(input.permissions)].map((permissionKey) => ({ permissionKey })) },
        },
      });
      await this.audit.log(
        { action: AuditAction.roleCreated, actorId: auth.user.id, entityType: 'role', entityId: created.id, meta, metadata: { permissions: input.permissions } },
        tx,
      );
      return created;
    });
    return (await this.list()).find((r) => r.id === role.id)!;
  }

  async update(auth: AuthContext, id: string, input: RoleInput, meta: RequestMeta): Promise<RoleDto> {
    await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({ where: { id }, include: { permissions: true } });
      if (!role) throw Errors.notFound('Role');
      if (role.key === SUPER_ADMIN_ROLE) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.systemRoleLocked, 'The Super Administrator role cannot be modified');
      }
      const before = role.permissions.map((p) => p.permissionKey);
      const next = [...new Set(input.permissions)];
      const added = next.filter((p) => !before.includes(p));
      const removed = before.filter((p) => !next.includes(p as never));
      // Only newly granted permissions need to be held by the editor; removing is always allowed.
      this.assertGrantable(auth, added);
      if (!auth.isSuperAdmin && removed.some((p) => !auth.permissions.has(p as never))) {
        throw Errors.forbidden('Cannot revoke permissions you do not hold');
      }
      await this.assertNameFree(input.name, id, tx);
      await tx.role.update({ where: { id }, data: { name: input.name, description: input.description } });
      if (removed.length) await tx.rolePermission.deleteMany({ where: { roleId: id, permissionKey: { in: removed } } });
      if (added.length) await tx.rolePermission.createMany({ data: added.map((permissionKey) => ({ roleId: id, permissionKey })) });
      await this.audit.log(
        { action: AuditAction.roleUpdated, actorId: auth.user.id, entityType: 'role', entityId: id, meta, metadata: { added, removed } },
        tx,
      );
    });
    return (await this.list()).find((r) => r.id === id)!;
  }

  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
      if (!role) throw Errors.notFound('Role');
      if (role.isSystem) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.systemRoleLocked, 'System roles cannot be deleted');
      if (role._count.users > 0) throw Errors.conflict(ERROR_CODES.roleInUse, 'Role is assigned to users');
      await tx.role.delete({ where: { id } });
      await this.audit.log({ action: AuditAction.roleDeleted, actorId: auth.user.id, entityType: 'role', entityId: id, meta, metadata: { name: role.name } }, tx);
    });
  }
}
