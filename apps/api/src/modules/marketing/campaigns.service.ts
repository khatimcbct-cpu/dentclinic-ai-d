import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@dentclinic/database';
import {
  CAMPAIGN_MAX_RECIPIENTS,
  ERROR_CODES,
  renderTemplate,
  type CampaignDto,
  type CampaignPreviewDto,
  type CampaignSegment,
  type CampaignStatsDto,
  type MessageTemplateDto,
  type Paginated,
  type TemplateVariable,
  type campaignListQuerySchema,
  type campaignSchema,
} from '@dentclinic/shared';
import type { z } from 'zod';
import { AppError, Errors } from '../../common/errors.js';
import type { AuthContext, RequestMeta } from '../../common/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { MessagingSettingsService, templateDto } from '../communications/messaging-settings.service.js';
import { MessagingService, contactPhone } from '../communications/messaging.service.js';

type CampaignInput = z.output<typeof campaignSchema>;
const include = { template: { select: { providerName: true, body: true } }, createdBy: { select: { firstName: true, lastName: true } } } satisfies Prisma.CampaignInclude;
type CampaignRow = Prisma.CampaignGetPayload<{ include: typeof include }>;

const emptyStats = (): CampaignStatsDto => ({ queued: 0, sent: 0, delivered: 0, read: 0, failed: 0, cancelled: 0 });

const monthsAgo = (now: Date, months: number) => {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d;
};
const yearsAgo = (now: Date, years: number) => {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d;
};

/**
 * Patients matched by a segment. With `consented`, only patients who may receive
 * promotional WhatsApp messages: both consents, a number, not archived.
 */
export function segmentWhere(seg: CampaignSegment, now: Date, consented: boolean): Prisma.PatientWhereInput {
  const and: Prisma.PatientWhereInput[] = [{ archivedAt: null }, { OR: [{ phone: { not: null } }, { guardianPhone: { not: null } }] }];
  if (consented) and.push({ whatsappConsentAt: { not: null }, marketingConsentAt: { not: null } });
  if (seg.sex) and.push({ sex: seg.sex });
  if (seg.wilayaCodes.length) and.push({ wilayaCode: { in: seg.wilayaCodes } });
  if (seg.branchId) and.push({ primaryBranchId: seg.branchId });
  if (seg.locale) and.push({ preferredLocale: seg.locale });
  // Age in whole years: born on or before (now - ageMin), and after (now - ageMax - 1).
  if (seg.ageMin !== null) and.push({ dateOfBirth: { lte: yearsAgo(now, seg.ageMin) } });
  if (seg.ageMax !== null) and.push({ dateOfBirth: { gt: yearsAgo(now, seg.ageMax + 1) } });
  if (seg.inactiveMonthsMin !== null) and.push({ appointments: { none: { status: 'COMPLETED', startAt: { gte: monthsAgo(now, seg.inactiveMonthsMin) } } } });
  if (seg.visitedWithinMonths !== null) and.push({ appointments: { some: { status: 'COMPLETED', startAt: { gte: monthsAgo(now, seg.visitedWithinMonths) } } } });
  if (seg.excludeWithUpcoming) and.push({ appointments: { none: { status: { in: ['SCHEDULED', 'CONFIRMED'] }, startAt: { gt: now } } } });
  return { AND: and };
}

