import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  backupNameSchema,
  backupSettingsSchema,
  passwordConfirmSchema,
  restoreBackupSchema,
  type BackupDto,
  type BackupOverviewDto,
  type BackupSettingsInput,
  type PasswordConfirmInput,
  type RestoreBackupInput,
} from '@dentclinic/shared';
import type { Response } from 'express';
import { CurrentAuth, ReqMeta, RequirePermissions } from '../../common/decorators/auth.decorators.js';
import { AllowReadOnly } from '../../common/decorators/license.decorators.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { BackupsService } from './backups.service.js';

// Exporting the clinic's data stays possible in licence read-only mode.
@ApiTags('Backups')
@AllowReadOnly()
@Controller('backups')
export class BackupsController {
  constructor(private readonly backups: BackupsService) {}

  @Get()
  @RequirePermissions('system.backup')
  overview(): Promise<BackupOverviewDto> {
    return this.backups.overview();
  }

  @Post()
  @RequirePermissions('system.backup')
  create(@CurrentAuth() auth: AuthContext, @ReqMeta() meta: RequestMeta): Promise<BackupDto> {
    return this.backups.createManual(auth, meta);
  }

  @Put('settings')
  @RequirePermissions('system.backup')
  settings(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: backupSettingsSchema }) body: BackupSettingsInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BackupOverviewDto> {
    return this.backups.setAutoDaily(auth, body.autoDaily, meta);
  }

  /** POST (not GET) because the user's password is required. */
  @Post(':name/download')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @RequirePermissions('system.backup')
  async download(
    @CurrentAuth() auth: AuthContext,
    @Param('name', { schema: backupNameSchema }) name: string,
    @Body({ schema: passwordConfirmSchema }) body: PasswordConfirmInput,
    @ReqMeta() meta: RequestMeta,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.backups.download(auth, name, body.password, meta);
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(file);
  }

  @Delete(':name')
  @HttpCode(204)
  @RequirePermissions('system.backup')
  async remove(
    @CurrentAuth() auth: AuthContext,
    @Param('name', { schema: backupNameSchema }) name: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.backups.remove(auth, name, meta);
  }

  @Post(':name/restore')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @RequirePermissions('system.restore')
  restore(
    @CurrentAuth() auth: AuthContext,
    @Param('name', { schema: backupNameSchema }) name: string,
    @Body({ schema: restoreBackupSchema }) body: RestoreBackupInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ safetyBackup: string }> {
    return this.backups.restore(auth, name, body.password, meta);
  }
}
