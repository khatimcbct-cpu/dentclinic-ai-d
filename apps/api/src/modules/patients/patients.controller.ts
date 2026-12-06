import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { idSchema, patientDuplicateQuerySchema, patientListQuerySchema, patientSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PatientsService } from './patients.service.js';

@ApiTags('Patients')
@ApiCookieAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @RequirePermissions('patients.view')
  @ApiZodQuery(patientListQuerySchema)
  list(@Query({ schema: patientListQuerySchema }) q: z.output<typeof patientListQuerySchema>) {
    return this.patients.list(q);
  }

  @Get('duplicates')
  @RequirePermissions('patients.view')
  @ApiZodQuery(patientDuplicateQuerySchema)
  duplicates(@Query({ schema: patientDuplicateQuerySchema }) q: z.output<typeof patientDuplicateQuerySchema>) {
    return this.patients.duplicates(q);
  }

  @Get(':id')
  @RequirePermissions('patients.view')
  get(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.patients.get(auth, id, meta);
  }

  @Post()
  @RequirePermissions('patients.create')
  @ApiZodBody(patientSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: patientSchema }) body: z.output<typeof patientSchema>, @ReqMeta() meta: RequestMeta) {
    return this.patients.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('patients.update')
  @ApiZodBody(patientSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: patientSchema }) body: z.output<typeof patientSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.patients.update(auth, id, body, meta);
  }

  @Post(':id/archive')
  @RequirePermissions('patients.archive')
  archive(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.patients.setArchived(auth, id, true, meta);
  }

  @Post(':id/restore')
  @RequirePermissions('patients.archive')
  restore(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.patients.setArchived(auth, id, false, meta);
  }
}
