import { Global, Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { LicenseController } from './license.controller.js';
import { LicenseService } from './license.service.js';
import { MaintenanceService } from './maintenance.service.js';

/** Global: the licence guard, the messaging worker and the AI receptionist read the licence. */
@Global()
@Module({
  imports: [AuditModule],
  controllers: [LicenseController],
  providers: [LicenseService, MaintenanceService],
  exports: [LicenseService, MaintenanceService],
})
export class LicenseModule {}
