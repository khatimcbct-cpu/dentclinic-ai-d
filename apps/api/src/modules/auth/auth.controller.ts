import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  changePasswordSchema,
  idSchema,
  loginSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type LoginInput,
  type SessionUser,
  type UpdateProfileInput,
} from '@dentclinic/shared';
import type { Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { ApiZodBody } from '../../common/decorators/api-schema.decorators.js';
import {
  AllowPasswordChangePending,
  CurrentAuth,
  Public,
  ReqMeta,
} from '../../common/decorators/auth.decorators.js';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { AccessService } from './access.service.js';
import { AuthService, toSessionUser } from './auth.service.js';
import { clearAuthCookies, setAuthCookies } from './cookies.js';
import { SessionService } from './session.service.js';
import { LicenseExempt } from '../../common/decorators/license.decorators.js';

@ApiTags('Authentication')
@LicenseExempt()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiZodBody(loginSchema)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const { token, csrfToken } = await this.auth.login(body, meta);
    setAuthCookies(res, this.config, token, csrfToken);
    const validated = await this.sessions.validate(token);
    if (!validated) throw Errors.unauthenticated();
    return toSessionUser(validated.auth);
  }

  @Post('logout')
  @HttpCode(204)
  @AllowPasswordChangePending()
  @ApiCookieAuth()
  async logout(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(auth, meta);
    clearAuthCookies(res, this.config);
  }

  @Get('me')
  @AllowPasswordChangePending()
  @ApiCookieAuth()
  me(@CurrentAuth() auth: AuthContext): SessionUser {
    return toSessionUser(auth);
  }

  @Post('change-password')
  @HttpCode(204)
  @AllowPasswordChangePending()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiCookieAuth()
  @ApiZodBody(changePasswordSchema)
  async changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.auth.changePassword(auth, body, meta);
  }

  @Patch('profile')
  @ApiCookieAuth()
  @ApiZodBody(updateProfileSchema)
  async updateProfile(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SessionUser> {
    await this.auth.updateProfile(auth, body, meta);
    return toSessionUser({ ...auth, user: { ...auth.user, ...body }, ...(await this.access.load(auth.user.id)) });
  }

  @Get('sessions')
  @ApiCookieAuth()
  listSessions(@CurrentAuth() auth: AuthContext) {
    return this.sessions.listActive(auth.user.id, auth.sessionId);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @ApiCookieAuth()
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    if (!(await this.auth.revokeSession(auth, id, meta))) throw Errors.notFound('Session');
  }
}
