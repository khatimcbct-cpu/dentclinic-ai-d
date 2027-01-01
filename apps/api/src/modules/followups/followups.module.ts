import { Module } from '@nestjs/common';
import { CommunicationsModule } from '../communications/communications.module.js';
import { FollowUpsController } from './followups.controller.js';
import { FollowUpsService } from './followups.service.js';

@Module({
  imports: [CommunicationsModule],
  controllers: [FollowUpsController],
  providers: [FollowUpsService],
  exports: [FollowUpsService],
})
export class FollowUpsModule {}
