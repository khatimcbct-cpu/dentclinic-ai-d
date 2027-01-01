import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import {
  contactLogSchema,
  conversationQuerySchema,
  idSchema,
  messageListQuerySchema,
  messageTemplateSchema,
  sendTemplateSchema,
  sendTextSchema,
  whatsappSettingsSchema,
  type MessagingStatusDto,
} from '@dentclinic/shared';
import { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { CommunicationsService } from './communications.service.js';
import { MessagingSettingsService } from './messaging-settings.service.js';
import { MessagingService } from './messaging.service.js';
import { NotificationsService } from './notifications.service.js';
import { AllowReadOnly, RequiresFeature } from '../../common/decorators/license.decorators.js';

@ApiTags('Communications')
@ApiCookieAuth()
@Controller('communications')
export class CommunicationsController {
  constructor(
    private readonly communications: CommunicationsService,
    private readonly messaging: MessagingService,
    private readonly settings: MessagingSettingsService,
  ) {}

  @Get('status')
  @RequirePermissions('communications.view')
  async status(): Promise<MessagingStatusDto> {
    return { whatsappEnabled: Boolean(await this.settings.active()) };
  }

  @Get('templates')
  @RequirePermissions('communications.send')
  async activeTemplates() {
    return (await this.settings.listTemplates()).filter((t) => t.isActive);
  }

  @Get('conversations')
  @RequirePermissions('communications.view')
  @ApiZodQuery(conversationQuerySchema)
  conversations(@Query({ schema: conversationQuerySchema }) q: z.output<typeof conversationQuerySchema>) {
    return this.communications.conversations(q);
  }

  @Get('messages')
  @RequirePermissions('communications.view')
  @ApiZodQuery(messageListQuerySchema)
  thread(@Query({ schema: messageListQuerySchema }) q: z.output<typeof messageListQuerySchema>) {
    return this.communications.thread(q);
  }

  @Post('messages/template')
  @RequiresFeature('whatsapp')
  @RequirePermissions('communications.send')
  @ApiZodBody(sendTemplateSchema)
  async sendTemplate(@CurrentAuth() auth: AuthContext, @Body({ schema: sendTemplateSchema }) body: z.output<typeof sendTemplateSchema>, @ReqMeta() meta: RequestMeta) {
    const m = await this.messaging.sendTemplate(auth, body, meta);
    return this.communications.byId(m.id);
  }

  @Post('messages/text')
  @RequiresFeature('whatsapp')
  @RequirePermissions('communications.send')
  @ApiZodBody(sendTextSchema)
  async sendText(@CurrentAuth() auth: AuthContext, @Body({ schema: sendTextSchema }) body: z.output<typeof sendTextSchema>, @ReqMeta() meta: RequestMeta) {
    const m = await this.messaging.sendText(auth, body, meta);
    return this.communications.byId(m.id);
  }

  @Post('logs')
  @RequirePermissions('communications.send')
  @ApiZodBody(contactLogSchema)
  log(@CurrentAuth() auth: AuthContext, @Body({ schema: contactLogSchema }) body: z.output<typeof contactLogSchema>, @ReqMeta() meta: RequestMeta) {
    return this.communications.logContact(auth, body, meta);
  }
}

@ApiTags('Communications')
@ApiCookieAuth()
@RequiresFeature('whatsapp')
@Controller('messaging')
export class MessagingSettingsController {
  constructor(private readonly settings: MessagingSettingsService) {}

  @Get('settings')
  @RequirePermissions('communications.configure')
  get() {
    return this.settings.get();
  }

  @Put('settings')
  @RequirePermissions('communications.configure')
  @ApiZodBody(whatsappSettingsSchema)
  update(@CurrentAuth() auth: AuthContext, @Body({ schema: whatsappSettingsSchema }) body: z.output<typeof whatsappSettingsSchema>, @ReqMeta() meta: RequestMeta) {
    return this.settings.update(auth, body, meta);
  }

  @Post('settings/verify-token')
  @RequirePermissions('communications.configure')
  regenerate(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta) {
    return this.settings.regenerateVerifyToken(auth, meta);
  }

  @Post('test')
  @HttpCode(200)
  @RequirePermissions('communications.configure')
  test(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta) {
    return this.settings.test(auth, meta);
  }

  @Get('templates')
  @RequirePermissions('communications.configure')
  templates() {
    return this.settings.listTemplates();
  }

  @Post('templates')
  @RequirePermissions('communications.configure')
  @ApiZodBody(messageTemplateSchema)
  createTemplate(@CurrentAuth() auth: AuthContext, @Body({ schema: messageTemplateSchema }) body: z.output<typeof messageTemplateSchema>, @ReqMeta() meta: RequestMeta) {
    return this.settings.createTemplate(auth, body, meta);
  }

  @Put('templates/:id')
  @RequirePermissions('communications.configure')
  @ApiZodBody(messageTemplateSchema)
  updateTemplate(
    @CurrentAuth() auth: AuthContext,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: messageTemplateSchema }) body: z.output<typeof messageTemplateSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.settings.updateTemplate(auth, id, body, meta);
  }

  @Delete('templates/:id')
  @HttpCode(204)
  @RequirePermissions('communications.configure')
  async removeTemplate(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    await this.settings.removeTemplate(auth, id, meta);
  }
}

const notificationQuery = z.object({ unreadOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true') });

/** Personal notifications: every authenticated user sees only their own. */
@ApiTags('Notifications')
@ApiCookieAuth()
@AllowReadOnly()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiZodQuery(notificationQuery)
  list(@CurrentAuth() auth: AuthContext, @Query({ schema: notificationQuery }) q: z.output<typeof notificationQuery>) {
    return this.notifications.list(auth.user.id, q.unreadOnly);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentAuth() auth: AuthContext) {
    await this.notifications.markAllRead(auth.user.id);
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string) {
    await this.notifications.markRead(auth.user.id, id);
  }
}
