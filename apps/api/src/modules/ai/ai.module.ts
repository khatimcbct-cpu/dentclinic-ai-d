import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { CommunicationsModule } from '../communications/communications.module.js';
import { AiController } from './ai.controller.js';
import { AiClient } from './ai.client.js';
import { AiConversationsService } from './ai-conversations.service.js';
import { AiSettingsService } from './ai-settings.service.js';
import { AiWhatsappService } from './ai-whatsapp.service.js';
import { ReceptionistService } from './receptionist.service.js';

@Module({
  imports: [AppointmentsModule, CommunicationsModule],
  controllers: [AiController],
  providers: [AiClient, AiSettingsService, ReceptionistService, AiConversationsService, AiWhatsappService],
  exports: [AiSettingsService],
})
export class AiModule {}
