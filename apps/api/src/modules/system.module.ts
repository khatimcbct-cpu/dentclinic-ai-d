import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { ReferenceController } from './reference/reference.controller.js';

@Module({ controllers: [HealthController, ReferenceController] })
export class SystemModule {}
