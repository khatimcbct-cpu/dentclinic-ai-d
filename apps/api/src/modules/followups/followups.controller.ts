import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { followUpRuleSchema, idSchema, taskCloseSchema, taskCreateSchema, taskListQuerySchema, taskUpdateSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { FollowUpsService } from './followups.service.js';

@ApiTags('Follow-ups')
@ApiCookieAuth()
@Controller('follow-ups')
export class FollowUpsController {
  constructor(private readonly followUps: FollowUpsService) {}

  @Get('rules')
  @RequirePermissions('followups.view')
  rules() {
    return this.followUps.listRules();
  }

  @Post('rules')
  @RequirePermissions('followups.configure')
  @ApiZodBody(followUpRuleSchema)
  createRule(@CurrentAuth() auth: AuthContext, @Body({ schema: followUpRuleSchema }) body: z.output<typeof followUpRuleSchema>, @ReqMeta() meta: RequestMeta) {
    return this.followUps.createRule(auth, body, meta);
  }

  @Put('rules/:id')
  @RequirePermissions('followups.configure')
  @ApiZodBody(followUpRuleSchema)
  updateRule(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: followUpRuleSchema }) body: z.output<typeof followUpRuleSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.followUps.updateRule(auth, id, body, meta);
  }

  @Delete('rules/:id')
  @HttpCode(204)
  @RequirePermissions('followups.configure')
  async deleteRule(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.followUps.deleteRule(auth, id, meta);
  }

  @Get('tasks')
  @RequirePermissions('followups.view')
  @ApiZodQuery(taskListQuerySchema)
  tasks(@CurrentAuth() auth: AuthContext, @Query({ schema: taskListQuerySchema }) q: z.output<typeof taskListQuerySchema>) {
    return this.followUps.list(auth, q);
  }

  @Get('tasks/summary')
  @RequirePermissions('followups.view')
  summary(@CurrentAuth() auth: AuthContext) {
    return this.followUps.summary(auth);
  }

  @Get('assignees')
  @RequirePermissions('followups.manage')
  assignees() {
    return this.followUps.assignees();
  }

  @Get('tasks/:id')
  @RequirePermissions('followups.view')
  task(@Param('id', { schema: idSchema }) id: string) {
    return this.followUps.byId(id);
  }

  @Post('tasks')
  @RequirePermissions('followups.manage')
  @ApiZodBody(taskCreateSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: taskCreateSchema }) body: z.output<typeof taskCreateSchema>, @ReqMeta() meta: RequestMeta) {
    return this.followUps.create(auth, body, meta);
  }

  @Put('tasks/:id')
  @RequirePermissions('followups.manage')
  @ApiZodBody(taskUpdateSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: taskUpdateSchema }) body: z.output<typeof taskUpdateSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.followUps.update(auth, id, body, meta);
  }

  @Post('tasks/:id/close')
  @HttpCode(200)
  @RequirePermissions('followups.manage')
  @ApiZodBody(taskCloseSchema)
  close(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: taskCloseSchema }) body: z.output<typeof taskCloseSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.followUps.close(auth, id, body, meta);
  }
}
