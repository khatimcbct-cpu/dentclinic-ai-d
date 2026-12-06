import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES, type AppointmentTypeDto, type RoomDto, type appointmentTypeSchema, type roomSchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';

type RoomInput = z.output<typeof roomSchema>;
type TypeInput = z.output<typeof appointmentTypeSchema>;

const roomDto = (r: { id: string; branchId: string; name: string; isActive: boolean }): RoomDto => ({
  id: r.id,
  branchId: r.branchId,
  name: r.name,
  isActive: r.isActive,
});
const typeDto = (t: AppointmentTypeDto & object): AppointmentTypeDto => ({
  id: t.id,
  name: t.name,
  durationMinutes: t.durationMinutes,
  color: t.color,
  isActive: t.isActive,
});

/** Scheduling resources: treatment rooms (per branch) and appointment types (clinic-wide). */
@Injectable()
export class ResourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private canUseBranch(auth: AuthContext, branchId: string) {
    return auth.isSuperAdmin || auth.user.allBranches || auth.branchIds.includes(branchId);
  }

  // ── Rooms ──

  async listRooms(auth: AuthContext, opts: { branchId?: string; includeInactive: boolean }): Promise<RoomDto[]> {
    const scoped = auth.isSuperAdmin || auth.user.allBranches ? {} : { branchId: { in: auth.branchIds } };
    const rows = await this.prisma.room.findMany({
      where: {
        AND: [{ deletedAt: null, branch: { deletedAt: null } }, scoped, opts.branchId ? { branchId: opts.branchId } : {}, opts.includeInactive ? {} : { isActive: true }],
      },
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
    return rows.map(roomDto);
  }

  private async assertRoomName(input: RoomInput, exceptId: string | undefined, tx: Tx) {
    const dup = await tx.room.findFirst({ where: { branchId: input.branchId, name: input.name, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (dup) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.roomNameTaken, 'Room name already used in this branch', [{ path: 'name', message: ERROR_CODES.roomNameTaken }]);
    }
  }

  private async assertBranch(auth: AuthContext, branchId: string, tx: Tx) {
    if (!this.canUseBranch(auth, branchId)) throw Errors.forbidden('Branch outside your scope');
    const ok = await tx.branch.count({ where: { id: branchId, deletedAt: null } });
    if (!ok) throw Errors.badRequest(ERROR_CODES.validation, 'Unknown branch');
  }

  async createRoom(auth: AuthContext, input: RoomInput, meta: RequestMeta): Promise<RoomDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertBranch(auth, input.branchId, tx);
      await this.assertRoomName(input, undefined, tx);
      const room = await tx.room.create({ data: input });
      await this.audit.log({ action: AuditAction.roomCreated, actorId: auth.user.id, entityType: 'room', entityId: room.id, meta }, tx);
      return roomDto(room);
    });
  }

  async updateRoom(auth: AuthContext, id: string, input: RoomInput, meta: RequestMeta): Promise<RoomDto> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.room.findFirst({ where: { id, deletedAt: null } });
      if (!current || !this.canUseBranch(auth, current.branchId)) throw Errors.notFound('Room');
      await this.assertBranch(auth, input.branchId, tx);
      await this.assertRoomName(input, id, tx);
      const room = await tx.room.update({ where: { id }, data: input });
      await this.audit.log({ action: AuditAction.roomUpdated, actorId: auth.user.id, entityType: 'room', entityId: id, meta }, tx);
      return roomDto(room);
    });
  }

  /** Soft delete; existing appointments keep their history, future ones lose the room assignment. */
  async removeRoom(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.room.findFirst({ where: { id, deletedAt: null } });
      if (!current || !this.canUseBranch(auth, current.branchId)) throw Errors.notFound('Room');
      await tx.appointment.updateMany({ where: { roomId: id, startAt: { gte: new Date() } }, data: { roomId: null } });
      await tx.room.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
      await this.audit.log({ action: AuditAction.roomDeleted, actorId: auth.user.id, entityType: 'room', entityId: id, meta }, tx);
    });
  }

  // ── Appointment types ──

  async listTypes(includeInactive: boolean): Promise<AppointmentTypeDto[]> {
    const rows = await this.prisma.appointmentType.findMany({
      where: { deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: { name: 'asc' },
    });
    return rows.map(typeDto);
  }

  private async assertTypeName(name: string, exceptId: string | undefined, tx: Tx) {
    const dup = await tx.appointmentType.findFirst({ where: { name, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (dup) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.typeNameTaken, 'Appointment type name already used', [{ path: 'name', message: ERROR_CODES.typeNameTaken }]);
    }
  }

  async createType(auth: AuthContext, input: TypeInput, meta: RequestMeta): Promise<AppointmentTypeDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertTypeName(input.name, undefined, tx);
      const row = await tx.appointmentType.create({ data: input });
      await this.audit.log({ action: AuditAction.appointmentTypeCreated, actorId: auth.user.id, entityType: 'appointment_type', entityId: row.id, meta }, tx);
      return typeDto(row);
    });
  }

  async updateType(auth: AuthContext, id: string, input: TypeInput, meta: RequestMeta): Promise<AppointmentTypeDto> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.appointmentType.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw Errors.notFound('Appointment type');
      await this.assertTypeName(input.name, id, tx);
      const row = await tx.appointmentType.update({ where: { id }, data: input });
      await this.audit.log({ action: AuditAction.appointmentTypeUpdated, actorId: auth.user.id, entityType: 'appointment_type', entityId: id, meta }, tx);
      return typeDto(row);
    });
  }

  async removeType(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.appointmentType.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw Errors.notFound('Appointment type');
      await tx.appointmentType.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
      await this.audit.log({ action: AuditAction.appointmentTypeDeleted, actorId: auth.user.id, entityType: 'appointment_type', entityId: id, meta }, tx);
    });
  }
}
