import { Injectable } from '@nestjs/common';
import {
  DEFAULT_WORKING_HOURS,
  workingHoursSchema,
  type clinicSettingsSchema,
  type ClinicSettingsDto,
  type PublicClinicInfo,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';

type SettingsInput = z.output<typeof clinicSettingsSchema>;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  async get(): Promise<ClinicSettingsDto> {
    const s = await this.prisma.clinicSettings.findUnique({ where: { id: 1 } });
    if (!s) throw Errors.notFound('Clinic settings');
    const hours = workingHoursSchema.safeParse(s.workingHours);
    return {
      installationId: s.installationId,
      name: s.name,
      legalName: s.legalName,
      phone: s.phone,
      email: s.email,
      website: s.website,
      wilayaCode: s.wilayaCode,
      commune: s.commune,
      address: s.address,
      nif: s.nif,
      nis: s.nis,
      rc: s.rc,
      articleImposition: s.articleImposition,
      defaultLocale: s.defaultLocale,
      timezone: 'Africa/Algiers',
      currency: 'DZD',
      defaultAppointmentMinutes: s.defaultAppointmentMinutes,
      workingHours: hours.success ? hours.data : DEFAULT_WORKING_HOURS,
      sessionIdleMinutes: s.sessionIdleMinutes,
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  async getPublic(): Promise<PublicClinicInfo | null> {
    const s = await this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { name: true, defaultLocale: true } });
    return s ? { name: s.name, defaultLocale: s.defaultLocale } : null;
  }

  async update(auth: AuthContext, input: SettingsInput, meta: RequestMeta): Promise<ClinicSettingsDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.clinicSettings.findUnique({ where: { id: 1 } });
      if (!before) throw Errors.notFound('Clinic settings');
      const { timezone: _tz, currency: _cur, ...data } = input;
      await tx.clinicSettings.update({ where: { id: 1 }, data });
      const changed = Object.keys(data).filter(
        (k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((data as Record<string, unknown>)[k]),
      );
      await this.audit.log(
        { action: AuditAction.settingsUpdated, actorId: auth.user.id, entityType: 'clinic_settings', entityId: '1', meta, metadata: { changed } },
        tx,
      );
    });
    this.sessions.invalidateSettingsCache();
    return this.get();
  }
}
