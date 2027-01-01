import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  BLOCKING_STATUSES,
  ERROR_CODES,
  type Paginated,
  type PatientDto,
  type PatientListItemDto,
  type PatientOutput,
  type PatientSummaryDto,
  type patientDuplicateQuerySchema,
  type patientListQuerySchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';

type ListQuery = z.output<typeof patientListQuerySchema>;
type DuplicateQuery = z.output<typeof patientDuplicateQuerySchema>;
type PatientRow = Prisma.PatientGetPayload<object>;

const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const dateOnly = (v: string | null) => (v ? new Date(`${v}T00:00:00Z`) : null);

export function toPatientSummary(p: PatientRow): PatientSummaryDto {
  return {
    id: p.id,
    fileNumber: p.fileNumber,
    firstName: p.firstName,
    lastName: p.lastName,
    firstNameAr: p.firstNameAr,
    lastNameAr: p.lastNameAr,
    sex: p.sex,
    dateOfBirth: isoDay(p.dateOfBirth),
    phone: p.phone ?? p.guardianPhone,
    isArchived: Boolean(p.archivedAt),
  };
}

/**
 * Turns a search term into conditions. Phone-like terms (digits) also match the
 * stored E.164 form: "0550 12 34" → "55012 34" digits → contains "5501234".
 */
