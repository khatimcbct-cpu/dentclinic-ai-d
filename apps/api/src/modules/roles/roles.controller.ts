import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { createRoleSchema, idSchema, updateRoleSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { RolesService } from './roles.service.js';

@ApiTags('Roles & permissions')
@ApiCookieAuth()
@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('permissions')
  @RequirePermissions('roles.view')
  permissions() {
    return this.roles.permissions();
  }

  @Get('roles')
  @RequirePermissions('roles.view')
  list() {
    return this.roles.list();
  }

  @Post('roles')
  @RequirePermissions('roles.manage')
  @ApiZodBody(createRoleSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: createRoleSchema }) body: z.output<typeof createRoleSchema>, @ReqMeta() meta: RequestMeta) {
    return this.roles.create(auth, body, meta);
  }

  @Put('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiZodBody(updateRoleSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateRoleSchema }) body: z.output<typeof updateRoleSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.roles.update(auth, id, body, meta);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @RequirePermissions('roles.manage')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.roles.remove(auth, id, meta);
  }
}
