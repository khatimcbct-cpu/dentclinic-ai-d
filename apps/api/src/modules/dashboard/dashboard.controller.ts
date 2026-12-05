import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { dashboardQuerySchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext } from '../../common/request-context.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Dashboard')
@ApiCookieAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @RequirePermissions('dashboard.view')
  @ApiZodQuery(dashboardQuerySchema)
  summary(@CurrentAuth() auth: AuthContext, @Query({ schema: dashboardQuerySchema }) q: z.output<typeof dashboardQuerySchema>) {
    return this.dashboard.summary(auth, q);
  }
}
