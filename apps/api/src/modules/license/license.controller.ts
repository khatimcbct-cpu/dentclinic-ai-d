import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { activateLicenseSchema, type ActivateLicenseInput, type LicenseStatusDto, type LicenseSummaryDto } from '@dentclinic/shared';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import { LicenseExempt } from '../../common/decorators/license.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { LicenseService } from './license.service.js';
import { MaintenanceService } from './maintenance.service.js';

@ApiTags('Licence')
@LicenseExempt()
@Controller('license')
export class LicenseController {
  constructor(
    private readonly license: LicenseService,
    private readonly maintenance: MaintenanceService,
  ) {}

  /** Licence mode and usable options: every signed-in user (the web app shows a banner and hides options). */
  @Get('summary')
  async summary(): Promise<LicenseSummaryDto> {
    const s = await this.license.status();
    return { mode: s.mode, reason: s.reason, features: s.features, trialEndsAt: s.trialEndsAt, tokenExpiresAt: s.tokenExpiresAt, maintenance: !!this.maintenance.active };
  }

  @Get()
  @RequirePermissions('system.license')
  status(): Promise<LicenseStatusDto> {
    return this.license.status();
  }

  @Post('activate')
  @HttpCode(200)
  @RequirePermissions('system.license')
  activate(
    @Body({ schema: activateLicenseSchema }) input: ActivateLicenseInput,
    @CurrentAuth() auth: AuthContext,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LicenseStatusDto> {
    return this.license.activate(input.licenseKey, auth.user.id, meta);
  }

  @Post('check')
  @HttpCode(200)
  @RequirePermissions('system.license')
  check(): Promise<LicenseStatusDto> {
    return this.license.checkNow();
  }
}
