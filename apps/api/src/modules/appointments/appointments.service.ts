import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  BLOCKING_STATUSES,
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  MAX_APPOINTMENT_RANGE_DAYS,
  RESCHEDULABLE_STATUSES,
  canTransition,
  eachIsoDate,
  endOfLocalDayExclusive,
  localIsoDate,
  localTime,
  startOfLocalDay,
  zonedTimeToUtc,
  type AppointmentDto,
  type AppointmentStatus,
  type appointmentListQuerySchema,
  type appointmentSchema,
  type appointmentStatusSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { MessagingService } from '../communications/messaging.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';

type Input = z.output<typeof appointmentSchema>;
type ListQuery = z.output<typeof appointmentListQuerySchema>;
type StatusInput = z.output<typeof appointmentStatusSchema>;

const TZ = DEFAULT_TIMEZONE;

export const appointmentInclude = {
  branch: { select: { name: true } },
  patient: { select: { id: true, fileNumber: true, firstName: true, lastName: true, phone: true, guardianPhone: true } },
  practitioner: { select: { id: true, firstName: true, lastName: true, color: true } },
  room: { select: { id: true, name: true } },
  type: { select: { id: true, name: true, color: true } },
} satisfies Prisma.AppointmentInclude;
type Row = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

export function toAppointmentDto(a: Row): AppointmentDto {
  return {
    id: a.id,
    branchId: a.branchId,
    branchName: a.branch.name,
    patient: {
      id: a.patient.id,
      fileNumber: a.patient.fileNumber,
      firstName: a.patient.firstName,
      lastName: a.patient.lastName,
      phone: a.patient.phone ?? a.patient.guardianPhone,
    },
    practitioner: a.practitioner,
    room: a.room,
    type: a.type,
    startAt: a.startAt.toISOString(),
    endAt: a.endAt.toISOString(),
    date: localIsoDate(a.startAt, TZ),
    startTime: localTime(a.startAt, TZ),
    endTime: localTime(a.endAt, TZ),
    durationMinutes: Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000),
    status: a.status,
    source: a.source,
    reason: a.reason,
    notes: a.notes,
    cancelReason: a.cancelReason,
    createdAt: a.createdAt.toISOString(),
  };
}

/**
 * Booking transactions use READ COMMITTED: after waiting for the row locks, the conflict
 * query must see appointments committed by the transaction that held them. (Under MySQL's
 * default REPEATABLE READ the snapshot could predate that commit and allow a double booking.)
 */
const BOOKING_TX = { isolationLevel: 'ReadCommitted' } as const;

