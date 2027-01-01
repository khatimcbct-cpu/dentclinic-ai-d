import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import {
  BLOCKING_STATUSES,
  DEFAULT_TIMEZONE,
  ERROR_CODES,
  addDaysIso,
  formatAlgerianPhone,
  localIsoDate,
  localTime,
  pseudonymize,
  weekdayOf,
  type WorkingHours,
} from '@dentclinic/shared';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../communications/notifications.service.js';
import { AiClient, type ChatMessage, type ChatToolCall } from './ai.client.js';
import { AiSettingsService, type ActiveAi } from './ai-settings.service.js';
import { findFreeSlots } from './availability.js';
import { systemPrompt, toolDefinitions } from './receptionist.prompt.js';

const TZ = DEFAULT_TIMEZONE;
const MAX_TOOL_ROUNDS = 5;
/** Recent messages sent with each request: enough context, fewer tokens, faster answers. */
const HISTORY_LIMIT = 24;
const SEARCH_DAYS = 14;
const LEAD_MINUTES = 60;
const WEEKDAY_NAMES = { sat: 'Saturday', sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' } as const;

type ConversationRow = Prisma.AiConversationGetPayload<object>;
const patientSelect = { id: true, firstName: true, lastName: true, firstNameAr: true, lastNameAr: true, guardianName: true, archivedAt: true } as const;
type PatientRow = Prisma.PatientGetPayload<{ select: typeof patientSelect }>;

interface TurnContext {
  conversation: ConversationRow;
  patient: PatientRow | null;
  ai: ActiveAi;
  byUserId: string | null;
  canBook: boolean;
  canCancel: boolean;
}

export interface TurnResult {
  reply: string | null;
  handedOff: boolean;
}

/** A provider failure, kept distinct so channels can decide what to do (console: error; WhatsApp: hand off). */
export class AiProviderFailure extends AppError {
  constructor(message: string) {
    super(HttpStatus.BAD_GATEWAY, ERROR_CODES.aiProviderError, message);
  }
}

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const isoDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const hhmm = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);
const drName = (p: { firstName: string; lastName: string }) => `Dr ${p.firstName} ${p.lastName}`;

/**
 * The AI receptionist: builds a pseudonymised conversation, lets the model call a small set
 * of tools that the API executes (availability, booking, cancellation, hand-off) and stores
 * every step locally. The model never touches the database directly.
 */
@Injectable()
export class ReceptionistService {
  private readonly logger = new Logger(ReceptionistService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AiSettingsService,
    private readonly client: AiClient,
    private readonly appointments: AppointmentsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async requireActive(): Promise<ActiveAi> {
    const ai = await this.settings.active();
    if (!ai) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.aiDisabled, 'The AI receptionist is not enabled');
    return ai;
  }

