import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import {
  createUserSchema,
  idSchema,
  resetUserPasswordSchema,
  updateUserSchema,
  userListQuerySchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiCookieAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users.view')
  @ApiZodQuery(userListQuerySchema)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: userListQuerySchema }) q: z.output<typeof userListQuerySchema>) {
    return this.users.list(auth, q);
  }

  @Get(':id')
  @RequirePermissions('users.view')
  get(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string) {
    return this.users.get(auth, id);
  }

  @Post()
  @RequirePermissions('users.create')
  @ApiZodBody(createUserSchema)
  create(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: createUserSchema }) body: z.output<typeof createUserSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('users.update')
  @ApiZodBody(updateUserSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateUserSchema }) body: z.output<typeof updateUserSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.update(auth, id, body, meta);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermissions('users.deactivate')
  deactivate(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.users.setActive(auth, id, false, meta);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermissions('users.deactivate')
  activate(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.users.setActive(auth, id, true, meta);
  }

  @Post(':id/reset-password')
  @HttpCode(204)
  @RequirePermissions('users.reset_password')
  @ApiZodBody(resetUserPasswordSchema)
  async resetPassword(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: resetUserPasswordSchema }) body: z.output<typeof resetUserPasswordSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.users.resetPassword(auth, id, body, meta);
  }
}
