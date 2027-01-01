import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { installUpdateSchema, type InstallUpdateInput, type UpdateOverviewDto } from '@dentclinic/shared';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import { AllowReadOnly } from '../../common/decorators/license.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { UpdatesService } from './updates.service.js';

@ApiTags('Updates')
@AllowReadOnly()
@Controller('updates')
export class UpdatesController {
  constructor(private readonly updates: UpdatesService) {}

  @Get()
  @RequirePermissions('system.license')
  overview(): Promise<UpdateOverviewDto> {
    return this.updates.overview();
  }

  @Post('install')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @RequirePermissions('system.update')
  install(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: installUpdateSchema }) body: InstallUpdateInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UpdateOverviewDto> {
    return this.updates.install(auth, body.version, body.password, meta);
  }
}
