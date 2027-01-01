import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import { auditListQuerySchema, DEFAULT_TIMEZONE, type AuditLogDto, type Paginated } from '@dentclinic/shared';
import type { z } from 'zod';
import type { RequestMeta } from '../../common/request-context.js';
import { endOfLocalDayExclusive, startOfLocalDay } from '../../common/utils/timezone.js';
import { PrismaService, type Tx } from '../../prisma/prisma.service.js';

/** Audit action names. Keep them stable: reports and filters depend on them. */
export const AuditAction = {
  loginSuccess: 'auth.login',
  loginFailed: 'auth.login_failed',
  logout: 'auth.logout',
  passwordChanged: 'auth.password_changed',
  profileUpdated: 'auth.profile_updated',
  sessionRevoked: 'auth.session_revoked',
  setupCompleted: 'setup.completed',
  userCreated: 'users.created',
  userUpdated: 'users.updated',
  userDeactivated: 'users.deactivated',
  userActivated: 'users.activated',
  userPasswordReset: 'users.password_reset',
  roleCreated: 'roles.created',
  roleUpdated: 'roles.updated',
  roleDeleted: 'roles.deleted',
  settingsUpdated: 'settings.updated',
  branchCreated: 'branches.created',
  branchUpdated: 'branches.updated',
  branchDeleted: 'branches.deleted',
  patientCreated: 'patients.created',
  patientUpdated: 'patients.updated',
  patientViewed: 'patients.viewed',
  patientArchived: 'patients.archived',
  patientRestored: 'patients.restored',
  practitionerCreated: 'practitioners.created',
  practitionerUpdated: 'practitioners.updated',
  practitionerDeleted: 'practitioners.deleted',
  roomCreated: 'rooms.created',
  roomUpdated: 'rooms.updated',
  roomDeleted: 'rooms.deleted',
  appointmentTypeCreated: 'appointment_types.created',
  appointmentTypeUpdated: 'appointment_types.updated',
  appointmentTypeDeleted: 'appointment_types.deleted',
  appointmentCreated: 'appointments.created',
  appointmentUpdated: 'appointments.updated',
  appointmentStatusChanged: 'appointments.status_changed',
  appointmentCancelled: 'appointments.cancelled',
  messagingSettingsUpdated: 'messaging.settings_updated',
  messagingTested: 'messaging.tested',
  messageTemplateCreated: 'message_templates.created',
  messageTemplateUpdated: 'message_templates.updated',
  messageTemplateDeleted: 'message_templates.deleted',
  messageSent: 'communications.message_sent',
  contactLogged: 'communications.contact_logged',
  aiSettingsUpdated: 'ai.settings_updated',
  aiTested: 'ai.tested',
  aiConversationStarted: 'ai.conversation_started',
  aiAppointmentBooked: 'ai.appointment_booked',
  aiAppointmentCancelled: 'ai.appointment_cancelled',
  aiHandedOff: 'ai.handed_off',
  followUpRuleCreated: 'followups.rule_created',
  followUpRuleUpdated: 'followups.rule_updated',
  followUpRuleDeleted: 'followups.rule_deleted',
  taskCreated: 'tasks.created',
  taskUpdated: 'tasks.updated',
  taskClosed: 'tasks.closed',
  campaignCreated: 'campaigns.created',
  campaignUpdated: 'campaigns.updated',
  campaignDeleted: 'campaigns.deleted',
  campaignLaunched: 'campaigns.launched',
  campaignCancelled: 'campaigns.cancelled',
  marketingOptedOut: 'marketing.opted_out',
  callLogged: 'calls.logged',
  telephonySettingsUpdated: 'telephony.settings_updated',
  telephonySecretGenerated: 'telephony.secret_generated',
  treatmentCreated: 'treatments.created',
  treatmentUpdated: 'treatments.updated',
  treatmentDeleted: 'treatments.deleted',
  invoiceCreated: 'invoices.created',
  invoiceUpdated: 'invoices.updated',
  invoiceDeleted: 'invoices.deleted',
  invoiceIssued: 'invoices.issued',
  invoiceCancelled: 'invoices.cancelled',
  paymentRecorded: 'payments.recorded',
  paymentVoided: 'payments.voided',
  expenseCreated: 'expenses.created',
  expenseUpdated: 'expenses.updated',
  expenseDeleted: 'expenses.deleted',
  cashClosed: 'cash.closed',
  cashReopened: 'cash.reopened',
  reportExported: 'reports.exported',
  aiResumed: 'ai.resumed',
  aiTranscribed: 'ai.transcribed',
  licenseActivated: 'license.activated',
  licenseBlocked: 'license.blocked',
  backupCreated: 'backups.created',
  backupDownloaded: 'backups.downloaded',
  backupDeleted: 'backups.deleted',
  backupRestored: 'backups.restored',
  backupSettingsUpdated: 'backups.settings_updated',
  updateStarted: 'updates.started',
  updateCompleted: 'updates.completed',
  updateRolledBack: 'updates.rolled_back',
  updateFailed: 'updates.failed',
} as const;
export type AuditActionName = (typeof AuditAction)[keyof typeof AuditAction];

export interface AuditEntry {
  action: AuditActionName;
  actorId?: string | null;
  entityType?: string;
  entityId?: string;
  meta?: RequestMeta;
  /** Never put passwords, tokens or health data here. */
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Records an audit entry. Pass `tx` to make it part of the business transaction. */
  async log(entry: AuditEntry, tx?: Tx): Promise<void> {
    const db = tx ?? this.prisma;
    try {
      await db.auditLog.create({
        data: {
          action: entry.action,
          actorId: entry.actorId ?? null,
          entityType: entry.entityType ?? null,
          entityId: entry.entityId ?? null,
          ipAddress: entry.meta?.ipAddress ?? null,
          userAgent: entry.meta?.userAgent ?? null,
          metadata: (entry.metadata as Prisma.InputJsonValue | undefined) ?? undefined,
        },
      });
    } catch (err) {
      // Inside a transaction the failure must abort the operation.
      if (tx) throw err;
      this.logger.error(`Failed to write audit log ${entry.action}: ${(err as Error).message}`);
    }
  }

  async list(query: z.output<typeof auditListQuerySchema>): Promise<Paginated<AuditLogDto>> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: startOfLocalDay(query.from, DEFAULT_TIMEZONE) } : {}),
              ...(query.to ? { lt: endOfLocalDayExclusive(query.to, DEFAULT_TIMEZONE) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search } },
              { entityType: { contains: query.search } },
              { actor: { email: { contains: query.search } } },
              { actor: { lastName: { contains: query.search } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { actor: { select: { id: true, firstName: true, lastName: true } } },
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: rows.map((r) => ({
        id: r.id,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        actor: r.actor ? { id: r.actor.id, name: `${r.actor.firstName} ${r.actor.lastName}` } : null,
        ipAddress: r.ipAddress,
        metadata: (r.metadata as Record<string, unknown> | null) ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }
}
