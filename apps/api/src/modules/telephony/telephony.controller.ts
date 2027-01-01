import { Body, Controller, Get, HttpCode, HttpStatus, Logger, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ERROR_CODES, callListQuerySchema, callLogSchema, idSchema, telephonyEventSchema, telephonySettingsSchema } from '@dentclinic/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-schema.decorators.js';
import { CurrentAuth, Public, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import { AppError } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { verifyTelephonyRequest } from './signature.js';
import { TelephonySettingsService } from './telephony-settings.service.js';
import { TelephonyService } from './telephony.service.js';
import { RequiresFeature } from '../../common/decorators/license.decorators.js';

@ApiTags('Telephony')
@ApiCookieAuth()
@Controller('calls')
export class CallsController {
  constructor(private readonly telephony: TelephonyService) {}

  @Get()
  @RequirePermissions('calls.view')
  @ApiZodQuery(callListQuerySchema)
  list(@Query({ schema: callListQuerySchema }) q: z.output<typeof callListQuerySchema>) {
    return this.telephony.list(q);
  }

  @Get('stats')
  @RequirePermissions('calls.view')
  stats() {
    return this.telephony.stats();
  }

  @Get(':id')
  @RequirePermissions('calls.view')
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.telephony.byId(id);
  }

  @Post()
  @RequirePermissions('calls.log')
  @ApiZodBody(callLogSchema)
  log(@CurrentAuth() auth: AuthContext, @Body({ schema: callLogSchema }) body: z.output<typeof callLogSchema>, @ReqMeta() meta: RequestMeta) {
    return this.telephony.log(auth, body, meta);
  }
}

@ApiTags('Telephony')
@ApiCookieAuth()
@RequiresFeature('telephony')
@Controller('telephony')
export class TelephonyController {
  private readonly logger = new Logger(TelephonyController.name);

  constructor(
    private readonly settings: TelephonySettingsService,
    private readonly telephony: TelephonyService,
  ) {}

  @Get('settings')
  @RequirePermissions('calls.configure')
  get() {
    return this.settings.get();
  }

  @Put('settings')
  @RequirePermissions('calls.configure')
  @ApiZodBody(telephonySettingsSchema)
  update(@CurrentAuth() auth: AuthContext, @Body({ schema: telephonySettingsSchema }) body: z.output<typeof telephonySettingsSchema>, @ReqMeta() meta: RequestMeta) {
    return this.settings.update(auth, body, meta);
  }

  @Post('settings/secret')
  @RequirePermissions('calls.configure')
  regenerate(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta) {
    return this.settings.regenerateSecret(auth, meta);
  }

  /**
   * Call events from the clinic's IP PBX (server to server, no browser session).
   * Authenticated with the webhook secret: HMAC signature or Bearer token.
   */
  @Post('events')
  @HttpCode(200)
  @Public()
  @SkipThrottle()
  @ApiExcludeEndpoint()
  async event(@Req() req: Request & { rawBody?: Buffer }): Promise<{ received: true; id: string | null }> {
    const active = await this.settings.activeSecret();
    if (!active) throw new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.telephonyDisabled, 'The telephony integration is disabled');
    const raw = req.rawBody;
    const ok =
      raw &&
      verifyTelephonyRequest(active.secret, raw, {
        timestamp: req.get('x-dentclinic-timestamp'),
        signature: req.get('x-dentclinic-signature'),
        authorization: req.get('authorization'),
      });
    if (!ok) throw new AppError(HttpStatus.UNAUTHORIZED, ERROR_CODES.telephonySignature, 'Invalid signature or secret');
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.validation, 'Invalid JSON');
    }
    const parsed = telephonyEventSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.validation,
        'Invalid call event',
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    const now = new Date();
    const result = await this.telephony.handleEvent(parsed.data, active.row.createMissedCallTasks, now);
    await this.settings.touch(now);
    this.logger.debug(`PBX event ${parsed.data.callId}: ${result ? (result.created ? 'recorded' : 'updated') : 'ignored (no external number)'}`);
    return { received: true, id: result?.id ?? null };
  }
}
