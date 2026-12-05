import { Injectable } from '@nestjs/common';
import { isPermissionKey, PERMISSION_KEYS, SUPER_ADMIN_ROLE, type PermissionKey } from '@dentclinic/shared';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';

export interface UserAccess {
  roles: { id: string; key: string | null; name: string }[];
  permissions: Set<PermissionKey>;
  isSuperAdmin: boolean;
  branchIds: string[];
}

/** Resolves a user's effective roles, permissions and branch scope (evaluated on every request). */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async load(userId: string, db: Tx | PrismaService = this.prisma): Promise<UserAccess> {
    const [userRoles, branches] = await Promise.all([
      db.userRole.findMany({
        where: { userId },
        select: { role: { select: { id: true, key: true, name: true, permissions: { select: { permissionKey: true } } } } },
      }),
      db.userBranch.findMany({
        where: { userId, branch: { deletedAt: null, isActive: true } },
        select: { branchId: true },
      }),
    ]);
    const roles = userRoles.map((ur) => ({ id: ur.role.id, key: ur.role.key, name: ur.role.name }));
    const isSuperAdmin = roles.some((r) => r.key === SUPER_ADMIN_ROLE);
    const permissions = new Set<PermissionKey>(
      isSuperAdmin
        ? PERMISSION_KEYS
        : userRoles.flatMap((ur) => ur.role.permissions.map((p) => p.permissionKey)).filter(isPermissionKey),
    );
    return { roles, permissions, isSuperAdmin, branchIds: branches.map((b) => b.branchId) };
  }
}