const CONFLICT_MESSAGE = {
  practitionerId: 'errors.appointmentConflictPractitioner',
  roomId: 'errors.appointmentConflictRoom',
  patientId: 'errors.appointmentConflictPatient',
} as const;

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly messaging: MessagingService,
  ) {}

  /** Appointments are visible to users who can act on their branch. */
  scope(auth: AuthContext): Prisma.AppointmentWhereInput {
    if (auth.isSuperAdmin || auth.user.allBranches) return {};
    return { branchId: { in: auth.branchIds } };
  }

  /** `auth` null = system booking (AI receptionist), allowed on every branch. */
  private canUseBranch(auth: AuthContext | null, branchId: string) {
    return !auth || auth.isSuperAdmin || auth.user.allBranches || auth.branchIds.includes(branchId);
  }

  async list(auth: AuthContext, q: ListQuery): Promise<AppointmentDto[]> {
    const and: Prisma.AppointmentWhereInput[] = [this.scope(auth)];
    if (q.from && q.to) {
      if (eachIsoDate(q.from, q.to).length > MAX_APPOINTMENT_RANGE_DAYS) throw Errors.badRequest(ERROR_CODES.validation, 'Date range too large');
      and.push({ startAt: { gte: startOfLocalDay(q.from, TZ), lt: endOfLocalDayExclusive(q.to, TZ) } });
    }
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.practitionerId) and.push({ practitionerId: q.practitionerId });
    if (q.patientId) and.push({ patientId: q.patientId });
    if (!q.includeCancelled) and.push({ status: { not: 'CANCELLED' } });
    const rows = await this.prisma.appointment.findMany({
      where: { AND: and },
      include: appointmentInclude,
      // Patient history (no range) is newest first; calendars are chronological.
      orderBy: { startAt: q.from ? 'asc' : 'desc' },
      take: 2000,
    });
    return rows.map(toAppointmentDto);
  }

  async get(auth: AuthContext, id: string): Promise<AppointmentDto> {
    const row = await this.prisma.appointment.findFirst({ where: { AND: [{ id }, this.scope(auth)] }, include: appointmentInclude });
    if (!row) throw Errors.notFound('Appointment');
    return toAppointmentDto(row);
  }

  /** Checks references and returns the UTC interval. */
  private async validate(auth: AuthContext | null, input: Input, tx: Tx, current?: { patientId: string }) {
    if (!this.canUseBranch(auth, input.branchId)) throw Errors.forbidden('Branch outside your scope');
    const issue = (path: string, message: string = ERROR_CODES.validation) =>
      new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.validation, `Invalid ${path}`, [{ path, message }]);

    const branch = await tx.branch.findFirst({ where: { id: input.branchId, deletedAt: null, isActive: true } });
    if (!branch) throw issue('branchId');
    const patient = await tx.patient.findUnique({ where: { id: input.patientId } });
    if (!patient) throw issue('patientId');
    // An archived patient keeps past appointments but cannot be booked again.
    if (patient.archivedAt && current?.patientId !== patient.id) throw issue('patientId', ERROR_CODES.patientArchived);
    const practitioner = await tx.practitioner.findFirst({
      where: { id: input.practitionerId, deletedAt: null, isActive: true, branches: { some: { branchId: input.branchId } } },
    });
    if (!practitioner) throw issue('practitionerId', ERROR_CODES.practitionerUnavailable);
    if (input.roomId) {
      const room = await tx.room.findFirst({ where: { id: input.roomId, deletedAt: null, isActive: true } });
      if (!room || room.branchId !== input.branchId) throw issue('roomId', ERROR_CODES.roomBranchMismatch);
    }
    if (input.typeId) {
      const type = await tx.appointmentType.findFirst({ where: { id: input.typeId, deletedAt: null } });
      if (!type) throw issue('typeId');
    }
    const startAt = zonedTimeToUtc(input.date, input.startTime, TZ);
    const endAt = new Date(startAt.getTime() + input.durationMinutes * 60_000);
    return { startAt, endAt };
  }

  /**
   * Rejects overlapping bookings for the same practitioner, room or patient.
   * Rows are locked in a fixed order (practitioner, room, patient) so concurrent
   * bookings for the same resources are serialised without deadlocks.
   */
  private async assertNoConflict(tx: Tx, input: Input, startAt: Date, endAt: Date, exceptId?: string) {
    await tx.$queryRaw`SELECT id FROM practitioners WHERE id = ${input.practitionerId} FOR UPDATE`;
    if (input.roomId) await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${input.roomId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM patients WHERE id = ${input.patientId} FOR UPDATE`;

    const clashes = await tx.appointment.findMany({
      where: {
        ...(exceptId ? { id: { not: exceptId } } : {}),
        status: { in: [...BLOCKING_STATUSES] },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        OR: [
          { practitionerId: input.practitionerId },
          ...(input.roomId ? [{ roomId: input.roomId }] : []),
          { patientId: input.patientId },
        ],
      },
      select: { practitionerId: true, roomId: true, patientId: true, startAt: true, endAt: true },
      take: 10,
    });
    if (!clashes.length) return;
    const fields = new Set<keyof typeof CONFLICT_MESSAGE>();
    for (const c of clashes) {
      if (c.practitionerId === input.practitionerId) fields.add('practitionerId');
      if (input.roomId && c.roomId === input.roomId) fields.add('roomId');
      if (c.patientId === input.patientId) fields.add('patientId');
    }
    throw new AppError(
      HttpStatus.CONFLICT,
      ERROR_CODES.appointmentConflict,
      'The time slot overlaps another appointment',
      [...fields].map((path) => ({ path, message: CONFLICT_MESSAGE[path] })),
    );
  }

  async create(auth: AuthContext, input: Input, meta: RequestMeta): Promise<AppointmentDto> {
    return this.book(auth, input, { actorId: auth.user.id, meta, metadata: { source: input.source } });
  }

  /**
   * Booking made by the AI receptionist. Same validation, conflict checks and locks as a
   * staff booking; `byUserId` is the staff member when the request came from the test console.
   */
  async createForAssistant(input: Omit<Input, 'source'>, ctx: { conversationId: string; byUserId: string | null }): Promise<AppointmentDto> {
    return this.book(null, { ...input, source: 'AI_RECEPTIONIST' }, { actorId: ctx.byUserId, metadata: { source: 'AI_RECEPTIONIST', aiConversationId: ctx.conversationId } });
  }

  private async book(auth: AuthContext | null, input: Input, log: { actorId: string | null; meta?: RequestMeta; metadata: Record<string, unknown> }): Promise<AppointmentDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const { startAt, endAt } = await this.validate(auth, input, tx);
      await this.assertNoConflict(tx, input, startAt, endAt);
      const { date: _d, startTime: _s, durationMinutes: _m, ...data } = input;
      const created = await tx.appointment.create({
        data: { ...data, startAt, endAt, createdById: log.actorId },
        include: appointmentInclude,
      });
      await this.audit.log(
        { action: AuditAction.appointmentCreated, actorId: log.actorId, entityType: 'appointment', entityId: created.id, meta: log.meta, metadata: log.metadata },
        tx,
      );
      return created;
    }, BOOKING_TX);
    // After commit; never fails the booking (WhatsApp disabled, no consent... are no-ops).
    await this.messaging.onAppointmentEvent(row.id, 'created');
    return toAppointmentDto(row);
  }

  /** Cancellation requested through the AI receptionist: only the patient's own future appointments. */
  async cancelForAssistant(id: string, patientId: string, ctx: { conversationId: string; byUserId: string | null }): Promise<AppointmentDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.appointment.findFirst({ where: { id, patientId } });
      if (!current) throw Errors.notFound('Appointment');
      if (!canTransition(current.status, 'CANCELLED') || current.startAt.getTime() <= Date.now()) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.invalidStatusTransition, `Cannot cancel a ${current.status} appointment`);
      }
      const updated = await tx.appointment.update({
        where: { id },
        data: { status: 'CANCELLED', statusChangedAt: new Date(), cancelReason: 'Demande du patient (réceptionniste IA)' },
        include: appointmentInclude,
      });
      await this.audit.log(
        { action: AuditAction.appointmentCancelled, actorId: ctx.byUserId, entityType: 'appointment', entityId: id, metadata: { from: current.status, to: 'CANCELLED', source: 'AI_RECEPTIONIST', aiConversationId: ctx.conversationId } },
        tx,
      );
      return updated;
    });
    await this.messaging.onAppointmentEvent(row.id, 'cancelled');
    return toAppointmentDto(row);
  }

  async update(auth: AuthContext, id: string, input: Input, meta: RequestMeta): Promise<AppointmentDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.appointment.findFirst({ where: { AND: [{ id }, this.scope(auth)] } });
      if (!current) throw Errors.notFound('Appointment');
      const { startAt, endAt } = await this.validate(auth, input, tx, current);
      const moved =
        startAt.getTime() !== current.startAt.getTime() ||
        endAt.getTime() !== current.endAt.getTime() ||
        input.practitionerId !== current.practitionerId ||
        (input.roomId ?? null) !== current.roomId ||
        input.branchId !== current.branchId ||
        input.patientId !== current.patientId;
      if (moved && !RESCHEDULABLE_STATUSES.includes(current.status)) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.appointmentLocked, 'Only scheduled or confirmed appointments can be moved');
      }
      if (moved && BLOCKING_STATUSES.includes(current.status)) await this.assertNoConflict(tx, input, startAt, endAt, id);
      const { date: _d, startTime: _s, durationMinutes: _m, ...data } = input;
      const updated = await tx.appointment.update({ where: { id }, data: { ...data, startAt, endAt }, include: appointmentInclude });
      await this.audit.log(
        { action: AuditAction.appointmentUpdated, actorId: auth.user.id, entityType: 'appointment', entityId: id, meta, metadata: { rescheduled: moved } },
        tx,
      );
      return updated;
    }, BOOKING_TX);
    return toAppointmentDto(row);
  }

  /**
   * Status change. Cancellation and no-show use `cancel` (separate permission).
   * Leaving a non-blocking status is impossible (final states), so no conflict check is needed here.
   */
  async changeStatus(auth: AuthContext, id: string, input: StatusInput, meta: RequestMeta, mode: 'progress' | 'cancel'): Promise<AppointmentDto> {
    const cancelling = input.status === 'CANCELLED' || input.status === 'NO_SHOW';
    if (cancelling !== (mode === 'cancel')) throw Errors.badRequest(ERROR_CODES.invalidStatusTransition, 'Use the matching endpoint for this status');
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.appointment.findFirst({ where: { AND: [{ id }, this.scope(auth)] } });
      if (!current) throw Errors.notFound('Appointment');
      const to: AppointmentStatus = input.status;
      if (!canTransition(current.status, to)) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.invalidStatusTransition, `Cannot change ${current.status} to ${to}`);
      }
      if (to === 'NO_SHOW' && current.startAt.getTime() > Date.now()) {
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.invalidStatusTransition, 'A future appointment cannot be marked as no-show');
      }
      const updated = await tx.appointment.update({
        where: { id },
        data: { status: to, statusChangedAt: new Date(), cancelReason: to === 'CANCELLED' ? input.cancelReason : current.cancelReason },
        include: appointmentInclude,
      });
      await this.audit.log(
        {
          action: cancelling ? AuditAction.appointmentCancelled : AuditAction.appointmentStatusChanged,
          actorId: auth.user.id,
          entityType: 'appointment',
          entityId: id,
          meta,
          metadata: { from: current.status, to },
        },
        tx,
      );
      return updated;
    });
    if (row.status === 'CANCELLED') await this.messaging.onAppointmentEvent(row.id, 'cancelled');
    return toAppointmentDto(row);
  }
}
