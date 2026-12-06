import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { clinicSettingsSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, Public, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Clinic settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Minimal, non-sensitive clinic info for the sign-in page. */
  @Public()
  @Get('public')
  getPublic() {
    return this.settings.getPublic();
  }

  /** Opening hours and default duration, needed by everyone who uses the calendar. */
  @Get('schedule')
  @ApiCookieAuth()
  @RequirePermissions('appointments.view')
  async schedule() {
    const s = await this.settings.get();
    return { workingHours: s.workingHours, defaultAppointmentMinutes: s.defaultAppointmentMinutes, timezone: s.timezone };
  }

  @Get()
  @ApiCookieAuth()
  @RequirePermissions('settings.view')
  get() {
    return this.settings.get();
  }

  @Put()
  @ApiCookieAuth()
  @RequirePermissions('settings.update')
  @ApiZodBody(clinicSettingsSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: clinicSettingsSchema }) body: z.output<typeof clinicSettingsSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.settings.update(auth, body, meta);
  }
}
