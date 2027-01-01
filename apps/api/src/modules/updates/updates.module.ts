import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { BackupsModule } from '../backups/backups.module.js';
import { UpdatesController } from './updates.controller.js';
import { RESTART, UpdatesService, defaultRestart } from './updates.service.js';

@Module({
  imports: [AuditModule, BackupsModule],
  controllers: [UpdatesController],
  providers: [UpdatesService, { provide: RESTART, useValue: defaultRestart }],
})
export class UpdatesModule {}
