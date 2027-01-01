import { Module } from '@nestjs/common';
import { CommunicationsController, MessagingSettingsController, NotificationsController } from './communications.controller.js';
import { CommunicationsService } from './communications.service.js';
import { MessagingSettingsService } from './messaging-settings.service.js';
import { MessagingWorker } from './messaging.worker.js';
import { MessagingService } from './messaging.service.js';
import { NotificationsService } from './notifications.service.js';
import { WhatsappWebhookController } from './webhook.controller.js';
import { WhatsappClient } from './whatsapp.client.js';

@Module({
  controllers: [CommunicationsController, MessagingSettingsController, NotificationsController, WhatsappWebhookController],
  providers: [WhatsappClient, MessagingSettingsService, MessagingService, CommunicationsService, NotificationsService, MessagingWorker],
  exports: [MessagingService, MessagingSettingsService, NotificationsService],
})
export class CommunicationsModule {}
