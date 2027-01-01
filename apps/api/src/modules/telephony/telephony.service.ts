import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  localIsoDate,
  normalizeCallerNumber,
  type CallLogDto,
  type CallStatsDto,
  type Paginated,
  type callListQuerySchema,
  type callLogSchema,
  type telephonyEventSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { endOfLocalDayExclusive, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { contactPhone } from '../communications/messaging.service.js';
import { NotificationsService } from '../communications/notifications.service.js';
import { FollowUpsService } from '../followups/followups.service.js';

const include = {
  patient: { select: { firstName: true, lastName: true, fileNumber: true } },
  handledBy: { select: { firstName: true, lastName: true } },
  tasks: { where: { status: 'OPEN' }, select: { id: true }, take: 1 },
} satisfies Prisma.CallLogInclude;
type CallRow = Prisma.CallLogGetPayload<{ include: typeof include }>;

const toDto = (c: CallRow): CallLogDto => ({
  id: c.id,
  direction: c.direction,
  status: c.status,
  source: c.source,
  phone: c.phone,
  patientId: c.patientId,
  patientName: c.patient ? `${c.patient.lastName} ${c.patient.firstName}` : null,
  fileNumber: c.patient?.fileNumber ?? null,
  startedAt: c.startedAt.toISOString(),
  durationSec: c.durationSec,
  extension: c.extension,
  note: c.note,
  handledBy: c.handledBy ? `${c.handledBy.firstName} ${c.handledBy.lastName}` : null,
  openTaskId: c.tasks[0]?.id ?? null,
});

/** An unanswered inbound call: the patient should be called back. */
const isMissed = (direction: string, status: string) => direction === 'INBOUND' && status !== 'ANSWERED';

/** Call log: calls entered by staff and calls reported by the clinic's IP PBX. */
@Injectable()
export class TelephonyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly followUps: FollowUpsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** The patient using this number, when exactly one active patient does (shared family numbers stay unassigned). */
  async matchPatient(phone: string): Promise<{ id: string; firstName: string; lastName: string } | null> {
    const rows = await this.prisma.patient.findMany({
      where: { archivedAt: null, OR: [{ phone }, { guardianPhone: phone }, { phoneSecondary: phone }] },
      select: { id: true, firstName: true, lastName: true },
      take: 2,
    });
    return rows.length === 1 ? rows[0]! : null;
  }

  /** Missed inbound call: call-back task (optional) and a notification. */
  private async onMissed(call: { id: string; phone: string; startedAt: Date }, patient: { id: string; firstName: string; lastName: string } | null, createTask: boolean) {
    if (createTask) {
      await this.followUps.createSystemTask({
        type: 'CALL_BACK',
        title: '',
        patientId: patient?.id ?? null,
        phone: patient ? null : call.phone,
        callLogId: call.id,
        dueAt: call.startedAt,
        dedupeKey: `call:${call.id}`,
      });
    }
    await this.notifications.notifyPermission('calls.view', 'MISSED_CALL', { name: patient ? `${patient.lastName} ${patient.firstName}` : call.phone }, '/calls');
  }

  /** An answered outbound call to a number closes its open call-back tasks. */
  private async closeCallbacks(phone: string, userId: string | null, at: Date) {
    await this.prisma.followUpTask.updateMany({
      where: { status: 'OPEN', type: 'CALL_BACK', OR: [{ phone }, { callLog: { phone } }] },
      data: { status: 'DONE', completedAt: at, completedById: userId },
    });
  }

  /** Event from the PBX. Idempotent: the same callId updates the same entry. */
  async handleEvent(input: z.output<typeof telephonyEventSchema>, createMissedTasks: boolean, now = new Date()): Promise<{ id: string; created: boolean } | null> {
    const phone = normalizeCallerNumber(input.phone);
    if (!phone) return null; // anonymous or internal call: nothing to record
    const startedAt = input.startedAt ? new Date(input.startedAt) : now;
    const existing = await this.prisma.callLog.findUnique({ where: { providerCallId: input.callId } });
    if (existing) {
      await this.prisma.callLog.update({ where: { id: existing.id }, data: { status: input.status, durationSec: input.durationSec, extension: input.extension ?? existing.extension } });
      if (!isMissed(existing.direction, existing.status) && isMissed(existing.direction, input.status)) {
        await this.onMissed(existing, existing.patientId ? await this.prisma.patient.findUnique({ where: { id: existing.patientId }, select: { id: true, firstName: true, lastName: true } }) : null, createMissedTasks);
      }
      return { id: existing.id, created: false };
    }
    const patient = await this.matchPatient(phone);
    let call;
    try {
      call = await this.prisma.callLog.create({
        data: {
          direction: input.direction,
          status: input.status,
          source: 'PBX',
          phone,
          patientId: patient?.id ?? null,
          startedAt,
          durationSec: input.durationSec,
          extension: input.extension ?? null,
          providerCallId: input.callId,
        },
      });
    } catch (e) {
      // Two deliveries of the same event at the same time: the first one wins.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.handleEvent(input, createMissedTasks, now);
      throw e;
    }
    if (isMissed(call.direction, call.status)) await this.onMissed(call, patient, createMissedTasks);
    if (call.direction === 'OUTBOUND' && call.status === 'ANSWERED') await this.closeCallbacks(phone, null, now);
    return { id: call.id, created: true };
  }

  async log(auth: AuthContext, input: z.output<typeof callLogSchema>, meta: RequestMeta, now = new Date()): Promise<CallLogDto> {
    let phone = input.phone ?? null;
    let patient: { id: string; firstName: string; lastName: string } | null = null;
    if (input.patientId) {
      const p = await this.prisma.patient.findUnique({ where: { id: input.patientId } });
      if (!p) throw Errors.notFound('Patient');
      patient = p;
      phone ??= contactPhone(p);
      if (!phone) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappNoPhone, 'The patient has no phone number');
    } else if (phone) {
      patient = await this.matchPatient(phone);
    }
    const startedAt = input.startedAt ? new Date(input.startedAt) : now;
    const call = await this.prisma.$transaction(async (tx) => {
      const created = await tx.callLog.create({
        data: {
          direction: input.direction,
          status: input.status,
          source: 'MANUAL',
          phone: phone!,
          patientId: patient?.id ?? null,
          startedAt,
          durationSec: input.durationSec,
          note: input.note,
          handledById: auth.user.id,
        },
      });
      if (input.createCallbackTask) {
        await tx.followUpTask.create({
          data: {
            type: 'CALL_BACK',
            title: (input.note ?? '').slice(0, 200),
            patientId: patient?.id ?? null,
            phone: patient ? null : phone,
            callLogId: created.id,
            dueAt: now,
            createdById: auth.user.id,
          },
        });
      }
      await this.audit.log({ action: AuditAction.callLogged, actorId: auth.user.id, entityType: 'call', entityId: created.id, meta, metadata: { direction: input.direction, status: input.status } }, tx);
      return created;
    });
    if (call.direction === 'OUTBOUND' && call.status === 'ANSWERED') await this.closeCallbacks(call.phone, auth.user.id, now);
    return this.byId(call.id);
  }

  async byId(id: string): Promise<CallLogDto> {
    const row = await this.prisma.callLog.findUnique({ where: { id }, include });
    if (!row) throw Errors.notFound('Call');
    return toDto(row);
  }

  async list(q: z.output<typeof callListQuerySchema>): Promise<Paginated<CallLogDto>> {
    const where: Prisma.CallLogWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.direction ? { direction: q.direction } : {}),
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(q.from || q.to
        ? { startedAt: { ...(q.from ? { gte: startOfLocalDay(q.from, DEFAULT_TIMEZONE) } : {}), ...(q.to ? { lt: endOfLocalDayExclusive(q.to, DEFAULT_TIMEZONE) } : {}) } }
        : {}),
    };
    if (q.search) {
      const digits = q.search.replace(/\D/g, '');
      const normalized = normalizeCallerNumber(q.search);
      where.OR = [
        ...(normalized ? [{ phone: normalized }] : digits.length >= 4 ? [{ phone: { contains: digits.replace(/^0/, '') } }] : []),
        { patient: { OR: [{ lastName: { contains: q.search } }, { firstName: { contains: q.search } }, { fileNumber: { contains: q.search } }] } },
      ];
    }
    const [rows, total] = await Promise.all([
      this.prisma.callLog.findMany({ where, include, orderBy: { startedAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.callLog.count({ where }),
    ]);
    return { items: rows.map(toDto), total, page: q.page, pageSize: q.pageSize };
  }

  async stats(now = new Date()): Promise<CallStatsDto> {
    const today = localIsoDate(now, DEFAULT_TIMEZONE);
    const startedAt = { gte: startOfLocalDay(today, DEFAULT_TIMEZONE), lt: endOfLocalDayExclusive(today, DEFAULT_TIMEZONE) };
    const [inbound, outbound, missed, awaitingCallback] = await Promise.all([
      this.prisma.callLog.count({ where: { startedAt, direction: 'INBOUND' } }),
      this.prisma.callLog.count({ where: { startedAt, direction: 'OUTBOUND' } }),
      this.prisma.callLog.count({ where: { startedAt, direction: 'INBOUND', status: { not: 'ANSWERED' } } }),
      this.prisma.followUpTask.count({ where: { status: 'OPEN', type: 'CALL_BACK' } }),
    ]);
    return { today: { inbound, outbound, missed }, awaitingCallback };
  }
}