/** Promotional WhatsApp campaigns sent through the existing message queue. */
@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly settings: MessagingSettingsService,
    private readonly audit: AuditService,
  ) {}

  private async stats(ids: string[]): Promise<Map<string, CampaignStatsDto>> {
    const map = new Map<string, CampaignStatsDto>(ids.map((id) => [id, emptyStats()]));
    if (!ids.length) return map;
    const rows = await this.prisma.message.groupBy({ by: ['campaignId', 'status'], where: { campaignId: { in: ids } }, _count: { _all: true } });
    for (const r of rows) {
      const s = map.get(r.campaignId!);
      if (!s) continue;
      const n = r._count._all;
      // A read message was also delivered and sent; counts are cumulative like the WhatsApp funnel.
      if (r.status === 'QUEUED' || r.status === 'SENDING') s.queued += n;
      if (r.status === 'SENT' || r.status === 'DELIVERED' || r.status === 'READ') s.sent += n;
      if (r.status === 'DELIVERED' || r.status === 'READ') s.delivered += n;
      if (r.status === 'READ') s.read += n;
      if (r.status === 'FAILED') s.failed += n;
      if (r.status === 'CANCELLED') s.cancelled += n;
    }
    return map;
  }

  private toDto(c: CampaignRow, stats: CampaignStatsDto): CampaignDto {
    return {
      id: c.id,
      name: c.name,
      templateId: c.templateId,
      templateName: c.template?.providerName ?? null,
      templateBody: c.template?.body ?? null,
      segment: c.segment as CampaignSegment,
      status: c.status,
      scheduledAt: c.scheduledAt?.toISOString() ?? null,
      recipientCount: c.recipientCount,
      startedAt: c.startedAt?.toISOString() ?? null,
      completedAt: c.completedAt?.toISOString() ?? null,
      cancelledAt: c.cancelledAt?.toISOString() ?? null,
      createdBy: c.createdBy ? `${c.createdBy.firstName} ${c.createdBy.lastName}` : null,
      createdAt: c.createdAt.toISOString(),
      stats,
    };
  }

  async templates(): Promise<MessageTemplateDto[]> {
    const rows = await this.prisma.messageTemplate.findMany({ where: { purpose: 'MARKETING', isActive: true }, orderBy: [{ locale: 'asc' }, { providerName: 'asc' }] });
    return rows.map(templateDto);
  }

  async list(q: z.output<typeof campaignListQuerySchema>): Promise<Paginated<CampaignDto>> {
    const where: Prisma.CampaignWhereInput = { ...(q.status !== 'all' ? { status: q.status } : {}), ...(q.search ? { name: { contains: q.search } } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.campaign.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.campaign.count({ where }),
    ]);
    const stats = await this.stats(rows.map((r) => r.id));
    return { items: rows.map((r) => this.toDto(r, stats.get(r.id)!)), total, page: q.page, pageSize: q.pageSize };
  }

  async byId(id: string): Promise<CampaignDto> {
    const row = await this.prisma.campaign.findUnique({ where: { id }, include });
    if (!row) throw Errors.notFound('Campaign');
    return this.toDto(row, (await this.stats([id])).get(id)!);
  }

  async preview(segment: CampaignSegment, now = new Date()): Promise<CampaignPreviewDto> {
    const [recipients, all] = await Promise.all([
      this.prisma.patient.count({ where: segmentWhere(segment, now, true) }),
      this.prisma.patient.count({ where: segmentWhere(segment, now, false) }),
    ]);
    return { recipients, withoutConsent: all - recipients, tooLarge: recipients > CAMPAIGN_MAX_RECIPIENTS };
  }

  private async assertTemplate(templateId: string) {
    const t = await this.prisma.messageTemplate.findUnique({ where: { id: templateId } });
    if (!t) throw new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.templateNotFound, 'Template not found');
    if (t.purpose !== 'MARKETING') {
      throw new AppError(HttpStatus.BAD_REQUEST, ERROR_CODES.templatePurposeMismatch, 'Campaigns use MARKETING templates', [{ path: 'templateId', message: ERROR_CODES.templatePurposeMismatch }]);
    }
    return t;
  }

  private async draft(id: string) {
    const c = await this.prisma.campaign.findUnique({ where: { id } });
    if (!c) throw Errors.notFound('Campaign');
    if (c.status !== 'DRAFT') throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.campaignNotEditable, 'Only draft campaigns can be changed');
    return c;
  }

  private data(input: CampaignInput) {
    return { name: input.name, templateId: input.templateId, segment: input.segment, scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null };
  }

  async create(auth: AuthContext, input: CampaignInput, meta: RequestMeta): Promise<CampaignDto> {
    await this.assertTemplate(input.templateId);
    const row = await this.prisma.campaign.create({ data: { ...this.data(input), createdById: auth.user.id } });
    await this.audit.log({ action: AuditAction.campaignCreated, actorId: auth.user.id, entityType: 'campaign', entityId: row.id, meta });
    return this.byId(row.id);
  }

  async update(auth: AuthContext, id: string, input: CampaignInput, meta: RequestMeta): Promise<CampaignDto> {
    await this.draft(id);
    await this.assertTemplate(input.templateId);
    await this.prisma.campaign.update({ where: { id }, data: this.data(input) });
    await this.audit.log({ action: AuditAction.campaignUpdated, actorId: auth.user.id, entityType: 'campaign', entityId: id, meta });
    return this.byId(id);
  }

  async remove(auth: AuthContext, id: string, meta: RequestMeta): Promise<void> {
    await this.draft(id);
    await this.prisma.campaign.delete({ where: { id } });
    await this.audit.log({ action: AuditAction.campaignDeleted, actorId: auth.user.id, entityType: 'campaign', entityId: id, meta });
  }

  /**
   * Queues one message per recipient and starts sending. The recipient list is fixed now;
   * consent is checked again for each message just before it is sent.
   */
  async launch(auth: AuthContext, id: string, meta: RequestMeta, now = new Date()): Promise<CampaignDto> {
    if (!(await this.settings.active())) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.whatsappDisabled, 'WhatsApp is not enabled');
    const campaign = await this.draft(id);
    if (!campaign.templateId) throw new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.templateNotFound, 'Template not found');
    const template = await this.assertTemplate(campaign.templateId);
    if (!template.isActive) throw new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.templateNotFound, 'The template is inactive');

    const patients = await this.prisma.patient.findMany({
      where: segmentWhere(campaign.segment as CampaignSegment, now, true),
      select: { id: true, firstName: true, lastName: true, phone: true, guardianPhone: true },
      orderBy: { createdAt: 'asc' },
      take: CAMPAIGN_MAX_RECIPIENTS + 1,
    });
    if (!patients.length) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.campaignNoRecipients, 'No patient matches this campaign');
    if (patients.length > CAMPAIGN_MAX_RECIPIENTS) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.campaignTooLarge, `A campaign is limited to ${CAMPAIGN_MAX_RECIPIENTS} recipients`);

    const clinic = await this.messaging.clinic();
    const variables = template.variables as TemplateVariable[];
    const scheduledAt = campaign.scheduledAt && campaign.scheduledAt > now ? campaign.scheduledAt : now;
    await this.prisma.$transaction(async (tx) => {
      // Conditional update: a double click or a second administrator cannot launch it twice.
      const res = await tx.campaign.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'SENDING', startedAt: now, recipientCount: patients.length } });
      if (!res.count) throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.campaignNotEditable, 'The campaign was already launched');
      await tx.message.createMany({
        data: patients.map((p) => {
          const values = this.messaging.valuesForPatient(variables, p, clinic);
          return {
            patientId: p.id,
            templateId: template.id,
            campaignId: id,
            channel: 'WHATSAPP' as const,
            direction: 'OUTBOUND' as const,
            purpose: 'MARKETING' as const,
            status: 'QUEUED' as const,
            phone: contactPhone(p),
            body: renderTemplate(template.body, values),
            templateParams: values,
            dedupeKey: `mkt:${id}:${p.id}`,
            scheduledAt,
            createdById: auth.user.id,
          };
        }),
      });
      await this.audit.log({ action: AuditAction.campaignLaunched, actorId: auth.user.id, entityType: 'campaign', entityId: id, meta, metadata: { recipients: patients.length } }, tx);
    });
    if (scheduledAt <= now) this.messaging.kick();
    return this.byId(id);
  }

  /** Stops a sending campaign: messages not yet sent are cancelled. */
  async cancel(auth: AuthContext, id: string, meta: RequestMeta, now = new Date()): Promise<CampaignDto> {
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.campaign.updateMany({ where: { id, status: 'SENDING' }, data: { status: 'CANCELLED', cancelledAt: now } });
      if (!res.count) {
        if (!(await tx.campaign.count({ where: { id } }))) throw Errors.notFound('Campaign');
        throw new AppError(HttpStatus.CONFLICT, ERROR_CODES.campaignNotEditable, 'Only a sending campaign can be cancelled');
      }
      await tx.message.updateMany({ where: { campaignId: id, status: 'QUEUED' }, data: { status: 'CANCELLED', errorCode: 'obsolete', errorMessage: 'The campaign was cancelled.' } });
      await this.audit.log({ action: AuditAction.campaignCancelled, actorId: auth.user.id, entityType: 'campaign', entityId: id, meta }, tx);
    });
    return this.byId(id);
  }
}
