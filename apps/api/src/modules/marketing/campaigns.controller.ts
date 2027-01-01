import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { campaignListQuerySchema, campaignPreviewSchema, campaignSchema, idSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { CampaignsService } from './campaigns.service.js';
import { RequiresFeature } from '../../common/decorators/license.decorators.js';

@ApiTags('Marketing')
@ApiCookieAuth()
@RequiresFeature('marketing')
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @RequirePermissions('marketing.view')
  @ApiZodQuery(campaignListQuerySchema)
  list(@Query({ schema: campaignListQuerySchema }) q: z.output<typeof campaignListQuerySchema>) {
    return this.campaigns.list(q);
  }

  @Get('templates')
  @RequirePermissions('marketing.view')
  templates() {
    return this.campaigns.templates();
  }

  @Post('preview')
  @HttpCode(200)
  @RequirePermissions('marketing.view')
  @ApiZodBody(campaignPreviewSchema)
  preview(@Body({ schema: campaignPreviewSchema }) body: z.output<typeof campaignPreviewSchema>) {
    return this.campaigns.preview(body.segment);
  }

  @Get(':id')
  @RequirePermissions('marketing.view')
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.campaigns.byId(id);
  }

  @Post()
  @RequirePermissions('marketing.manage')
  @ApiZodBody(campaignSchema)
  create(@CurrentAuth() auth: AuthContext, @Body({ schema: campaignSchema }) body: z.output<typeof campaignSchema>, @ReqMeta() meta: RequestMeta) {
    return this.campaigns.create(auth, body, meta);
  }

  @Put(':id')
  @RequirePermissions('marketing.manage')
  @ApiZodBody(campaignSchema)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: campaignSchema }) body: z.output<typeof campaignSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.campaigns.update(auth, id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('marketing.manage')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.campaigns.remove(auth, id, meta);
  }

  @Post(':id/launch')
  @HttpCode(200)
  @RequirePermissions('marketing.manage')
  launch(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.campaigns.launch(auth, id, meta);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('marketing.manage')
  cancel(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.campaigns.cancel(auth, id, meta);
  }
}
