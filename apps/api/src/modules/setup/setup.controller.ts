import { Body, Controller, Get, Inject, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { setupSchema, type SessionUser, type SetupStatus } from '@dentclinic/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { ApiZodBody } from '../../common/decorators/api-schema.decorators.js';
import { Public, ReqMeta } from '../../common/decorators/auth.decorators.js';
import { Errors } from '../../common/errors.js';
import type { RequestMeta } from '../../common/request-context.js';
import { toSessionUser } from '../auth/auth.service.js';
import { setAuthCookies } from '../auth/cookies.js';
import { SessionService } from '../auth/session.service.js';
import { SetupService } from './setup.service.js';
import { LicenseExempt } from '../../common/decorators/license.decorators.js';

@ApiTags('Setup')
@Public()
@LicenseExempt()
@Controller('setup')
export class SetupController {
  constructor(
    private readonly setup: SetupService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('status')
  async status(): Promise<SetupStatus> {
    return { setupRequired: await this.setup.isSetupRequired() };
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiZodBody(setupSchema)
  async complete(
    @Body({ schema: setupSchema }) body: z.output<typeof setupSchema>,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const { token, csrfToken } = await this.setup.completeWithToken(body, meta);
    setAuthCookies(res, this.config, token, csrfToken);
    const validated = await this.sessions.validate(token);
    if (!validated) throw Errors.unauthenticated();
    return toSessionUser(validated.auth);
  }
}
