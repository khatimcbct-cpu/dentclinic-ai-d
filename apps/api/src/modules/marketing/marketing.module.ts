import { Module } from '@nestjs/common';
import { CommunicationsModule } from '../communications/communications.module.js';
import { CampaignsController } from './campaigns.controller.js';
import { CampaignsService } from './campaigns.service.js';

@Module({
  imports: [CommunicationsModule],
  controllers: [CampaignsController],
  providers: [CampaignsService],
})
export class MarketingModule {}
