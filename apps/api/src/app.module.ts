import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ConfigModule } from './config/config.module.js';
import type { AppConfig } from './config/env.js';
import { AuthGuard } from './common/guards/auth.guard.js';
import { LicenseGuard } from './common/guards/license.guard.js';
import { PermissionsGuard } from './common/guards/permissions.guard.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { AppointmentsModule } from './modules/appointments/appointments.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CommunicationsModule } from './modules/communications/communications.module.js';
import { BranchesModule } from './modules/branches/branches.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { FollowUpsModule } from './modules/followups/followups.module.js';
import { MarketingModule } from './modules/marketing/marketing.module.js';
import { TelephonyModule } from './modules/telephony/telephony.module.js';
import { LicenseModule } from './modules/license/license.module.js';
import { BackupsModule } from './modules/backups/backups.module.js';
import { UpdatesModule } from './modules/updates/updates.module.js';
import { FinanceModule } from './modules/finance/finance.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { PatientsModule } from './modules/patients/patients.module.js';
import { PractitionersModule } from './modules/practitioners/practitioners.module.js';
import { ResourcesModule } from './modules/resources/resources.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { SetupModule } from './modules/setup/setup.module.js';
import { SystemModule } from './modules/system.module.js';
import { UsersModule } from './modules/users/users.module.js';

/**
 * Root module (modular monolith). Each business module is self-contained
 * (controller + service + its own permissions) and registered here.
 */
@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        ThrottlerModule.forRoot({
          throttlers: [{ name: 'default', ttl: 60_000, limit: config.NODE_ENV === 'test' ? 10_000 : 300 }],
        }),
        PrismaModule,
        AuditModule,
        LicenseModule,
        AuthModule,
        SetupModule,
        UsersModule,
        RolesModule,
        SettingsModule,
        BranchesModule,
        PatientsModule,
        PractitionersModule,
        ResourcesModule,
        AppointmentsModule,
        CommunicationsModule,
        AiModule,
        FollowUpsModule,
        MarketingModule,
        TelephonyModule,
        FinanceModule,
        ReportsModule,
        DashboardModule,
        BackupsModule,
        UpdatesModule,
        SystemModule,
      ],
      providers: [
        // Order matters: rate limit → authenticate (+ CSRF) → authorise → licence / maintenance.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
        { provide: APP_GUARD, useClass: LicenseGuard },
      ],
    };
  }
}
