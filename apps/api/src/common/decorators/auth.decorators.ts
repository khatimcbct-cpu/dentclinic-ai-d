import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '@dentclinic/shared';
import type { Request } from 'express';
import { requestMeta, type AuthContext, type RequestMeta } from '../request-context.js';

export const IS_PUBLIC = 'dc:isPublic';
export const REQUIRED_PERMISSIONS = 'dc:permissions';
export const ALLOW_PASSWORD_CHANGE_PENDING = 'dc:allowPasswordChangePending';

/** Route does not require an authenticated session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route requires every listed permission. */
export const RequirePermissions = (...permissions: PermissionKey[]) => SetMetadata(REQUIRED_PERMISSIONS, permissions);

/** Route stays reachable while the user must change their password. */
export const AllowPasswordChangePending = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING, true);

export const CurrentAuth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.auth) throw new Error('CurrentAuth used on a public route');
  return req.auth;
});

export const ReqMeta = createParamDecorator((_data: unknown, ctx: ExecutionContext): RequestMeta =>
  requestMeta(ctx.switchToHttp().getRequest<Request>()),
);
