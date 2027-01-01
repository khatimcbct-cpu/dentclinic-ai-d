import { Module } from '@nestjs/common';
import { CommunicationsModule } from '../communications/communications.module.js';
import { FollowUpsModule } from '../followups/followups.module.js';
import { CallsController, TelephonyController } from './telephony.controller.js';
import { TelephonySettingsService } from './telephony-settings.service.js';
import { TelephonyService } from './telephony.service.js';

@Module({
  imports: [CommunicationsModule, FollowUpsModule],
  controllers: [CallsController, TelephonyController],
  providers: [TelephonySettingsService, TelephonyService],
})
export class TelephonyModule {}