function searchConditions(search: string | undefined): Prisma.PatientWhereInput[] {
  if (!search) return [];
  // A phone number typed with spaces ("0550 11 22") is one term.
  const terms = /^[\d\s+().-]+$/.test(search) ? [search.replace(/[^\d+]/g, '')] : search.split(/\s+/);
  return terms
    .filter(Boolean)
    .slice(0, 5)
    .map((term) => {
      const digits = term.replace(/[^\d]/g, '');
      const or: Prisma.PatientWhereInput[] = [
        { firstName: { contains: term } },
        { lastName: { contains: term } },
        { firstNameAr: { contains: term } },
        { lastNameAr: { contains: term } },
        { fileNumber: { contains: term.toUpperCase() } },
      ];
      if (digits.length >= 3) {
        const local = digits.replace(/^(00213|213|0)/, '');
        for (const field of ['phone', 'phoneSecondary', 'guardianPhone'] as const) or.push({ [field]: { contains: local } });
        or.push({ fileNumber: { contains: digits } });
      }
      return { OR: or };
    });
}

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: ListQuery): Promise<Paginated<PatientListItemDto>> {
    const where: Prisma.PatientWhereInput = {
      AND: [
        q.status === 'all' ? {} : { archivedAt: q.status === 'active' ? null : { not: null } },
        q.branchId ? { primaryBranchId: q.branchId } : {},
        ...searchConditions(q.search),
      ],
    };
    const now = new Date();
    const [total, rows] = await Promise.all([
      this.prisma.patient.count({ where }),
      this.prisma.patient.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          appointments: {
            where: { startAt: { gte: now }, status: { in: [...BLOCKING_STATUSES] } },
            orderBy: { startAt: 'asc' },
            take: 1,
            select: { startAt: true },
          },
        },
      }),
    ]);
    return {
      total,
      page: q.page,
      pageSize: q.pageSize,
      items: rows.map((r) => ({
        ...toPatientSummary(r),
        wilayaCode: r.wilayaCode,
        createdAt: r.createdAt.toISOString(),
        nextAppointmentAt: r.appointments[0]?.startAt.toISOString() ?? null,
      })),
    };
  }

  private async toDto(p: PatientRow, db: Tx | PrismaService = this.prisma): Promise<PatientDto> {
    const now = new Date();
    const [upcoming, completed, noShows, last] = await Promise.all([
      db.appointment.count({ where: { patientId: p.id, startAt: { gte: now }, status: { in: ['SCHEDULED', 'CONFIRMED'] } } }),
      db.appointment.count({ where: { patientId: p.id, status: 'COMPLETED' } }),
      db.appointment.count({ where: { patientId: p.id, status: 'NO_SHOW' } }),
      db.appointment.findFirst({ where: { patientId: p.id, status: 'COMPLETED' }, orderBy: { startAt: 'desc' }, select: { startAt: true } }),
    ]);
    return {
      ...toPatientSummary(p),
      phone: p.phone,
      phoneSecondary: p.phoneSecondary,
      email: p.email,
      wilayaCode: p.wilayaCode,
      commune: p.commune,
      address: p.address,
      preferredLocale: p.preferredLocale,
      insuranceType: p.insuranceType,
      insuranceNumber: p.insuranceNumber,
      guardianName: p.guardianName,
      guardianPhone: p.guardianPhone,
      source: p.source,
      referredBy: p.referredBy,
      notes: p.notes,
      primaryBranchId: p.primaryBranchId,
      smsConsentAt: p.smsConsentAt?.toISOString() ?? null,
      whatsappConsentAt: p.whatsappConsentAt?.toISOString() ?? null,
      marketingConsentAt: p.marketingConsentAt?.toISOString() ?? null,
      privacyNoticeAt: p.privacyNoticeAt?.toISOString() ?? null,
      archivedAt: p.archivedAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      stats: { upcomingAppointments: upcoming, completedAppointments: completed, noShows, lastVisitAt: last?.startAt.toISOString() ?? null },
    };
  }

  /** Reading a patient file is recorded in the audit log (access to personal data). */
  async get(auth: AuthContext, id: string, meta: RequestMeta): Promise<PatientDto> {
    const p = await this.prisma.patient.findUnique({ where: { id } });
    if (!p) throw Errors.notFound('Patient');
    await this.audit.log({ action: AuditAction.patientViewed, actorId: auth.user.id, entityType: 'patient', entityId: id, meta });
    return this.toDto(p);
  }

  /** Possible duplicates: same phone, same full name, or same last name and date of birth. */
  async duplicates(q: DuplicateQuery): Promise<PatientSummaryDto[]> {
    const or: Prisma.PatientWhereInput[] = [];
    if (q.phone) or.push({ phone: q.phone }, { guardianPhone: q.phone }, { phoneSecondary: q.phone });
    if (q.firstName && q.lastName) or.push({ firstName: q.firstName, lastName: q.lastName });
    if (q.lastName && q.dateOfBirth) or.push({ lastName: q.lastName, dateOfBirth: dateOnly(q.dateOfBirth) });
    if (!or.length) return [];
    const rows = await this.prisma.patient.findMany({
      where: { OR: or, ...(q.excludeId ? { id: { not: q.excludeId } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    return rows.map(toPatientSummary);
  }

  /** Next sequential file number. The row lock serialises concurrent creations. */
  private async nextFileNumber(tx: Tx): Promise<string> {
    const rows = await tx.$queryRaw<{ value: number }[]>`SELECT value FROM sequences WHERE name = 'patient' FOR UPDATE`;
    let value: number;
    if (rows.length === 0) {
      await tx.sequence.create({ data: { name: 'patient', value: 1 } });
      value = 1;
    } else {
      value = Number(rows[0]!.value) + 1;
      await tx.sequence.update({ where: { name: 'patient' }, data: { value } });
    }
    return `P-${String(value).padStart(6, '0')}`;
  }

  private async assertBranch(branchId: string | null, tx: Tx) {
    if (!branchId) return;
    const ok = await tx.branch.count({ where: { id: branchId, deletedAt: null } });
    if (!ok) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown branch');
  }

  private data(input: PatientOutput, current?: PatientRow) {
    const now = new Date();
    /** Keeps the original consent date when consent is unchanged. */
    const consent = (given: boolean, existing: Date | null | undefined) => (given ? (existing ?? now) : null);
    const { smsConsent, whatsappConsent, marketingConsent, privacyNoticeAcknowledged, dateOfBirth, ...rest } = input;
    return {
      ...rest,
      dateOfBirth: dateOnly(dateOfBirth),
      smsConsentAt: consent(smsConsent, current?.smsConsentAt),
      whatsappConsentAt: consent(whatsappConsent, current?.whatsappConsentAt),
      marketingConsentAt: consent(marketingConsent && whatsappConsent, current?.marketingConsentAt),
      privacyNoticeAt: consent(privacyNoticeAcknowledged, current?.privacyNoticeAt),
    };
  }

  async create(auth: AuthContext, input: PatientOutput, meta: RequestMeta): Promise<PatientDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertBranch(input.primaryBranchId, tx);
      const fileNumber = await this.nextFileNumber(tx);
      const created = await tx.patient.create({ data: { ...this.data(input), fileNumber, createdById: auth.user.id } });
      await this.audit.log({ action: AuditAction.patientCreated, actorId: auth.user.id, entityType: 'patient', entityId: created.id, meta, metadata: { fileNumber } }, tx);
      return created;
    });
    return this.toDto(row);
  }

  async update(auth: AuthContext, id: string, input: PatientOutput, meta: RequestMeta): Promise<PatientDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.patient.findUnique({ where: { id } });
      if (!current) throw Errors.notFound('Patient');
      if (current.archivedAt) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.patientArchived, 'Archived patients cannot be edited');
      await this.assertBranch(input.primaryBranchId, tx);
      const data = this.data(input, current);
      const changed = Object.keys(data).filter((k) => {
        const a = (current as Record<string, unknown>)[k];
        const b = (data as Record<string, unknown>)[k];
        return (a instanceof Date ? a.getTime() : a) !== (b instanceof Date ? b.getTime() : b);
      });
      const updated = await tx.patient.update({ where: { id }, data });
      // Only field names are logged, never their values (personal data).
      await this.audit.log({ action: AuditAction.patientUpdated, actorId: auth.user.id, entityType: 'patient', entityId: id, meta, metadata: { fields: changed } }, tx);
      return updated;
    });
    return this.toDto(row);
  }

  /** Archiving hides the patient from lists and booking; the record is kept. Future appointments are cancelled. */
  async setArchived(auth: AuthContext, id: string, archived: boolean, meta: RequestMeta): Promise<PatientDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.patient.findUnique({ where: { id } });
      if (!current) throw Errors.notFound('Patient');
      let cancelled = 0;
      if (archived) {
        const res = await tx.appointment.updateMany({
          where: { patientId: id, startAt: { gte: new Date() }, status: { in: ['SCHEDULED', 'CONFIRMED'] } },
          data: { status: 'CANCELLED', cancelReason: 'Patient archived', statusChangedAt: new Date() },
        });
        cancelled = res.count;
      }
      const updated = await tx.patient.update({ where: { id }, data: { archivedAt: archived ? (current.archivedAt ?? new Date()) : null } });
      await this.audit.log(
        {
          action: archived ? AuditAction.patientArchived : AuditAction.patientRestored,
          actorId: auth.user.id,
          entityType: 'patient',
          entityId: id,
          meta,
          ...(archived ? { metadata: { cancelledAppointments: cancelled } } : {}),
        },
        tx,
      );
      return updated;
    });
    return this.toDto(row);
  }
}
