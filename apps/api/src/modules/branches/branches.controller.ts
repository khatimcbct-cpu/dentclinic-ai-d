import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { branchSchema, idSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { BranchesService } from './branches.service.js';

@ApiTags('Branches')
@ApiCookieAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @RequirePermissions('branches.view')
  list(@CurrentAuth() auth: AuthContext) {
    return this.branches.list(auth);
  }

  @Post()
  @RequirePermissions('branches.manage')
  @ApiZodBody(branchSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: branchSchema }) body: z.output<typeof branchSchema>, @ReqMeta() meta: RequestMeta) {
    return this.branches.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('branches.manage')
  @ApiZodBody(branchSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: branchSchema }) body: z.output<typeof branchSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.branches.update(auth, id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('branches.manage')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.branches.remove(auth, id, meta);
  }
}
