import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  APPOINTMENT_PURPOSES,
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  FOLLOW_UP_PURPOSES,
  WHATSAPP_SESSION_HOURS,
  formatAlgerianPhone,
  isOptOutReply,
  localIsoDate,
  localTime,
  renderTemplate,
  type MessagePurpose,
  type TemplateVariable,
  type sendTemplateSchema,
  type sendTextSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { MessagingSettingsService, type ActiveWhatsapp } from './messaging-settings.service.js';
import { NotificationsService } from './notifications.service.js';
import { WhatsappClient, type SendResult } from './whatsapp.client.js';
import { LicenseService } from '../license/license.service.js';

type MessageRow = Prisma.MessageGetPayload<object>;
const MAX_ATTEMPTS = 3;
const BATCH = 25;
/** Campaign messages sent per pass, after the appointment and follow-up messages. */
const CAMPAIGN_BATCH = 20;
/** A message stuck in SENDING longer than this was interrupted (crash, restart). */
const STUCK_MS = 10 * 60_000;
/** Reminders are not created for appointments starting in less than this. */
const MIN_REMINDER_LEAD_MS = 60 * 60_000;
const STATUS_RANK: Record<string, number> = { QUEUED: 0, SENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 };

const appointmentInclude = {
  patient: true,
  practitioner: { select: { firstName: true, lastName: true } },
  branch: { select: { name: true } },
} satisfies Prisma.AppointmentInclude;
type AppointmentWithPeople = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

/** The patient-side number: the patient's own phone, else the guardian's. */
export const contactPhone = (p: { phone: string | null; guardianPhone: string | null }) => p.phone ?? p.guardianPhone;

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** A stored inbound WhatsApp message, passed to the AI receptionist when it is enabled. */
export interface InboundEvent {
  messageId: string;
  phone: string;
  patientId: string | null;
  /** Text content; null for media. */
  text: string | null;
  audio: { mediaId: string; mimeType: string } | null;
}
export type InboundHandler = (event: InboundEvent) => Promise<void>;

export interface ProcessResult {
  sent: number;
  failed: number;
  retried: number;
  cancelled: number;
  remindersQueued: number;
  followUpsQueued: number;
  tasksCreated: number;
}

/** Runs at the start of every pass (registered by the follow-up module). */
export type PassHook = (now: Date) => Promise<{ messagesQueued: number; tasksCreated: number }>;

type Counter = 'sent' | 'failed' | 'retried' | 'cancelled';
const isAppointmentPurpose = (p: MessagePurpose) => (APPOINTMENT_PURPOSES as readonly string[]).includes(p);
const isFollowUpPurpose = (p: MessagePurpose) => (FOLLOW_UP_PURPOSES as readonly string[]).includes(p);

/** Fields of the Cloud API webhook payload this application reads. */
interface WebhookPayload {
  object?: string;
  entry?: {
    changes?: {
      value?: {
        messages?: {
          from?: string;
          id?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
          audio?: { id?: string; mime_type?: string; voice?: boolean };
        }[];
        statuses?: { id?: string; status?: string; timestamp?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] }[];
      };
    }[];
  }[];
}

type WebhookValue = NonNullable<NonNullable<NonNullable<WebhookPayload['entry']>[number]['changes']>[number]['value']>;
type WebhookStatus = NonNullable<WebhookValue['statuses']>[number];
type WebhookMessage = NonNullable<WebhookValue['messages']>[number];

