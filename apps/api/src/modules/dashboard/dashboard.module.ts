import { Module } from '@nestjs/common';
import { ReportsModule } from '../reports/reports.module.js';
import { BranchesModule } from '../branches/branches.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({ imports: [BranchesModule, ReportsModule], controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
