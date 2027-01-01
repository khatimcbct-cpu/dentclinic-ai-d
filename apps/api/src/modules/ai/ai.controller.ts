import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { aiConsoleMessageSchema, aiConsoleStartSchema, aiConversationQuerySchema, aiSettingsSchema,
  aiModelsQuerySchema, idSchema, type AiStatusDto } from '@dentclinic/shared';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { AiConversationsService } from './ai-conversations.service.js';
import { AiSettingsService } from './ai-settings.service.js';
import { RequiresFeature } from '../../common/decorators/license.decorators.js';

/** Upper bound for multer; the configured AI_MAX_AUDIO_MB is enforced by the service. */
const UPLOAD_LIMIT = 25 * 1024 * 1024;

@ApiTags('AI receptionist')
@ApiCookieAuth()
@RequiresFeature('ai')
@Controller('ai')
export class AiController {
  constructor(
    private readonly settings: AiSettingsService,
    private readonly conversations: AiConversationsService,
  ) {}

  @Get('status')
  @RequirePermissions('ai.view')
  async status(): Promise<AiStatusDto> {
    const ai = await this.settings.active();
    return { enabled: Boolean(ai), transcription: Boolean(ai?.config.transcriptionModel) };
  }

  @Get('settings')
  @RequirePermissions('ai.configure')
  getSettings() {
    return this.settings.get();
  }

  @Put('settings')
  @RequirePermissions('ai.configure')
  @ApiZodBody(aiSettingsSchema)
  updateSettings(@CurrentAuth() auth: AuthContext, @Body({ schema: aiSettingsSchema }) body: z.output<typeof aiSettingsSchema>, @ReqMeta() meta: RequestMeta) {
    return this.settings.update(auth, body, meta);
  }

  @Post('settings/test')
  @HttpCode(200)
  @RequirePermissions('ai.configure')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  test(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta) {
    return this.settings.test(auth, meta);
  }

  /** POST: the key being typed travels in the body, never in a URL. */
  @Post('settings/models')
  @HttpCode(200)
  @RequirePermissions('ai.configure')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiZodBody(aiModelsQuerySchema)
  models(@Body({ schema: aiModelsQuerySchema }) body: z.output<typeof aiModelsQuerySchema>) {
    return this.settings.models(body);
  }

  @Get('conversations')
  @RequirePermissions('ai.view')
  @ApiZodQuery(aiConversationQuerySchema)
  list(@Query({ schema: aiConversationQuerySchema }) q: z.output<typeof aiConversationQuerySchema>) {
    return this.conversations.list(q);
  }

  @Get('conversations/:id')
  @RequirePermissions('ai.view')
  detail(@Param('id', { schema: idSchema }) id: string) {
    return this.conversations.detail(id);
  }

  @Post('conversations/:id/resume')
  @HttpCode(200)
  @RequirePermissions('ai.console')
  resume(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.conversations.resume(auth, id, meta);
  }

  @Post('conversations/:id/close')
  @HttpCode(200)
  @RequirePermissions('ai.console')
  close(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.conversations.close(auth, id, meta);
  }

  @Post('console')
  @RequirePermissions('ai.console')
  @ApiZodBody(aiConsoleStartSchema)
  start(@CurrentAuth() auth: AuthContext, @Body({ schema: aiConsoleStartSchema }) body: z.output<typeof aiConsoleStartSchema>, @ReqMeta() meta: RequestMeta) {
    return this.conversations.startConsole(auth, body, meta);
  }

  @Post('console/:id/messages')
  @HttpCode(200)
  @RequirePermissions('ai.console')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiZodBody(aiConsoleMessageSchema)
  message(@CurrentAuth() auth: AuthContext, @Param('id', { schema: idSchema }) id: string, @Body({ schema: aiConsoleMessageSchema }) body: z.output<typeof aiConsoleMessageSchema>) {
    return this.conversations.consoleMessage(auth, id, body.text);
  }

  @Post('console/transcribe')
  @HttpCode(200)
  @RequirePermissions('ai.console')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: UPLOAD_LIMIT, files: 1 } }))
  transcribe(@CurrentAuth() auth: AuthContext, @UploadedFile() file: { buffer: Buffer; mimetype: string; size: number } | undefined, @ReqMeta() meta: RequestMeta) {
    return this.conversations.transcribe(auth, file, meta);
  }
}
