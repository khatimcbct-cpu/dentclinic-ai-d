import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { idSchema, practitionerSchema } from '@dentclinic/shared';
import { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PractitionersService } from './practitioners.service.js';

const listQuery = z.object({
  includeInactive: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  branchId: idSchema.optional(),
});

@ApiTags('Practitioners')
@ApiCookieAuth()
@Controller('practitioners')
export class PractitionersController {
  constructor(private readonly practitioners: PractitionersService) {}

  @Get()
  @RequirePermissions('practitioners.view')
  @ApiZodQuery(listQuery)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: listQuery }) q: z.output<typeof listQuery>) {
    return this.practitioners.list(auth, q);
  }

  @Post()
  @RequirePermissions('practitioners.manage')
  @ApiZodBody(practitionerSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: practitionerSchema }) body: z.output<typeof practitionerSchema>, @ReqMeta() meta: RequestMeta) {
    return this.practitioners.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('practitioners.manage')
  @ApiZodBody(practitionerSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: practitionerSchema }) body: z.output<typeof practitionerSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.practitioners.update(auth, id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('practitioners.manage')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.practitioners.remove(auth, id, meta);
  }
}