/**
 * WhatsApp messaging: queue, delivery through the Cloud API, automatic appointment
 * messages and webhook processing. Message content is limited to administrative data.
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private running: Promise<ProcessResult> | null = null;
  private inboundHandler: InboundHandler | null = null;
  private passHook: PassHook | null = null;
  private readonly inboundTasks = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: MessagingSettingsService,
    private readonly client: WhatsappClient,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly license: LicenseService,
  ) {}

  // ── Building messages ──

  async clinic() {
    return this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { name: true, phone: true, defaultLocale: true } });
  }

  /** Values for a template without appointment (marketing): appointment variables stay empty. */
  valuesForPatient(variables: TemplateVariable[], p: { firstName: string; lastName: string }, clinic: { name: string; phone: string | null } | null): string[] {
    return variables.map((v) =>
      v === 'patientFirstName' ? p.firstName : v === 'patientLastName' ? p.lastName : v === 'clinicName' ? (clinic?.name ?? '') : v === 'clinicPhone' && clinic?.phone ? formatAlgerianPhone(clinic.phone) : '',
    );
  }

  valuesFor(variables: TemplateVariable[], a: AppointmentWithPeople, clinic: { name: string; phone: string | null } | null, locale: string): string[] {
    const dr = locale === 'ar' ? 'د.' : 'Dr';
    const [y, m, d] = localIsoDate(a.startAt, DEFAULT_TIMEZONE).split('-');
    const map: Record<TemplateVariable, string> = {
      patientFirstName: a.patient.firstName,
      patientLastName: a.patient.lastName,
      clinicName: clinic?.name ?? '',
      clinicPhone: clinic?.phone ? formatAlgerianPhone(clinic.phone) : '',
      branchName: a.branch.name,
      date: `${d}/${m}/${y}`,
      time: localTime(a.startAt, DEFAULT_TIMEZONE),
      practitionerName: `${dr} ${a.practitioner.firstName} ${a.practitioner.lastName}`,
    };
    return variables.map((v) => map[v]);
  }

  private dedupeKey(purpose: MessagePurpose, a: { id: string; startAt: Date }): string {
    const prefix = { APPOINTMENT_CONFIRMATION: 'conf', APPOINTMENT_REMINDER: 'rem', APPOINTMENT_CANCELLATION: 'cancel' }[purpose as (typeof APPOINTMENT_PURPOSES)[number]];
    return `${prefix}:${a.id}:${a.startAt.getTime()}`;
  }

  /**
   * Queues a template message about an appointment. Returns null (nothing queued) when
   * WhatsApp is off, the patient has no consent or number, or no active template exists.
   */
  async queueAppointmentMessage(appointmentId: string, purpose: MessagePurpose, opts: { createdById?: string; manual?: boolean } = {}): Promise<MessageRow | null> {
    if (!(await this.settings.active())) return null;
    const a = await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: appointmentInclude });
    const phone = a ? contactPhone(a.patient) : null;
    if (!a || !phone || !a.patient.whatsappConsentAt || a.patient.archivedAt) return null;
    const clinic = await this.clinic();
    const template = await this.settings.templateFor(purpose, [a.patient.preferredLocale, clinic?.defaultLocale ?? 'fr']);
    if (!template) return null;
    const values = this.valuesFor(template.variables as TemplateVariable[], a, clinic, template.locale);
    try {
      return await this.prisma.message.create({
        data: {
          patientId: a.patientId,
          appointmentId: a.id,
          templateId: template.id,
          channel: 'WHATSAPP',
          direction: 'OUTBOUND',
          purpose,
          status: 'QUEUED',
          phone,
          body: renderTemplate(template.body, values),
          templateParams: values,
          dedupeKey: opts.manual ? null : this.dedupeKey(purpose, a),
          createdById: opts.createdById ?? null,
        },
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null; // already queued or sent for this slot
      throw e;
    }
  }

  /**
   * Queues a follow-up template (FOLLOW_UP, RECALL, NO_SHOW) about a past appointment.
   * Returns null when it cannot be sent (WhatsApp off, no consent or number, no template)
   * or was already queued (same dedupe key).
   */
  async queueFollowUpMessage(appointmentId: string, purpose: MessagePurpose, ruleId: string, dedupeKey: string, now = new Date()): Promise<MessageRow | null> {
    if (!(await this.settings.active())) return null;
    const a = await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: appointmentInclude });
    const phone = a ? contactPhone(a.patient) : null;
    if (!a || !phone || !a.patient.whatsappConsentAt || a.patient.archivedAt) return null;
    const clinic = await this.clinic();
    const template = await this.settings.templateFor(purpose, [a.patient.preferredLocale, clinic?.defaultLocale ?? 'fr']);
    if (!template) return null;
    const values = this.valuesFor(template.variables as TemplateVariable[], a, clinic, template.locale);
    try {
      return await this.prisma.message.create({
        data: {
          patientId: a.patientId, appointmentId: a.id, templateId: template.id, followUpRuleId: ruleId, channel: 'WHATSAPP', direction: 'OUTBOUND', purpose,
          status: 'QUEUED', phone, body: renderTemplate(template.body, values), templateParams: values, dedupeKey, scheduledAt: now,
        },
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  /** Called after an appointment is booked or cancelled. Never throws: messaging must not break scheduling. */
  async onAppointmentEvent(appointmentId: string, event: 'created' | 'cancelled'): Promise<void> {
    try {
      if (!this.license.canUse('whatsapp')) return;
      const active = await this.settings.active();
      if (!active) return;
      const purpose: MessagePurpose | null =
        event === 'created' && active.config.autoConfirmation ? 'APPOINTMENT_CONFIRMATION' : event === 'cancelled' && active.config.autoCancellation ? 'APPOINTMENT_CANCELLATION' : null;
      if (!purpose) return;
      if (await this.queueAppointmentMessage(appointmentId, purpose)) this.kick();
    } catch (e) {
      this.logger.error(`Could not queue the ${event} message for appointment ${appointmentId}: ${(e as Error).message}`);
    }
  }

  /** Runs a delivery pass soon, without waiting (only when the background worker is enabled). */
  kick(): void {
    if (!this.config.MESSAGING_WORKER) return;
    setTimeout(() => void this.processDue().catch((e: Error) => this.logger.error(e.message)), 0);
  }

  // ── Delivery ──

  /** One delivery pass: reminders, then due messages. Concurrent calls share the same pass. */
  processDue(now = new Date()): Promise<ProcessResult> {
    this.running ??= this.runPass(now).finally(() => (this.running = null));
    return this.running;
  }

  /** Registered by the follow-up module (avoids a circular module dependency). */
  setPassHook(hook: PassHook | null): void {
    this.passHook = hook;
  }

  private async runPass(now: Date): Promise<ProcessResult> {
    const result: ProcessResult = { sent: 0, failed: 0, retried: 0, cancelled: 0, remindersQueued: 0, followUpsQueued: 0, tasksCreated: 0 };
    await this.prisma.message.updateMany({
      where: { status: 'SENDING', updatedAt: { lt: new Date(now.getTime() - STUCK_MS) } },
      data: { status: 'FAILED', failedAt: now, errorCode: 'interrupted', errorMessage: 'Sending was interrupted; the message may or may not have been delivered.' },
    });
    // Follow-up rules also create staff tasks, so they run even when WhatsApp is off.
    if (this.passHook) {
      try {
        const f = await this.passHook(now);
        result.followUpsQueued = f.messagesQueued;
        result.tasksCreated = f.tasksCreated;
      } catch (e) {
        this.logger.error(`Follow-up rules failed: ${(e as Error).message}`);
      }
    }
    // Nothing is sent while the licence is read-only or does not include WhatsApp: queued
    // messages wait (and expire as usual) until it does.
    const active = this.license.canUse('whatsapp') ? await this.settings.active() : null;
    if (active) {
      if (active.config.remindersEnabled) result.remindersQueued = await this.scheduleReminders(now, active.config.reminderHoursBefore);
      const base = { status: 'QUEUED', channel: 'WHATSAPP', direction: 'OUTBOUND', scheduledAt: { lte: now } } as const;
      // Appointment and follow-up messages first: a large campaign never delays a reminder.
      const due = await this.prisma.message.findMany({ where: { ...base, campaignId: null }, orderBy: { scheduledAt: 'asc' }, take: BATCH });
      const campaign = await this.prisma.message.findMany({
        where: { ...base, campaignId: { not: null }, campaign: { status: 'SENDING' } },
        orderBy: { scheduledAt: 'asc' },
        take: CAMPAIGN_BATCH,
      });
      await this.deliverAll([...due, ...campaign], active, now, result);
    }
    await this.completeCampaigns(now);
    return result;
  }

  private async deliverAll(messages: MessageRow[], active: ActiveWhatsapp, now: Date, result: ProcessResult): Promise<void> {
    for (const m of messages) {
      // One faulty message must not block the rest of the queue. A message left in SENDING
      // is reported as interrupted by a later pass (STUCK_MS), never silently resent.
      try {
        const outcome = await this.claimAndDeliver(m, active, now);
        if (outcome) result[outcome]++;
      } catch (e) {
        this.logger.error(`Message ${m.id} could not be processed: ${(e as Error).message}`);
      }
    }
  }

  /** A sending campaign is completed once none of its messages is waiting or being sent. */
  private async completeCampaigns(now: Date): Promise<void> {
    const sending = await this.prisma.campaign.findMany({ where: { status: 'SENDING' }, select: { id: true } });
    for (const c of sending) {
      const pending = await this.prisma.message.count({ where: { campaignId: c.id, status: { in: ['QUEUED', 'SENDING'] } } });
      if (!pending) await this.prisma.campaign.updateMany({ where: { id: c.id, status: 'SENDING' }, data: { status: 'COMPLETED', completedAt: now } });
    }
  }

  private async scheduleReminders(now: Date, hoursBefore: number): Promise<number> {
    const appointments = await this.prisma.appointment.findMany({
      where: {
        status: { in: ['SCHEDULED', 'CONFIRMED'] },
        startAt: { gt: new Date(now.getTime() + MIN_REMINDER_LEAD_MS), lte: new Date(now.getTime() + hoursBefore * 3_600_000) },
        patient: { whatsappConsentAt: { not: null }, archivedAt: null, OR: [{ phone: { not: null } }, { guardianPhone: { not: null } }] },
      },
      select: { id: true, startAt: true },
      take: 500,
    });
    if (!appointments.length) return 0;
    const keys = appointments.flatMap((a) => [this.dedupeKey('APPOINTMENT_REMINDER', a), this.dedupeKey('APPOINTMENT_CONFIRMATION', a)]);
    const rows = await this.prisma.message.findMany({
      where: { dedupeKey: { in: keys }, status: { notIn: ['FAILED', 'CANCELLED'] } },
      select: { dedupeKey: true, createdAt: true },
    });
    const existing = new Map(rows.map((m) => [m.dedupeKey, m.createdAt]));
    let queued = 0;
    for (const a of appointments) {
      if (existing.has(this.dedupeKey('APPOINTMENT_REMINDER', a))) continue;
      // Booked inside the reminder window: the confirmation already gave the date and time.
      const confirmedAt = existing.get(this.dedupeKey('APPOINTMENT_CONFIRMATION', a));
      if (confirmedAt && confirmedAt.getTime() >= a.startAt.getTime() - hoursBefore * 3_600_000) continue;
      if (await this.queueAppointmentMessage(a.id, 'APPOINTMENT_REMINDER')) queued++;
    }
    return queued;
  }

  /** Is an appointment message still relevant (appointment unchanged, consent kept)? */
  private async obsoleteReason(m: MessageRow, now: Date): Promise<string | null> {
    if (!m.purpose) return null;
    if (m.purpose === 'MARKETING') {
      if (!m.patientId) return null;
      const p = await this.prisma.patient.findUnique({ where: { id: m.patientId }, select: { whatsappConsentAt: true, marketingConsentAt: true, archivedAt: true } });
      if (!p || !p.whatsappConsentAt || !p.marketingConsentAt || p.archivedAt) return 'The patient withdrew consent to promotional messages or was archived.';
      if (m.campaignId) {
        const c = await this.prisma.campaign.findUnique({ where: { id: m.campaignId }, select: { status: true } });
        if (c?.status === 'CANCELLED') return 'The campaign was cancelled.';
      }
      return null;
    }
    if (isFollowUpPurpose(m.purpose)) {
      if (!m.patientId) return null;
      const p = await this.prisma.patient.findUnique({ where: { id: m.patientId }, select: { whatsappConsentAt: true, archivedAt: true } });
      if (!p || !p.whatsappConsentAt || p.archivedAt) return 'The patient withdrew WhatsApp consent or was archived.';
      if (m.followUpRuleId) {
        const rule = await this.prisma.followUpRule.findUnique({ where: { id: m.followUpRuleId }, select: { isActive: true } });
        if (rule && !rule.isActive) return 'The follow-up rule was disabled.';
      }
      return null;
    }
    if (!isAppointmentPurpose(m.purpose) || !m.appointmentId) return null;
    const a = await this.prisma.appointment.findUnique({ where: { id: m.appointmentId }, include: { patient: { select: { whatsappConsentAt: true, archivedAt: true } } } });
    if (!a) return 'The appointment no longer exists.';
    if (!a.patient.whatsappConsentAt || a.patient.archivedAt) return 'The patient withdrew WhatsApp consent or was archived.';
    if (a.startAt <= now) return 'The appointment time has passed.';
    if (m.dedupeKey && m.dedupeKey !== this.dedupeKey(m.purpose, a)) return 'The appointment was rescheduled.';
    const cancelled = a.status === 'CANCELLED';
    if (m.purpose === 'APPOINTMENT_CANCELLATION' ? !cancelled : !['SCHEDULED', 'CONFIRMED'].includes(a.status)) return 'The appointment status changed.';
    return null;
  }

  private async claimAndDeliver(m: MessageRow, active: ActiveWhatsapp, now = new Date()): Promise<Counter | null> {
    const claim = await this.prisma.message.updateMany({ where: { id: m.id, status: 'QUEUED' }, data: { status: 'SENDING', attempts: { increment: 1 } } });
    if (claim.count !== 1) return null; // another worker took it

    const obsolete = await this.obsoleteReason(m, now);
    if (obsolete) {
      await this.prisma.message.update({ where: { id: m.id }, data: { status: 'CANCELLED', errorCode: 'obsolete', errorMessage: obsolete } });
      return 'cancelled';
    }
    if (!m.phone) {
      await this.prisma.message.update({ where: { id: m.id }, data: { status: 'FAILED', failedAt: now, errorCode: 'no_phone', errorMessage: 'No phone number.' } });
      return 'failed';
    }

    let result: SendResult;
    if (m.templateId) {
      const template = await this.prisma.messageTemplate.findUnique({ where: { id: m.templateId } });
      result = template
        ? await this.client.sendTemplate(active.credentials, { to: m.phone, name: template.providerName, languageCode: template.languageCode, params: (m.templateParams as string[] | null) ?? [] })
        : { ok: false, retryable: false, code: 'template_deleted', message: 'The template was deleted before sending.' };
    } else {
      result = await this.client.sendText(active.credentials, { to: m.phone, body: m.body });
    }

    if (result.ok) {
      await this.prisma.message.update({
        where: { id: m.id },
        data: { status: 'SENT', sentAt: new Date(), providerMessageId: result.providerMessageId, errorCode: null, errorMessage: null },
      });
      return 'sent';
    }
    const attempts = m.attempts + 1;
    if (result.retryable && attempts < MAX_ATTEMPTS) {
      await this.prisma.message.update({
        where: { id: m.id },
        data: { status: 'QUEUED', scheduledAt: new Date(now.getTime() + attempts * 5 * 60_000), errorCode: result.code, errorMessage: result.message },
      });
      return 'retried';
    }
    await this.markFailed(m, now, result.code, result.message);
    return 'failed';
  }

  private async markFailed(m: Pick<MessageRow, 'id' | 'patientId'>, at: Date, code: string, message: string) {
    await this.prisma.message.update({ where: { id: m.id }, data: { status: 'FAILED', failedAt: at, errorCode: code.slice(0, 50), errorMessage: message.slice(0, 500) } });
    const patient = m.patientId ? await this.prisma.patient.findUnique({ where: { id: m.patientId }, select: { firstName: true, lastName: true } }) : null;
    await this.notifications.notifyPermission(
      'communications.view',
      'MESSAGE_FAILED',
      { name: patient ? `${patient.lastName} ${patient.firstName}` : '' },
      m.patientId ? `/communications?patient=${m.patientId}` : '/communications',
    );
  }

  /** Sends a freshly queued message right away and returns its final state. */
  private async sendImmediately(m: MessageRow, active: ActiveWhatsapp): Promise<MessageRow> {
    await this.claimAndDeliver(m, active);
    return this.prisma.message.findUniqueOrThrow({ where: { id: m.id } });
  }

  // ── Manual sending (staff) ──

  private async requireActive(): Promise<ActiveWhatsapp> {
    const active = await this.settings.active();
    if (!active) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappDisabled, 'WhatsApp is not enabled');
    return active;
  }

  async sendTemplate(auth: AuthContext, input: z.output<typeof sendTemplateSchema>, meta: RequestMeta): Promise<MessageRow> {
    const active = await this.requireActive();
    const patient = await this.prisma.patient.findUnique({ where: { id: input.patientId } });
    if (!patient) throw Errors.notFound('Patient');
    const phone = contactPhone(patient);
    if (!phone) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappNoPhone, 'The patient has no phone number');
    if (!patient.whatsappConsentAt) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappNoConsent, 'The patient has not consented to WhatsApp messages');
    if (patient.archivedAt) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.patientArchived, 'Archived patient');
    const template = await this.prisma.messageTemplate.findFirst({ where: { id: input.templateId, isActive: true } });
    if (!template) throw new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.templateNotFound, 'Template not found');
    if (template.purpose === 'MARKETING' && !patient.marketingConsentAt) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.marketingNoConsent, 'The patient has not consented to promotional messages');
    }

    let message: MessageRow | null;
    if (input.appointmentId) {
      const appt = await this.prisma.appointment.findFirst({ where: { id: input.appointmentId, patientId: patient.id } });
      if (!appt) throw Errors.notFound('Appointment');
      // Use the selected template even if another language would be chosen automatically.
      const a = await this.prisma.appointment.findUniqueOrThrow({ where: { id: appt.id }, include: appointmentInclude });
      const values = this.valuesFor(template.variables as TemplateVariable[], a, await this.clinic(), template.locale);
      message = await this.prisma.message.create({
        data: {
          patientId: patient.id, appointmentId: a.id, templateId: template.id, channel: 'WHATSAPP', direction: 'OUTBOUND', purpose: template.purpose,
          status: 'QUEUED', phone, body: renderTemplate(template.body, values), templateParams: values, createdById: auth.user.id,
        },
      });
    } else {
      const vars = template.variables as TemplateVariable[];
      if (vars.some((v) => ['date', 'time', 'practitionerName', 'branchName'].includes(v))) {
        throw Errors.badRequest(ERROR_CODES.validation, 'This template needs an appointment');
      }
      const clinic = await this.clinic();
      const values = vars.map((v) =>
        v === 'patientFirstName' ? patient.firstName : v === 'patientLastName' ? patient.lastName : v === 'clinicName' ? (clinic?.name ?? '') : clinic?.phone ? formatAlgerianPhone(clinic.phone) : '',
      );
      message = await this.prisma.message.create({
        data: {
          patientId: patient.id, templateId: template.id, channel: 'WHATSAPP', direction: 'OUTBOUND', purpose: template.purpose,
          status: 'QUEUED', phone, body: renderTemplate(template.body, values), templateParams: values, createdById: auth.user.id,
        },
      });
    }
    const final = await this.sendImmediately(message, active);
    await this.audit.log({ action: AuditAction.messageSent, actorId: auth.user.id, entityType: 'message', entityId: final.id, meta, metadata: { kind: 'template', status: final.status } });
    return final;
  }

  /** Latest inbound WhatsApp message from this number, if within the 24-hour customer-service window. */
  async windowClosesAt(phone: string | null, now = new Date()): Promise<Date | null> {
    if (!phone) return null;
    const last = await this.prisma.message.findFirst({
      where: { phone, channel: 'WHATSAPP', direction: 'INBOUND' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (!last) return null;
    const closes = new Date(last.createdAt.getTime() + WHATSAPP_SESSION_HOURS * 3_600_000);
    return closes > now ? closes : null;
  }

  async sendText(auth: AuthContext, input: z.output<typeof sendTextSchema>, meta: RequestMeta): Promise<MessageRow> {
    const active = await this.requireActive();
    let phone = input.phone ?? null;
    let patientId: string | null = null;
    if (input.patientId) {
      const patient = await this.prisma.patient.findUnique({ where: { id: input.patientId } });
      if (!patient) throw Errors.notFound('Patient');
      phone = contactPhone(patient);
      patientId = patient.id;
      if (!phone) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappNoPhone, 'The patient has no phone number');
    }
    // Free-form messages are only allowed as a reply within 24 h (WhatsApp Business policy).
    if (!(await this.windowClosesAt(phone))) {
      throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappWindowClosed, 'Free-form messages are only allowed within 24 hours of the patient’s last message');
    }
    const message = await this.prisma.message.create({
      data: { patientId, channel: 'WHATSAPP', direction: 'OUTBOUND', status: 'QUEUED', phone, body: input.body, createdById: auth.user.id },
    });
    const final = await this.sendImmediately(message, active);
    await this.audit.log({ action: AuditAction.messageSent, actorId: auth.user.id, entityType: 'message', entityId: final.id, meta, metadata: { kind: 'text', status: final.status } });
    return final;
  }

  // ── Webhook ──

  /** Finds the patient for an inbound number; ambiguous numbers (shared by siblings) go to the last patient written to. */
  private async matchPatient(phone: string): Promise<{ id: string; firstName: string; lastName: string } | null> {
    const candidates = await this.prisma.patient.findMany({
      where: { OR: [{ phone }, { guardianPhone: phone }, { phoneSecondary: phone }] },
      select: { id: true, firstName: true, lastName: true, archivedAt: true },
      take: 10,
    });
    const active = candidates.filter((c) => !c.archivedAt);
    const pool = active.length ? active : candidates;
    if (pool.length <= 1) return pool[0] ?? null;
    const lastOutbound = await this.prisma.message.findFirst({
      where: { phone, direction: 'OUTBOUND', patientId: { in: pool.map((c) => c.id) } },
      orderBy: { createdAt: 'desc' },
      select: { patientId: true },
    });
    return pool.find((c) => c.id === lastOutbound?.patientId) ?? null;
  }

  async handleWebhook(payload: WebhookPayload): Promise<{ statuses: number; messages: number }> {
    let statuses = 0;
    let messages = 0;
    if (payload.object !== 'whatsapp_business_account') return { statuses, messages };
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {};
        for (const s of value.statuses ?? []) if (await this.applyStatus(s)) statuses++;
        for (const msg of value.messages ?? []) if (await this.storeInbound(msg)) messages++;
      }
    }
    return { statuses, messages };
  }

  private async applyStatus(s: WebhookStatus): Promise<boolean> {
    if (!s.id || !s.status) return false;
    const m = await this.prisma.message.findUnique({ where: { providerMessageId: s.id } });
    if (!m) return false;
    const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
    if (s.status === 'failed') {
      const err = s.errors?.[0];
      await this.markFailed(m, at, String(err?.code ?? 'failed'), [err?.title, err?.message, err?.error_data?.details].filter(Boolean).join(' — ') || 'Delivery failed');
      return true;
    }
    const next = s.status === 'sent' ? 'SENT' : s.status === 'delivered' ? 'DELIVERED' : s.status === 'read' ? 'READ' : null;
    if (!next || m.status === 'FAILED' || (STATUS_RANK[m.status] ?? 0) >= STATUS_RANK[next]!) return false;
    await this.prisma.message.update({
      where: { id: m.id },
      data: {
        status: next,
        ...(next === 'SENT' && !m.sentAt ? { sentAt: at } : {}),
        ...(next === 'DELIVERED' || next === 'READ' ? { deliveredAt: m.deliveredAt ?? at } : {}),
        ...(next === 'READ' ? { readAt: at } : {}),
      },
    });
    return true;
  }

  /** Registered by the AI module (avoids a circular module dependency). */
  setInboundHandler(handler: InboundHandler | null): void {
    this.inboundHandler = handler;
  }

  /** Resolves when inbound messages handed to the AI receptionist have been processed (tests, shutdown). */
  async drainInbound(): Promise<void> {
    while (this.inboundTasks.size) await Promise.allSettled([...this.inboundTasks]);
  }

  private async storeInbound(msg: WebhookMessage): Promise<boolean> {
    if (!msg.id || !msg.from || !/^\d{8,15}$/.test(msg.from)) return false;
    const phone = `+${msg.from}`;
    // Media is not stored: only a label (voice notes may be transcribed by the AI receptionist).
    const text = msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title ?? null;
    const body = text ?? `[${msg.type ?? 'message'}]`;
    const patient = await this.matchPatient(phone);
    let stored: MessageRow;
    try {
      stored = await this.prisma.message.create({
        data: {
          patientId: patient?.id ?? null,
          channel: 'WHATSAPP',
          direction: 'INBOUND',
          status: 'RECEIVED',
          phone,
          body: body.slice(0, 4096),
          providerMessageId: msg.id,
          // Meta timestamps have 1 s precision: keep the receipt time when it falls within that second.
          createdAt: msg.timestamp ? new Date(Math.min(Date.now(), Number(msg.timestamp) * 1000 + 999)) : new Date(),
        },
      });
    } catch (e) {
      if (isUniqueViolation(e)) return false; // Meta retried a delivery we already stored
      throw e;
    }
    // "STOP" withdraws consent to promotional messages (appointment messages are unaffected).
    if (isOptOutReply(text) && (await this.optOut(phone))) return true;
    await this.notifications.notifyPermission(
      'communications.view',
      'MESSAGE_RECEIVED',
      { name: patient ? `${patient.lastName} ${patient.firstName}` : phone },
      patient ? `/communications?patient=${patient.id}` : `/communications?phone=${encodeURIComponent(phone)}`,
    );
    if (this.inboundHandler && this.license.canUse('ai')) {
      const event: InboundEvent = {
        messageId: stored.id,
        phone,
        patientId: patient?.id ?? null,
        text: text ? text.slice(0, 4096) : null,
        audio: msg.type === 'audio' && msg.audio?.id ? { mediaId: msg.audio.id, mimeType: msg.audio.mime_type ?? 'audio/ogg' } : null,
      };
      // Not awaited: the webhook must answer Meta quickly; the reply is sent when ready.
      const task = this.inboundHandler(event)
        .catch((e: Error) => this.logger.error(`AI receptionist failed for message ${stored.id}: ${e.message}`))
        .finally(() => this.inboundTasks.delete(task));
      this.inboundTasks.add(task);
    }
    return true;
  }

  /**
   * Withdraws marketing consent for every patient using this number and cancels their
   * queued campaign messages. Returns false when no patient had marketing consent, so the
   * reply is then handled as an ordinary message.
   */
  private async optOut(phone: string): Promise<boolean> {
    const patients = await this.prisma.patient.findMany({
      where: { marketingConsentAt: { not: null }, OR: [{ phone }, { guardianPhone: phone }, { phoneSecondary: phone }] },
      select: { id: true },
    });
    if (!patients.length) return false;
    const ids = patients.map((p) => p.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.patient.updateMany({ where: { id: { in: ids } }, data: { marketingConsentAt: null } });
      await tx.message.updateMany({
        where: { patientId: { in: ids }, purpose: 'MARKETING', status: 'QUEUED' },
        data: { status: 'CANCELLED', errorCode: 'opted_out', errorMessage: 'The patient replied STOP.' },
      });
      for (const id of ids) {
        await this.audit.log({ action: AuditAction.marketingOptedOut, actorId: null, entityType: 'patient', entityId: id, metadata: { channel: 'WHATSAPP' } }, tx);
      }
    });
    return true;
  }

  // ── AI receptionist support ──

  /** Has a staff member written to this number since `since`? */
  async staffRepliedSince(phone: string, since: Date): Promise<boolean> {
    const n = await this.prisma.message.count({ where: { phone, direction: 'OUTBOUND', createdById: { not: null }, createdAt: { gte: since }, status: { notIn: ['FAILED', 'CANCELLED'] } } });
    return n > 0;
  }

  /** Free-form reply written by the AI receptionist, sent at once (24-hour window rules apply). */
  async sendAiText(phone: string, patientId: string | null, body: string): Promise<MessageRow | null> {
    const active = await this.settings.active();
    if (!active || !(await this.windowClosesAt(phone))) return null;
    const message = await this.prisma.message.create({
      data: { patientId, channel: 'WHATSAPP', direction: 'OUTBOUND', status: 'QUEUED', phone, body: body.slice(0, 4096), aiGenerated: true },
    });
    return this.sendImmediately(message, active);
  }

  async downloadMedia(mediaId: string, maxBytes: number) {
    const active = await this.settings.active();
    if (!active) return { ok: false as const, message: 'WhatsApp is not enabled' };
    return this.client.downloadMedia(active.credentials, mediaId, maxBytes);
  }

  /** Records the transcription of a voice note next to its label. */
  async setInboundTranscript(messageId: string, transcript: string): Promise<void> {
    await this.prisma.message.update({ where: { id: messageId }, data: { body: `[audio] ${transcript}`.slice(0, 4096) } });
  }
}
