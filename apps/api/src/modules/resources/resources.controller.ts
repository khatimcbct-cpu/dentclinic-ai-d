import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { appointmentTypeSchema, idSchema, roomSchema } from '@dentclinic/shared';
import { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { ResourcesService } from './resources.service.js';

const includeInactive = z.enum(['true', 'false']).optional().transform((v) => v === 'true');
const roomQuery = z.object({ branchId: idSchema.optional(), includeInactive });
const typeQuery = z.object({ includeInactive });

@ApiTags('Scheduling resources')
@ApiCookieAuth()
@Controller()
export class ResourcesController {
  constructor(private readonly resources: ResourcesService) {}

  @Get('rooms')
  @RequirePermissions('branches.view')
  @ApiZodQuery(roomQuery)
  listRooms(@CurrentAuth() auth: AuthContext, @Query({ schema: roomQuery }) q: z.output<typeof roomQuery>) {
    return this.resources.listRooms(auth, q);
  }

  @Post('rooms')
  @RequirePermissions('branches.manage')
  @ApiZodBody(roomSchema)
  createRoom(@CurrentAuth() auth: AuthContext, @Body({ schema: roomSchema }) body: z.output<typeof roomSchema>, @ReqMeta() meta: RequestMeta) {
    return this.resources.createRoom(auth, body, meta);
  }

  @Put('rooms/:id')
  @RequirePermissions('branches.manage')
  @ApiZodBody(roomSchema)
  updateRoom(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: roomSchema }) body: z.output<typeof roomSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.resources.updateRoom(auth, id, body, meta);
  }

  @Delete('rooms/:id')
  @HttpCode(204)
  @RequirePermissions('branches.manage')
  async removeRoom(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.resources.removeRoom(auth, id, meta);
  }

  @Get('appointment-types')
  @RequirePermissions('appointments.view')
  @ApiZodQuery(typeQuery)
  listTypes(@Query({ schema: typeQuery }) q: z.output<typeof typeQuery>) {
    return this.resources.listTypes(q.includeInactive);
  }

  @Post('appointment-types')
  @RequirePermissions('settings.update')
  @ApiZodBody(appointmentTypeSchema)
  createType(@CurrentAuth() auth: AuthContext, @Body({ schema: appointmentTypeSchema }) body: z.output<typeof appointmentTypeSchema>, @ReqMeta() meta: RequestMeta) {
    return this.resources.createType(auth, body, meta);
  }

  @Put('appointment-types/:id')
  @RequirePermissions('settings.update')
  @ApiZodBody(appointmentTypeSchema)
  updateType(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: appointmentTypeSchema }) body: z.output<typeof appointmentTypeSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.resources.updateType(auth, id, body, meta);
  }

  @Delete('appointment-types/:id')
  @HttpCode(204)
  @RequirePermissions('settings.update')
  async removeType(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.resources.removeType(auth, id, meta);
  }
}
