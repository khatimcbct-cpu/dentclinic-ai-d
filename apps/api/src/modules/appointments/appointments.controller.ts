import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { appointmentListQuerySchema, appointmentSchema, appointmentStatusSchema, idSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { AppointmentsService } from './appointments.service.js';

@ApiTags('Appointments')
@ApiCookieAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @RequirePermissions('appointments.view')
  @ApiZodQuery(appointmentListQuerySchema)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: appointmentListQuerySchema }) q: z.output<typeof appointmentListQuerySchema>) {
    return this.appointments.list(auth, q);
  }

  @Get(':id')
  @RequirePermissions('appointments.view')
  get(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string) {
    return this.appointments.get(auth, id);
  }

  @Post()
  @RequirePermissions('appointments.create')
  @ApiZodBody(appointmentSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: appointmentSchema }) body: z.output<typeof appointmentSchema>, @ReqMeta() meta: RequestMeta) {
    return this.appointments.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('appointments.update')
  @ApiZodBody(appointmentSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: appointmentSchema }) body: z.output<typeof appointmentSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.appointments.update(auth, id, body, meta);
  }

  /** Confirm, check in, start, complete (or back to scheduled). */
  @Post(':id/status')
  @RequirePermissions('appointments.update')
  @ApiZodBody(appointmentStatusSchema)
  status(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: appointmentStatusSchema }) body: z.output<typeof appointmentStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.appointments.changeStatus(auth, id, body, meta, 'progress');
  }

  /** Cancel or mark as no-show. */
  @Post(':id/cancel')
  @RequirePermissions('appointments.cancel')
  @ApiZodBody(appointmentStatusSchema)
  cancel(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: appointmentStatusSchema }) body: z.output<typeof appointmentStatusSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.appointments.changeStatus(auth, id, body, meta, 'cancel');
  }
}
