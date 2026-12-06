import { Injectable } from '@nestjs/common';
import { Prisma } from '@dentclinic/database';
import type { ConversationDto, MessageDto, Paginated, ThreadDto, contactLogSchema, conversationQuerySchema, messageListQuerySchema } from '@dentclinic/shared';
import type { z } from 'zod';
import { Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { contactPhone, MessagingService } from './messaging.service.js';

export const messageInclude = { createdBy: { select: { firstName: true, lastName: true } } } satisfies Prisma.MessageInclude;
type MessageWithAuthor = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

export const toMessageDto = (m: MessageWithAuthor): MessageDto => ({
  id: m.id,
  patientId: m.patientId,
  appointmentId: m.appointmentId,
  channel: m.channel,
  direction: m.direction,
  purpose: m.purpose,
  status: m.status,
  phone: m.phone,
  body: m.body,
  errorMessage: m.errorMessage,
  createdBy: m.createdBy ? `${m.createdBy.firstName} ${m.createdBy.lastName}` : null,
  aiGenerated: m.aiGenerated,
  scheduledAt: m.scheduledAt.toISOString(),
  sentAt: m.sentAt?.toISOString() ?? null,
  deliveredAt: m.deliveredAt?.toISOString() ?? null,
  readAt: m.readAt?.toISOString() ?? null,
  createdAt: m.createdAt.toISOString(),
});

/** Conversation key: the patient, or the phone number for unknown senders. */
const keyWhere = (key: string): Prisma.MessageWhereInput =>
  key.startsWith('tel:') ? { patientId: null, phone: key.slice(4) } : { patientId: key };

@Injectable()
export class CommunicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly audit: AuditService,
  ) {}

  async conversations(q: z.output<typeof conversationQuerySchema>): Promise<Paginated<ConversationDto>> {
    const term = q.search?.trim() ?? '';
    const like = `%${term}%`;
    // Phones are stored as +213XXXXXXXXX: "0770 00 00 01" is searched as "770000001".
    const digits = /^[\d\s+().-]+$/.test(term) ? term.replace(/\D/g, '').replace(/^(213|0)/, '') : '';
    const phoneLike = digits.length >= 3 ? `%${digits}%` : like;
    const where = term
      ? Prisma.sql`WHERE (p.last_name LIKE ${like} OR p.first_name LIKE ${like} OR p.file_number LIKE ${like} OR m.phone LIKE ${phoneLike})`
      : Prisma.empty;
    const keyExpr = Prisma.sql`COALESCE(m.patient_id, CONCAT('tel:', m.phone))`;
    const [rows, totals] = await Promise.all([
      this.prisma.$queryRaw<{ k: string; last_at: Date }[]>`
        SELECT ${keyExpr} AS k, MAX(m.created_at) AS last_at
        FROM messages m LEFT JOIN patients p ON p.id = m.patient_id
        ${where}
        GROUP BY k ORDER BY last_at DESC
        LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      this.prisma.$queryRaw<{ n: bigint | number }[]>`
        SELECT COUNT(DISTINCT ${keyExpr}) AS n FROM messages m LEFT JOIN patients p ON p.id = m.patient_id ${where}`,
    ]);
    const items = await Promise.all(
      rows.filter((r) => r.k).map(async (r): Promise<ConversationDto> => {
        const scope = keyWhere(r.k);
        const [last, lastOutbound, patient] = await Promise.all([
          this.prisma.message.findFirst({ where: scope, orderBy: { createdAt: 'desc' } }),
          // A reply is a message a staff member or the AI receptionist actually sent (automatic reminders and failed sends do not count).
          this.prisma.message.findFirst({
            where: { ...scope, direction: 'OUTBOUND', OR: [{ createdById: { not: null } }, { aiGenerated: true }], status: { notIn: ['FAILED', 'CANCELLED'] } },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true },
          }),
          r.k.startsWith('tel:') ? null : this.prisma.patient.findUnique({ where: { id: r.k }, select: { firstName: true, lastName: true, fileNumber: true, phone: true, guardianPhone: true } }),
        ]);
        const awaitingReply = await this.prisma.message.count({
          where: { ...scope, channel: 'WHATSAPP', direction: 'INBOUND', ...(lastOutbound ? { createdAt: { gt: lastOutbound.createdAt } } : {}) },
        });
        return {
          patientId: patient ? r.k : null,
          phone: patient ? contactPhone(patient) : r.k.slice(4),
          patientName: patient ? `${patient.lastName} ${patient.firstName}` : null,
          fileNumber: patient?.fileNumber ?? null,
          lastMessageAt: new Date(r.last_at).toISOString(),
          lastBody: last?.body.slice(0, 140) ?? '',
          lastDirection: last?.direction ?? 'INBOUND',
          lastChannel: last?.channel ?? 'WHATSAPP',
          awaitingReply,
        };
      }),
    );
    return { items, total: Number(totals[0]?.n ?? 0), page: q.page, pageSize: q.pageSize };
  }

  async thread(q: z.output<typeof messageListQuerySchema>): Promise<ThreadDto> {
    let phone = q.phone ?? null;
    let consent = false;
    if (q.patientId) {
      const patient = await this.prisma.patient.findUnique({ where: { id: q.patientId }, select: { phone: true, guardianPhone: true, whatsappConsentAt: true } });
      if (!patient) throw Errors.notFound('Patient');
      phone = contactPhone(patient);
      consent = Boolean(patient.whatsappConsentAt);
    }
    const rows = await this.prisma.message.findMany({
      where: q.patientId ? { patientId: q.patientId } : { patientId: null, phone: q.phone! },
      include: messageInclude,
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    });
    const closes = await this.messaging.windowClosesAt(phone);
    return { messages: rows.reverse().map(toMessageDto), windowOpen: Boolean(closes), windowClosesAt: closes?.toISOString() ?? null, whatsappConsent: consent };
  }

  async logContact(auth: AuthContext, input: z.output<typeof contactLogSchema>, meta: RequestMeta): Promise<MessageDto> {
    const patient = await this.prisma.patient.findUnique({ where: { id: input.patientId }, select: { id: true, phone: true, guardianPhone: true } });
    if (!patient) throw Errors.notFound('Patient');
    if (input.appointmentId && !(await this.prisma.appointment.findFirst({ where: { id: input.appointmentId, patientId: patient.id } }))) {
      throw Errors.notFound('Appointment');
    }
    const row = await this.prisma.message.create({
      data: {
        patientId: patient.id,
        appointmentId: input.appointmentId,
        channel: input.channel,
        direction: input.direction,
        status: 'LOGGED',
        phone: input.channel === 'PHONE' ? contactPhone(patient) : null,
        body: input.body,
        createdById: auth.user.id,
      },
      include: messageInclude,
    });
    await this.audit.log({ action: AuditAction.contactLogged, actorId: auth.user.id, entityType: 'message', entityId: row.id, meta, metadata: { channel: input.channel } });
    return toMessageDto(row);
  }

  async byId(id: string): Promise<MessageDto> {
    const row = await this.prisma.message.findUnique({ where: { id }, include: messageInclude });
    if (!row) throw Errors.notFound('Message');
    return toMessageDto(row);
  }
}
