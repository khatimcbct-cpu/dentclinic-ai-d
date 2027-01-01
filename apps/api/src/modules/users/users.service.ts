import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  ERROR_CODES,
  SUPER_ADMIN_ROLE,
  type createUserSchema,
  type Paginated,
  type resetUserPasswordSchema,
  type updateUserSchema,
  type UserDto,
  type userListQuerySchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { LicenseService } from '../license/license.service.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionService } from '../auth/session.service.js';

type CreateUser = z.output<typeof createUserSchema>;
type UpdateUser = z.output<typeof updateUserSchema>;
type ListQuery = z.output<typeof userListQuerySchema>;

const userInclude = {
  roles: { include: { role: { select: { id: true, key: true, name: true } } } },
  branches: { include: { branch: { select: { id: true, name: true } } } },
} satisfies Prisma.UserInclude;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export function toUserDto(u: UserRow): UserDto {
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    phone: u.phone,
    locale: u.locale,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    allBranches: u.allBranches,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    roles: u.roles.map((r) => r.role),
    branches: u.branches.map((b) => b.branch),
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly license: LicenseService,
  ) {}

  /** Users outside the requester's branch scope are invisible to them. */
  private scope(auth: AuthContext): Prisma.UserWhereInput {
    if (auth.isSuperAdmin || auth.user.allBranches) return {};
    return { branches: { some: { branchId: { in: auth.branchIds } } }, allBranches: false };
  }

  async list(auth: AuthContext, q: ListQuery): Promise<Paginated<UserDto>> {
    const where: Prisma.UserWhereInput = {
      AND: [this.scope(auth)],
      deletedAt: null,
      ...(q.status === 'all' ? {} : { isActive: q.status === 'active' }),
      ...(q.roleId ? { roles: { some: { roleId: q.roleId } } } : {}),
      ...(q.search
        ? {
            OR: [
              { firstName: { contains: q.search } },
              { lastName: { contains: q.search } },
              { email: { contains: q.search } },
              { phone: { contains: q.search.replace(/\s/g, '') } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: userInclude,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { items: rows.map(toUserDto), total, page: q.page, pageSize: q.pageSize };
  }

  async get(auth: AuthContext, id: string): Promise<UserDto> {
    return toUserDto(await this.findScoped(auth, id));
  }

  private async findScoped(auth: AuthContext, id: string, db: Tx | PrismaService = this.prisma): Promise<UserRow> {
    const user = await db.user.findFirst({ where: { AND: [{ id, deletedAt: null }, this.scope(auth)] }, include: userInclude });
    if (!user) throw Errors.notFound('User');
    return user;
  }

  /** Enforces that a requester can only hand out roles, permissions and branches they themselves hold. */
  private async assertAssignable(auth: AuthContext, data: { roleIds: string[]; allBranches: boolean; branchIds: string[] }, db: Tx) {
    const roles = await db.role.findMany({
      where: { id: { in: data.roleIds } },
      include: { permissions: { select: { permissionKey: true } } },
    });
    if (roles.length !== new Set(data.roleIds).size) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown role');
    if (!auth.isSuperAdmin) {
      if (roles.some((r) => r.key === SUPER_ADMIN_ROLE)) {
        throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.superAdminOnly, 'Only a Super Administrator can assign this role');
      }
      const exceeding = roles.flatMap((r) => r.permissions).find((p) => !auth.permissions.has(p.permissionKey as never));
      if (exceeding) throw Errors.forbidden('Cannot grant permissions you do not hold');
      if (!auth.user.allBranches && (data.allBranches || data.branchIds.some((b) => !auth.branchIds.includes(b)))) {
        throw Errors.forbidden('Cannot grant access to branches outside your scope');
      }
    }
    if (data.branchIds.length) {
      const count = await db.branch.count({ where: { id: { in: data.branchIds }, deletedAt: null } });
      if (count !== new Set(data.branchIds).size) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown branch');
    }
    return roles;
  }

  private async assertEmailFree(email: string, exceptId: string | undefined, db: Tx) {
    const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (existing && existing.id !== exceptId) throw Errors.conflict(ERROR_CODES.emailTaken, 'E-mail already in use');
  }

  private isSuperAdminRow(u: UserRow) {
    return u.roles.some((r) => r.role.key === SUPER_ADMIN_ROLE);
  }

  private async assertNotLastSuperAdmin(userId: string, db: Tx) {
    const others = await db.user.count({
      where: { id: { not: userId }, isActive: true, deletedAt: null, roles: { some: { role: { key: SUPER_ADMIN_ROLE } } } },
    });
    if (others === 0) throw Errors.conflict(ERROR_CODES.lastSuperAdmin, 'At least one active Super Administrator is required');
  }

  async create(auth: AuthContext, input: CreateUser, meta: RequestMeta): Promise<UserDto> {
    await this.license.assertLimit('users');
    const passwordHash = await this.passwords.hash(input.password);
    const branchIds = input.allBranches ? [] : input.branchIds;
    const user = await this.prisma.$transaction(async (tx) => {
      await this.assertEmailFree(input.email, undefined, tx);
      await this.assertAssignable(auth, { ...input, branchIds }, tx);
      const created = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          locale: input.locale,
          allBranches: input.allBranches,
          mustChangePassword: input.mustChangePassword,
          createdById: auth.user.id,
          roles: { create: [...new Set(input.roleIds)].map((roleId) => ({ roleId })) },
          branches: { create: [...new Set(branchIds)].map((branchId) => ({ branchId })) },
        },
        include: userInclude,
      });
      await this.audit.log(
        {
          action: AuditAction.userCreated,
          actorId: auth.user.id,
          entityType: 'user',
          entityId: created.id,
          meta,
          metadata: { roles: created.roles.map((r) => r.role.key ?? r.role.name) },
        },
        tx,
      );
      return created;
    });
    return toUserDto(user);
  }

  async update(auth: AuthContext, id: string, input: UpdateUser, meta: RequestMeta): Promise<UserDto> {
    const branchIds = input.allBranches ? [] : input.branchIds;
    const user = await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      const targetIsSuperAdmin = this.isSuperAdminRow(current);
      if (targetIsSuperAdmin && !auth.isSuperAdmin) {
        throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.superAdminOnly, 'Only a Super Administrator can modify this user');
      }
      const currentRoleIds = current.roles.map((r) => r.roleId).sort();
      const nextRoleIds = [...new Set(input.roleIds)].sort();
      const rolesChanged = currentRoleIds.join() !== nextRoleIds.join();
      if (id === auth.user.id && (rolesChanged || current.allBranches !== input.allBranches)) {
        throw Errors.conflict(ERROR_CODES.cannotModifySelf, 'You cannot change your own roles or branch access');
      }
      await this.assertEmailFree(input.email, id, tx);
      const roles = await this.assertAssignable(auth, { ...input, branchIds }, tx);
      if (targetIsSuperAdmin && !roles.some((r) => r.key === SUPER_ADMIN_ROLE)) {
        await this.assertNotLastSuperAdmin(id, tx);
      }
      await tx.userRole.deleteMany({ where: { userId: id, roleId: { notIn: nextRoleIds } } });
      await tx.userRole.createMany({ data: nextRoleIds.map((roleId) => ({ userId: id, roleId })), skipDuplicates: true });
      await tx.userBranch.deleteMany({ where: { userId: id } });
      if (branchIds.length) {
        await tx.userBranch.createMany({ data: [...new Set(branchIds)].map((branchId) => ({ userId: id, branchId })) });
      }
      const updated = await tx.user.update({
        where: { id },
        data: {
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          locale: input.locale,
          allBranches: input.allBranches,
        },
        include: userInclude,
      });
      await this.audit.log(
        {
          action: AuditAction.userUpdated,
          actorId: auth.user.id,
          entityType: 'user',
          entityId: id,
          meta,
          metadata: { rolesChanged, emailChanged: current.email !== input.email },
        },
        tx,
      );
      return updated;
    });
    return toUserDto(user);
  }

  async setActive(auth: AuthContext, id: string, active: boolean, meta: RequestMeta): Promise<UserDto> {
    if (id === auth.user.id) throw Errors.conflict(ERROR_CODES.cannotModifySelf, 'You cannot deactivate yourself');
    const user = await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      if (active && !current.isActive) await this.license.assertLimit('users');
      if (this.isSuperAdminRow(current)) {
        if (!auth.isSuperAdmin) {
          throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.superAdminOnly, 'Only a Super Administrator can modify this user');
        }
        if (!active) await this.assertNotLastSuperAdmin(id, tx);
      }
      const updated = await tx.user.update({
        where: { id },
        data: { isActive: active, ...(active ? { failedLoginCount: 0, lockedUntil: null } : {}) },
        include: userInclude,
      });
      if (!active) await this.sessions.revokeAllForUser(id, undefined, tx);
      await this.audit.log(
        { action: active ? AuditAction.userActivated : AuditAction.userDeactivated, actorId: auth.user.id, entityType: 'user', entityId: id, meta },
        tx,
      );
      return updated;
    });
    return toUserDto(user);
  }

  async resetPassword(auth: AuthContext, id: string, input: z.output<typeof resetUserPasswordSchema>, meta: RequestMeta) {
    if (id === auth.user.id) throw Errors.conflict(ERROR_CODES.cannotModifySelf, 'Use the change-password function');
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      const current = await this.findScoped(auth, id, tx);
      if (this.isSuperAdminRow(current) && !auth.isSuperAdmin) {
        throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.superAdminOnly, 'Only a Super Administrator can modify this user');
      }
      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: input.mustChangePassword,
          passwordChangedAt: new Date(),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await this.sessions.revokeAllForUser(id, undefined, tx);
      await this.audit.log({ action: AuditAction.userPasswordReset, actorId: auth.user.id, entityType: 'user', entityId: id, meta }, tx);
    });
  }
}
