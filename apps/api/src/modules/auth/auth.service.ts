import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type ChangePasswordInput,
  type LoginInput,
  type SessionUser,
  type UpdateProfileInput,
} from '@dentclinic/shared';
import { AppError } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export function toSessionUser(auth: AuthContext): SessionUser {
  return {
    id: auth.user.id,
    email: auth.user.email,
    firstName: auth.user.firstName,
    lastName: auth.user.lastName,
    locale: auth.user.locale,
    roles: auth.roles,
    permissions: [...auth.permissions].sort(),
    isSuperAdmin: auth.isSuperAdmin,
    allBranches: auth.user.allBranches,
    branchIds: auth.branchIds,
    mustChangePassword: auth.user.mustChangePassword,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginInput, meta: RequestMeta) {
    const invalid = () =>
      new AppError(HttpStatus.UNAUTHORIZED, ERROR_CODES.invalidCredentials, 'Invalid e-mail or password');
    const user = await this.prisma.user.findFirst({ where: { email: input.email, deletedAt: null } });

    if (!user) {
      await this.passwords.verifyDummy(input.password);
      await this.audit.log({ action: AuditAction.loginFailed, meta, metadata: { reason: 'unknown_email' } });
      throw invalid();
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.audit.log({ action: AuditAction.loginFailed, actorId: user.id, meta, metadata: { reason: 'locked' } });
      throw new AppError(HttpStatus.UNAUTHORIZED, ERROR_CODES.accountLocked, 'Account temporarily locked');
    }

    const ok = await this.passwords.verify(user.passwordHash, input.password);
    if (!ok) {
      const failed = user.failedLoginCount + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: lock ? 0 : failed,
          lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : user.lockedUntil,
        },
      });
      await this.audit.log({
        action: AuditAction.loginFailed,
        actorId: user.id,
        meta,
        metadata: { reason: 'bad_password', locked: lock },
      });
      throw invalid();
    }

    if (!user.isActive) {
      await this.audit.log({ action: AuditAction.loginFailed, actorId: user.id, meta, metadata: { reason: 'inactive' } });
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.accountInactive, 'Account is deactivated');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      });
      const s = await this.sessions.create(user.id, meta, tx);
      await this.audit.log({ action: AuditAction.loginSuccess, actorId: user.id, entityType: 'session', entityId: s.session.id, meta }, tx);
      return s;
    });
    return { token: created.token, csrfToken: created.csrfToken };
  }

  async logout(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(auth.sessionId);
    await this.audit.log({ action: AuditAction.logout, actorId: auth.user.id, entityType: 'session', entityId: auth.sessionId, meta });
  }

  async changePassword(auth: AuthContext, input: ChangePasswordInput, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } });
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.currentPasswordWrong, 'Current password is incorrect');
    }
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() },
      });
      // Sign out every other device.
      await this.sessions.revokeAllForUser(user.id, auth.sessionId, tx);
      await this.audit.log({ action: AuditAction.passwordChanged, actorId: user.id, entityType: 'user', entityId: user.id, meta }, tx);
    });
  }

  async updateProfile(auth: AuthContext, input: UpdateProfileInput, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: auth.user.id }, data: input });
      await this.audit.log({ action: AuditAction.profileUpdated, actorId: auth.user.id, entityType: 'user', entityId: auth.user.id, meta }, tx);
    });
  }

  async revokeSession(auth: AuthContext, sessionId: string, meta: RequestMeta): Promise<boolean> {
    const revoked = await this.sessions.revoke(sessionId, auth.user.id);
    if (revoked) {
      await this.audit.log({ action: AuditAction.sessionRevoked, actorId: auth.user.id, entityType: 'session', entityId: sessionId, meta });
    }
    return revoked;
  }
}
