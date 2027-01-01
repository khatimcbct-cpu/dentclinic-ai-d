import { Controller, Get, HttpCode, HttpStatus, Logger, Post, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ERROR_CODES } from '@dentclinic/shared';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators.js';
import { AppError } from '../../common/errors.js';
import { safeEqual } from '../../common/utils/crypto.js';
import { MessagingSettingsService } from './messaging-settings.service.js';
import { MessagingService } from './messaging.service.js';
import { verifyWebhookSignature } from './whatsapp.client.js';
import { AllowReadOnly } from '../../common/decorators/license.decorators.js';

/**
 * WhatsApp Cloud API webhook (called by Meta, not by browsers).
 * GET: subscription handshake with the verify token. POST: events, accepted only
 * with a valid X-Hub-Signature-256 computed with the app secret over the raw body.
 */
@ApiExcludeController()
@SkipThrottle()
@Public()
@AllowReadOnly()
@Controller('webhooks/whatsapp')
export class WhatsappWebhookController {
  private readonly logger = new Logger(WhatsappWebhookController.name);

  constructor(
    private readonly settings: MessagingSettingsService,
    private readonly messaging: MessagingService,
  ) {}

  @Get()
  async verify(@Req() req: Request, @Res() res: Response): Promise<void> {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expected = await this.settings.verifyToken();
    if (mode === 'subscribe' && typeof token === 'string' && typeof challenge === 'string' && expected && safeEqual(token, expected)) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    res.status(403).type('text/plain').send('Forbidden');
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: Request & { rawBody?: Buffer }): Promise<{ received: true }> {
    const secret = await this.settings.appSecret();
    const raw = req.rawBody;
    if (!secret || !raw || !verifyWebhookSignature(raw, req.get('x-hub-signature-256'), secret)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, ERROR_CODES.unauthenticated, 'Invalid webhook signature');
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.validation, 'Invalid JSON');
    }
    const result = await this.messaging.handleWebhook(payload as Parameters<MessagingService['handleWebhook']>[0]);
    this.logger.debug(`Webhook: ${result.statuses} status update(s), ${result.messages} inbound message(s)`);
    return { received: true };
  }
}
