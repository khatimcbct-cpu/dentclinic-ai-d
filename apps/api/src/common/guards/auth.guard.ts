import { type CanActivate, type ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CSRF_COOKIE, CSRF_HEADER, ERROR_CODES, SESSION_COOKIE } from '@dentclinic/shared';
import type { Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { clearAuthCookies } from '../../modules/auth/cookies.js';
import { SessionService } from '../../modules/auth/session.service.js';
import { ALLOW_PASSWORD_CHANGE_PENDING, IS_PUBLIC } from '../decorators/auth.decorators.js';
import { AppError, Errors } from '../errors.js';
import { safeEqual, sha256 } from '../utils/crypto.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard:
 *  1. Rejects cross-origin state-changing requests (Origin/Referer check) — also on public routes.
 *  2. Resolves the server-side session from the HttpOnly cookie.
 *  3. Enforces the CSRF double-submit token bound to the session for unsafe methods.
 *  4. Blocks everything but password change while a password change is required.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly appOrigin: string;

  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.appOrigin = new URL(config.APP_URL).origin;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const unsafe = !SAFE_METHODS.has(req.method);

    if (unsafe) this.assertSameOrigin(req);

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const validated = token ? await this.sessions.validate(token) : null;
    if (!validated) {
      if (token) clearAuthCookies(res, this.config);
      throw Errors.unauthenticated();
    }

    if (unsafe) {
      const header = req.get(CSRF_HEADER) ?? '';
      const cookie = (req.cookies?.[CSRF_COOKIE] as string | undefined) ?? '';
      if (!header || !safeEqual(header, cookie) || !safeEqual(sha256(header), validated.csrfTokenHash)) {
        throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.csrf, 'Invalid CSRF token');
      }
    }

    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_PENDING, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (validated.auth.user.mustChangePassword && !allowPending) {
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.passwordChangeRequired, 'Password change required');
    }

    req.auth = validated.auth;
    return true;
  }

  private assertSameOrigin(req: Request): void {
    const origin = req.get('origin') ?? (req.get('referer') ? safeOrigin(req.get('referer')!) : undefined);
    if (origin && origin !== this.appOrigin) {
      throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.csrf, 'Cross-origin request rejected');
    }
  }
}

function safeOrigin(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return 'invalid';
  }
}
