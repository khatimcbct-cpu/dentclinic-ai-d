import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey } from '@dentclinic/shared';
import type { Request } from 'express';
import { REQUIRED_PERMISSIONS } from '../decorators/auth.decorators.js';
import { Errors } from '../errors.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(REQUIRED_PERMISSIONS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const { auth } = context.switchToHttp().getRequest<Request>();
    if (!auth) throw Errors.unauthenticated();
    if (auth.isSuperAdmin || required.every((p) => auth.permissions.has(p))) return true;
    throw Errors.forbidden();
  }
}