  /**
   * Processes one patient message and returns the assistant's reply. The user message is always
   * stored, even when no reply can be produced (limits, provider error).
   */
  async respond(conversationId: string, text: string, opts: { byUserId: string | null }): Promise<TurnResult> {
    const ai = await this.requireActive();
    const conversation = await this.prisma.aiConversation.findUnique({ where: { id: conversationId } });
    if (!conversation) throw new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.notFound, 'Conversation not found');
    if (conversation.status !== 'ACTIVE') throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.aiConversationClosed, 'The assistant no longer answers in this conversation');

    await this.prisma.aiMessage.create({ data: { conversationId, role: 'USER', content: text } });
    await this.touch(conversationId);

    if ((await this.settings.repliesToday()) >= ai.config.dailyReplyLimit) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, ERROR_CODES.aiLimitReached, 'Daily AI reply limit reached');
    }
    if (conversation.replies >= ai.config.maxRepliesPerConversation) {
      await this.handOff(conversation, 'Limite de réponses automatiques atteinte pour cette conversation.', opts.byUserId);
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, ERROR_CODES.aiLimitReached, 'Reply limit reached for this conversation');
    }

    const patient = conversation.patientId ? await this.prisma.patient.findUnique({ where: { id: conversation.patientId }, select: patientSelect }) : null;
    const known = Boolean(patient && !patient.archivedAt);
    const ctx: TurnContext = {
      conversation,
      patient: known ? patient : null,
      ai,
      byUserId: opts.byUserId,
      canBook: known && ai.config.allowBooking,
      canCancel: known && ai.config.allowCancellation,
    };
    return this.runModel(ctx);
  }

  private async runModel(ctx: TurnContext): Promise<TurnResult> {
    const { conversation, ai } = ctx;
    const names = ctx.patient ? [ctx.patient.firstName, ctx.patient.lastName, ctx.patient.firstNameAr, ctx.patient.lastNameAr, ctx.patient.guardianName] : [];
    const messages: ChatMessage[] = [{ role: 'system', content: await this.buildSystemPrompt(ctx) }, ...(await this.history(conversation.id, names))];
    const tools = toolDefinitions({ canBook: ctx.canBook, canCancel: ctx.canCancel, knownPatient: Boolean(ctx.patient) });
    let handedOff = false;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      // Last round: no tools, so the model must produce a reply.
      const result = await this.client.chat(ai.endpoint, ai.apiKey, { model: ai.config.model, messages, tools: round < MAX_TOOL_ROUNDS ? tools : undefined });
      if (!result.ok) {
        this.logger.warn(`AI provider error (${result.status ?? 'network'}): ${result.message}`);
        throw new AiProviderFailure(result.message);
      }
      await this.prisma.aiConversation.update({
        where: { id: conversation.id },
        data: { promptTokens: { increment: result.promptTokens }, completionTokens: { increment: result.completionTokens } },
      });

      if (result.toolCalls.length) {
        await this.prisma.aiMessage.create({
          data: {
            conversationId: conversation.id,
            role: 'ASSISTANT',
            content: result.content ?? '',
            toolCalls: result.toolCalls as unknown as Prisma.InputJsonValue,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
          },
        });
        messages.push({ role: 'assistant', content: result.content, tool_calls: result.toolCalls });
        for (const call of result.toolCalls) {
          const output = await this.runTool(ctx, call);
          if (call.function.name === 'transfer_to_staff' && output['ok']) handedOff = true;
          const content = JSON.stringify(output);
          await this.prisma.aiMessage.create({
            data: { conversationId: conversation.id, role: 'TOOL', content, toolName: call.function.name.slice(0, 60), toolCallId: call.id.slice(0, 100), toolArgs: parseArgs(call) as Prisma.InputJsonValue },
          });
          messages.push({ role: 'tool', tool_call_id: call.id, content });
        }
        continue;
      }

      const reply = result.content?.trim() || null;
      if (reply) {
        await this.prisma.aiMessage.create({
          data: { conversationId: conversation.id, role: 'ASSISTANT', content: reply, promptTokens: result.promptTokens, completionTokens: result.completionTokens },
        });
        await this.prisma.aiConversation.update({ where: { id: conversation.id }, data: { replies: { increment: 1 }, lastActivityAt: new Date() } });
      }
      return { reply, handedOff };
    }
    return { reply: null, handedOff };
  }

  private async buildSystemPrompt(ctx: TurnContext): Promise<string> {
    const clinic = await this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { name: true, phone: true, address: true, commune: true, workingHours: true } });
    const now = new Date();
    const today = localIsoDate(now, TZ);
    return systemPrompt({
      assistantName: ctx.ai.config.assistantName,
      clinicName: clinic?.name ?? 'Clinique dentaire',
      clinicPhone: clinic?.phone ? formatAlgerianPhone(clinic.phone) : null,
      clinicAddress: [clinic?.address, clinic?.commune].filter(Boolean).join(', ') || null,
      workingHours: clinic?.workingHours as WorkingHours,
      clinicInstructions: ctx.ai.config.clinicInstructions,
      today,
      weekday: WEEKDAY_NAMES[weekdayOf(today)],
      time: localTime(now, TZ),
      knownPatient: Boolean(ctx.patient),
      canBook: ctx.canBook,
      canCancel: ctx.canCancel,
    });
  }

  /** Stored conversation in provider format, with identifiers redacted. Starts at a user turn. */
  private async history(conversationId: string, names: (string | null)[]): Promise<ChatMessage[]> {
    const rows = (await this.prisma.aiMessage.findMany({ where: { conversationId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: HISTORY_LIMIT })).reverse();
    const firstUser = rows.findIndex((m) => m.role === 'USER');
    return rows.slice(Math.max(firstUser, 0)).map((m): ChatMessage => {
      if (m.role === 'USER') return { role: 'user', content: pseudonymize(m.content, names) };
      if (m.role === 'TOOL') return { role: 'tool', tool_call_id: m.toolCallId ?? '', content: m.content };
      const calls = m.toolCalls as ChatToolCall[] | null;
      return calls?.length ? { role: 'assistant', content: m.content ? pseudonymize(m.content, names) : null, tool_calls: calls } : { role: 'assistant', content: pseudonymize(m.content, names) };
    });
  }

  private touch(conversationId: string) {
    return this.prisma.aiConversation.update({ where: { id: conversationId }, data: { lastActivityAt: new Date() } });
  }

  // ── Tools ──

  private async runTool(ctx: TurnContext, call: ChatToolCall): Promise<Record<string, unknown>> {
    const args = parseArgs(call);
    try {
      switch (call.function.name) {
        case 'list_services':
          return await this.listServices();
        case 'find_available_slots':
          return await this.findSlots(ctx, args);
        case 'list_upcoming_appointments':
          return ctx.patient ? await this.upcoming(ctx.patient.id) : { ok: false, error: 'unknown_caller' };
        case 'book_appointment':
          return ctx.canBook ? await this.book(ctx, args) : { ok: false, error: 'not_allowed' };
        case 'cancel_appointment':
          return ctx.canCancel ? await this.cancel(ctx, args) : { ok: false, error: 'not_allowed' };
        case 'transfer_to_staff':
          await this.handOff(ctx.conversation, s(args['reason'])?.slice(0, 500) ?? null, ctx.byUserId);
          return { ok: true };
        default:
          return { ok: false, error: 'unknown_tool' };
      }
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: e.code };
      this.logger.error(`Tool ${call.function.name} failed: ${(e as Error).message}`);
      return { ok: false, error: 'internal_error' };
    }
  }

  private async activeBranches() {
    return this.prisma.branch.findMany({ where: { deletedAt: null, isActive: true }, orderBy: [{ isMain: 'desc' }, { name: 'asc' }], select: { id: true, name: true, address: true, commune: true, isMain: true } });
  }

  private async listServices() {
    const [branches, practitioners, types] = await Promise.all([
      this.activeBranches(),
      this.prisma.practitioner.findMany({
        where: { deletedAt: null, isActive: true },
        select: { id: true, firstName: true, lastName: true, specialty: true, branches: { select: { branchId: true } } },
        orderBy: { lastName: 'asc' },
      }),
      this.prisma.appointmentType.findMany({ where: { deletedAt: null, isActive: true }, select: { id: true, name: true, durationMinutes: true }, orderBy: { name: 'asc' } }),
    ]);
    return {
      ok: true,
      branches: branches.map((b) => ({ id: b.id, name: b.name, address: [b.address, b.commune].filter(Boolean).join(', ') || null, main: b.isMain })),
      practitioners: practitioners.map((p) => ({ id: p.id, name: drName(p), specialty: p.specialty, branch_ids: p.branches.map((b) => b.branchId) })),
      services: types.map((t) => ({ id: t.id, name: t.name, duration_minutes: t.durationMinutes })),
    };
  }

  /** Resolves branch, practitioners and duration for a search or a booking. */
  private async resolveScope(args: Record<string, unknown>) {
    const branches = await this.activeBranches();
    const practitionerId = s(args['practitioner_id']);
    let branch = branches.find((b) => b.id === s(args['branch_id']));
    if (s(args['branch_id']) && !branch) return { error: 'unknown_branch' as const };
    const practitioners = await this.prisma.practitioner.findMany({
      where: { deletedAt: null, isActive: true, ...(practitionerId ? { id: practitionerId } : {}) },
      select: { id: true, firstName: true, lastName: true, branches: { select: { branchId: true } } },
      orderBy: { lastName: 'asc' },
    });
    if (practitionerId && !practitioners.length) return { error: 'unknown_practitioner' as const };
    branch ??= practitionerId ? branches.find((b) => practitioners[0]!.branches.some((pb) => pb.branchId === b.id)) : branches[0];
    if (!branch) return { error: 'no_branch' as const };
    const inBranch = practitioners.filter((p) => p.branches.some((pb) => pb.branchId === branch.id));
    if (!inBranch.length) return { error: 'practitioner_not_in_branch' as const };
    const typeId = s(args['service_id']);
    const type = typeId ? await this.prisma.appointmentType.findFirst({ where: { id: typeId, deletedAt: null, isActive: true } }) : null;
    if (typeId && !type) return { error: 'unknown_service' as const };
    const clinic = await this.prisma.clinicSettings.findUnique({ where: { id: 1 }, select: { defaultAppointmentMinutes: true, workingHours: true } });
    return {
      branch,
      practitioners: inBranch,
      type,
      duration: type?.durationMinutes ?? clinic?.defaultAppointmentMinutes ?? 30,
      workingHours: clinic?.workingHours as WorkingHours,
    };
  }

  private async slotsFor(scope: Exclude<Awaited<ReturnType<ReceptionistService['resolveScope']>>, { error: string }>, patientId: string | null, from: string, to: string, opts: { partOfDay?: 'morning' | 'afternoon'; limit: number; maxPerDay: number; step?: number }) {
    const ids = scope.practitioners.map((p) => p.id);
    const rangeStart = new Date(`${from}T00:00:00Z`).getTime() - 86_400_000;
    const rangeEnd = new Date(`${to}T00:00:00Z`).getTime() + 2 * 86_400_000;
    const busy = await this.prisma.appointment.findMany({
      where: {
        status: { in: [...BLOCKING_STATUSES] },
        startAt: { lt: new Date(rangeEnd) },
        endAt: { gt: new Date(rangeStart) },
        OR: [{ practitionerId: { in: ids } }, ...(patientId ? [{ patientId }] : [])],
      },
      select: { practitionerId: true, patientId: true, startAt: true, endAt: true },
    });
    return findFreeSlots({
      workingHours: scope.workingHours,
      timezone: TZ,
      fromDate: from,
      toDate: to,
      durationMinutes: scope.duration,
      practitionerIds: ids,
      busy: busy.flatMap((b) => [
        { practitionerId: b.practitionerId, startAt: b.startAt, endAt: b.endAt },
        ...(patientId && b.patientId === patientId ? [{ practitionerId: null, startAt: b.startAt, endAt: b.endAt }] : []),
      ]),
      now: new Date(),
      leadMinutes: LEAD_MINUTES,
      partOfDay: opts.partOfDay,
      stepMinutes: opts.step,
      limit: opts.limit,
      maxPerDay: opts.maxPerDay,
    });
  }

  private searchWindow(args: Record<string, unknown>) {
    const today = localIsoDate(new Date(), TZ);
    const last = addDaysIso(today, SEARCH_DAYS);
    const from = [isoDate(args['from_date']) ?? today, today].sort().at(-1)!;
    const to = [isoDate(args['to_date']) ?? last, last].sort()[0]!;
    return { today, last, from, to };
  }

  private async findSlots(ctx: TurnContext, args: Record<string, unknown>) {
    const scope = await this.resolveScope(args);
    if ('error' in scope) return { ok: false, error: scope.error };
    const { from, to, last } = this.searchWindow(args);
    if (from > to) return { ok: false, error: 'outside_booking_window', bookable_until: last };
    const part = args['part_of_day'] === 'morning' || args['part_of_day'] === 'afternoon' ? args['part_of_day'] : undefined;
    const slots = await this.slotsFor(scope, ctx.patient?.id ?? null, from, to, { partOfDay: part, limit: 8, maxPerDay: from === to ? 8 : 3 });
    const names = new Map(scope.practitioners.map((p) => [p.id, drName(p)]));
    return {
      ok: true,
      branch: { id: scope.branch.id, name: scope.branch.name },
      service: scope.type ? { id: scope.type.id, name: scope.type.name } : null,
      duration_minutes: scope.duration,
      slots: slots.map((x) => ({ date: x.date, weekday: WEEKDAY_NAMES[weekdayOf(x.date)], start_time: x.startTime, practitioner_id: x.practitionerId, practitioner_name: names.get(x.practitionerId) })),
      ...(slots.length ? {} : { note: 'No free slot in this range.' }),
    };
  }

  private async upcoming(patientId: string) {
    const rows = await this.prisma.appointment.findMany({
      where: { patientId, status: { in: ['SCHEDULED', 'CONFIRMED'] }, startAt: { gt: new Date() } },
      orderBy: { startAt: 'asc' },
      take: 10,
      include: { practitioner: { select: { firstName: true, lastName: true } }, branch: { select: { name: true } }, type: { select: { name: true } } },
    });
    return {
      ok: true,
      appointments: rows.map((a) => ({
        id: a.id,
        date: localIsoDate(a.startAt, TZ),
        weekday: WEEKDAY_NAMES[weekdayOf(localIsoDate(a.startAt, TZ))],
        start_time: localTime(a.startAt, TZ),
        practitioner_name: drName(a.practitioner),
        branch: a.branch.name,
        service: a.type?.name ?? null,
        status: a.status,
      })),
    };
  }

  private async book(ctx: TurnContext, args: Record<string, unknown>) {
    const patient = ctx.patient!;
    const date = isoDate(args['date']);
    const time = hhmm(args['start_time']);
    if (!date || !time || !s(args['practitioner_id']) || !s(args['branch_id'])) return { ok: false, error: 'invalid_arguments' };
    const scope = await this.resolveScope(args);
    if ('error' in scope) return { ok: false, error: scope.error };
    const { from, to } = this.searchWindow({});
    if (date < from || date > to) return { ok: false, error: 'outside_booking_window' };
    // The slot must still be free and inside opening hours (15-minute grid tolerance).
    const free = await this.slotsFor(scope, patient.id, date, date, { limit: 200, maxPerDay: 200, step: 15 });
    if (!free.some((x) => x.startTime === time)) return { ok: false, error: 'slot_unavailable' };
    const reason = s(args['reason'])?.slice(0, 200) ?? null;
    const appt = await this.appointments.createForAssistant(
      {
        branchId: scope.branch.id,
        patientId: patient.id,
        practitionerId: scope.practitioners[0]!.id,
        roomId: null,
        typeId: scope.type?.id ?? null,
        date,
        startTime: time,
        durationMinutes: scope.duration,
        reason,
        notes: null,
      },
      { conversationId: ctx.conversation.id, byUserId: ctx.byUserId },
    );
    await this.audit.log({ action: AuditAction.aiAppointmentBooked, actorId: ctx.byUserId, entityType: 'appointment', entityId: appt.id, metadata: { aiConversationId: ctx.conversation.id, channel: ctx.conversation.channel } });
    await this.notifications.notifyPermission(
      'appointments.view',
      'AI_BOOKED',
      { name: `${patient.lastName} ${patient.firstName}`, date: appt.date.split('-').reverse().join('/'), time: appt.startTime },
      `/calendar?date=${appt.date}`,
    );
    return {
      ok: true,
      appointment: { id: appt.id, date: appt.date, weekday: WEEKDAY_NAMES[weekdayOf(appt.date)], start_time: appt.startTime, duration_minutes: appt.durationMinutes, practitioner_name: drName(appt.practitioner), branch: appt.branchName, service: appt.type?.name ?? null },
    };
  }

  private async cancel(ctx: TurnContext, args: Record<string, unknown>) {
    const id = s(args['appointment_id']);
    if (!id) return { ok: false, error: 'invalid_arguments' };
    const appt = await this.appointments.cancelForAssistant(id, ctx.patient!.id, { conversationId: ctx.conversation.id, byUserId: ctx.byUserId });
    await this.audit.log({ action: AuditAction.aiAppointmentCancelled, actorId: ctx.byUserId, entityType: 'appointment', entityId: appt.id, metadata: { aiConversationId: ctx.conversation.id, channel: ctx.conversation.channel } });
    return { ok: true, cancelled: { id: appt.id, date: appt.date, start_time: appt.startTime } };
  }

  /** Stops automatic replies in this conversation and alerts the reception team. */
  async handOff(conversation: ConversationRow, reason: string | null, byUserId: string | null): Promise<void> {
    const res = await this.prisma.aiConversation.updateMany({ where: { id: conversation.id, status: 'ACTIVE' }, data: { status: 'HANDED_OFF', handoffReason: reason } });
    if (!res.count) return;
    await this.audit.log({ action: AuditAction.aiHandedOff, actorId: byUserId, entityType: 'ai_conversation', entityId: conversation.id, metadata: { channel: conversation.channel } });
    const patient = conversation.patientId ? await this.prisma.patient.findUnique({ where: { id: conversation.patientId }, select: { firstName: true, lastName: true } }) : null;
    await this.notifications.notifyPermission(
      'ai.view',
      'AI_HANDOFF',
      { name: patient ? `${patient.lastName} ${patient.firstName}` : conversation.phone ? formatAlgerianPhone(conversation.phone) : '' },
      `/ai-receptionist?conversation=${conversation.id}`,
    );
  }
}

function parseArgs(call: ChatToolCall): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(call.function.arguments || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
