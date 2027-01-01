'use client';
import {
  CAMPAIGN_MAX_RECIPIENTS,
  SEXES,
  SUPPORTED_LOCALES,
  campaignSchema,
  renderTemplate,
  type CampaignDto,
  type CampaignPreviewDto,
  type CampaignSegmentInput,
  type CampaignStatus,
  type MessageTemplateDto,
  type Paginated,
} from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  NativeSelect,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Megaphone, Pencil, Plus, Send, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { WilayaSelect } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import { errorMessage, fieldError, fromLocalInput, serverIssues, toLocalInput, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useBranches } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 20;
const STATUS_VARIANT: Record<CampaignStatus, 'outline' | 'warning' | 'success' | 'destructive'> = { DRAFT: 'outline', SENDING: 'warning', COMPLETED: 'success', CANCELLED: 'destructive' };

type SegmentForm = {
  inactiveMonthsMin: string;
  visitedWithinMonths: string;
  ageMin: string;
  ageMax: string;
  sex: string;
  wilaya: string;
  branchId: string;
  locale: string;
  excludeWithUpcoming: boolean;
};

const toForm = (s?: CampaignDto['segment']): SegmentForm => ({
  inactiveMonthsMin: s?.inactiveMonthsMin?.toString() ?? '',
  visitedWithinMonths: s?.visitedWithinMonths?.toString() ?? '',
  ageMin: s?.ageMin?.toString() ?? '',
  ageMax: s?.ageMax?.toString() ?? '',
  sex: s?.sex ?? '',
  wilaya: s?.wilayaCodes[0]?.toString() ?? '',
  branchId: s?.branchId ?? '',
  locale: s?.locale ?? '',
  excludeWithUpcoming: s?.excludeWithUpcoming ?? true,
});

const toSegment = (f: SegmentForm): CampaignSegmentInput => ({
  inactiveMonthsMin: f.inactiveMonthsMin,
  visitedWithinMonths: f.visitedWithinMonths,
  ageMin: f.ageMin,
  ageMax: f.ageMax,
  sex: f.sex,
  wilayaCodes: f.wilaya ? [Number(f.wilaya)] : [],
  branchId: f.branchId || null,
  locale: f.locale,
  excludeWithUpcoming: f.excludeWithUpcoming,
});

function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Template text with each variable shown by its label (no patient data is loaded). */
function useTemplatePreview() {
  const { t } = useI18n();
  return (tpl: Pick<MessageTemplateDto, 'body' | 'variables'>) => renderTemplate(tpl.body, tpl.variables.map((v) => `[${t(`templateVariables.${v}`)}]`));
}

function CampaignDialog({ campaign, onClose }: { campaign: CampaignDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const queryClient = useQueryClient();
  const existing = campaign === 'new' ? null : campaign;
  const me = useCurrentUser();
  const branches = useBranches();
  const templates = useQuery({ queryKey: ['campaigns', 'templates'], queryFn: () => api<MessageTemplateDto[]>('/campaigns/templates') });
  const preview = useTemplatePreview();
  const [name, setName] = useState(existing?.name ?? '');
  const [templateId, setTemplateId] = useState(existing?.templateId ?? '');
  const [scheduledAt, setScheduledAt] = useState(existing?.scheduledAt ? toLocalInput(existing.scheduledAt) : '');
  const [segment, setSegment] = useState<SegmentForm>(toForm(existing?.segment));
  const [issues, setIssues] = useState<Record<string, string>>({});
  const set = <K extends keyof SegmentForm>(k: K, v: SegmentForm[K]) => setSegment((s) => ({ ...s, [k]: v }));

  const debounced = useDebounced(segment);
  const count = useQuery({
    queryKey: ['campaigns', 'preview', debounced],
    queryFn: () => api<CampaignPreviewDto>('/campaigns/preview', { method: 'POST', body: { segment: toSegment(debounced) } }),
    retry: false,
  });
  const template = templates.data?.find((x) => x.id === templateId);

  const save = useMutation({
    mutationFn: (body: object) => (existing ? api(`/campaigns/${existing.id}`, { method: 'PUT', body }) : api('/campaigns', { method: 'POST', body })),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name, templateId, segment: toSegment(segment), scheduledAt: fromLocalInput(scheduledAt) || null };
    const parsed = campaignSchema.safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    setIssues({});
    save.mutate(parsed.data);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(existing ? 'campaigns.edit' : 'campaigns.new')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          <FormField label={t('campaigns.name')} error={err('name')}>
            <Input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('campaigns.template')} error={err('templateId')}>
            <NativeSelect value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">{t('fields.selectPlaceholder')}</option>
              {templates.data?.map((x) => <option key={x.id} value={x.id}>{x.providerName} ({t(`languages.${x.locale}`)})</option>)}
            </NativeSelect>
          </FormField>
          {templates.data?.length === 0 && (
            <Alert variant="info">
              {t('campaigns.noTemplates')}{' '}
              {can(me, 'communications.configure') && <Link className="underline" href="/settings/whatsapp">{t('nav.whatsapp')}</Link>}
            </Alert>
          )}
          {template && <p className="whitespace-pre-wrap rounded-md border bg-muted/50 p-3 text-sm">{preview(template)}</p>}

          <fieldset className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">{t('campaigns.segment')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label={t('campaigns.inactiveMonthsMin')} error={err('segment.inactiveMonthsMin')}>
                <Input type="number" dir="ltr" min={1} max={120} value={segment.inactiveMonthsMin} onChange={(e) => set('inactiveMonthsMin', e.target.value)} />
              </FormField>
              <FormField label={t('campaigns.visitedWithinMonths')} error={err('segment.visitedWithinMonths')}>
                <Input type="number" dir="ltr" min={1} max={120} value={segment.visitedWithinMonths} onChange={(e) => set('visitedWithinMonths', e.target.value)} />
              </FormField>
              <FormField label={t('campaigns.ageMin')} error={err('segment.ageMin')}>
                <Input type="number" dir="ltr" min={0} max={120} value={segment.ageMin} onChange={(e) => set('ageMin', e.target.value)} />
              </FormField>
              <FormField label={t('campaigns.ageMax')} error={err('segment.ageMax')}>
                <Input type="number" dir="ltr" min={0} max={120} value={segment.ageMax} onChange={(e) => set('ageMax', e.target.value)} />
              </FormField>
              <FormField label={t('fields.sex')}>
                <NativeSelect value={segment.sex} onChange={(e) => set('sex', e.target.value)}>
                  <option value="">{t('common.all')}</option>
                  {SEXES.map((x) => <option key={x} value={x}>{t(`sexes.${x}`)}</option>)}
                </NativeSelect>
              </FormField>
              <FormField label={t('fields.wilaya')}>
                <WilayaSelect value={segment.wilaya} onChange={(e) => set('wilaya', e.target.value)} />
              </FormField>
              {branches.data && branches.data.length > 1 && (
                <FormField label={t('campaigns.branch')}>
                  <NativeSelect value={segment.branchId} onChange={(e) => set('branchId', e.target.value)}>
                    <option value="">{t('common.all')}</option>
                    {branches.data.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </NativeSelect>
                </FormField>
              )}
              <FormField label={t('campaigns.language')}>
                <NativeSelect value={segment.locale} onChange={(e) => set('locale', e.target.value)}>
                  <option value="">{t('common.all')}</option>
                  {SUPPORTED_LOCALES.map((l) => <option key={l} value={l}>{t(`languages.${l}`)}</option>)}
                </NativeSelect>
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={segment.excludeWithUpcoming} onChange={(e) => set('excludeWithUpcoming', e.target.checked)} /> {t('campaigns.excludeWithUpcoming')}
            </label>
            <div className="flex items-center gap-2 rounded-md bg-muted/50 p-2 text-sm" aria-live="polite">
              <Users className="size-4 text-muted-foreground" aria-hidden />
              {count.isFetching && !count.data ? (
                t('common.loading')
              ) : count.error ? (
                <span className="text-destructive">{errorMessage(i18n, count.error)}</span>
              ) : count.data ? (
                <span>
                  {t('campaigns.recipients', { count: formatNumber(count.data.recipients, locale) })}
                  <span className="text-muted-foreground"> · {t('campaigns.withoutConsent', { count: formatNumber(count.data.withoutConsent, locale) })}</span>
                </span>
              ) : null}
            </div>
            {count.data?.tooLarge && <Alert variant="info">{t('campaigns.tooLarge', { max: formatNumber(CAMPAIGN_MAX_RECIPIENTS, locale) })}</Alert>}
          </fieldset>

          <FormField label={t('campaigns.scheduledAt')} hint={t('campaigns.scheduledAtHint')} error={err('scheduledAt')}>
            <Input type="datetime-local" dir="ltr" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t(existing ? 'common.save' : 'campaigns.saveDraft')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CampaignsPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const manage = can(me, 'marketing.manage');
  const [status, setStatus] = useState<CampaignStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<CampaignDto | 'new' | null>(null);
  const [launching, setLaunching] = useState<CampaignDto | null>(null);
  const [cancelling, setCancelling] = useState<CampaignDto | null>(null);
  const [deleting, setDeleting] = useState<CampaignDto | null>(null);
  useEffect(() => setPage(1), [status]);

  const campaigns = useQuery({
    queryKey: ['campaigns', 'list', { status, page }],
    queryFn: () => api<Paginated<CampaignDto>>('/campaigns', { query: { status, page, pageSize: PAGE_SIZE } }),
    refetchInterval: (q) => (q.state.data?.items.some((c) => c.status === 'SENDING') ? 15_000 : false),
  });
  const launchCount = useQuery({
    queryKey: ['campaigns', 'preview', 'launch', launching?.id],
    queryFn: () => api<CampaignPreviewDto>('/campaigns/preview', { method: 'POST', body: { segment: launching!.segment } }),
    enabled: Boolean(launching),
  });

  const action = useMutation({
    mutationFn: ({ c, kind }: { c: CampaignDto; kind: 'launch' | 'cancel' | 'delete' }) =>
      kind === 'delete' ? api<unknown>(`/campaigns/${c.id}`, { method: 'DELETE' }) : api<unknown>(`/campaigns/${c.id}/${kind}`, { method: 'POST' }),
    onSuccess: async (_, { kind }) => {
      toast.success(t(kind === 'launch' ? 'campaigns.launched' : kind === 'cancel' ? 'campaigns.cancelled' : 'common.deletedSuccessfully'));
      setLaunching(null);
      setCancelling(null);
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const n = (v: number) => formatNumber(v, locale);

  return (
    <>
      <PageHeader
        title={t('campaigns.title')}
        description={t('campaigns.subtitle')}
        actions={manage ? <Button onClick={() => setEditing('new')}><Plus /> {t('campaigns.new')}</Button> : null}
      />
      <Alert variant="info" className="mb-4">{t('campaigns.consentNotice')}</Alert>
      <Card>
        <div className="flex justify-end border-b p-3">
          <NativeSelect aria-label={t('common.status')} className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">{t('common.all')}</option>
            {(['DRAFT', 'SENDING', 'COMPLETED', 'CANCELLED'] as const).map((s) => <option key={s} value={s}>{t(`campaignStatuses.${s}`)}</option>)}
          </NativeSelect>
        </div>
        {campaigns.error && <Alert variant="error" className="m-3">{errorMessage(i18n, campaigns.error)}</Alert>}
        {!campaigns.data && !campaigns.error ? (
          <div className="grid gap-2 p-3">{[0, 1].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : campaigns.data?.items.length === 0 ? (
          <EmptyState icon={Megaphone} title={t('campaigns.empty')} />
        ) : campaigns.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('campaigns.name')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead className="text-end">{t('campaigns.recipientsShort')}</TableHead>
                  <TableHead className="text-end">{t('campaigns.stats.sent')}</TableHead>
                  <TableHead className="text-end">{t('campaigns.stats.delivered')}</TableHead>
                  <TableHead className="text-end">{t('campaigns.stats.read')}</TableHead>
                  <TableHead className="text-end">{t('campaigns.stats.failed')}</TableHead>
                  {manage && <TableHead className="w-28"><span className="sr-only">{t('common.actions')}</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.data.items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.templateName ?? t('campaigns.templateDeleted')} ·{' '}
                        {c.startedAt ? t('campaigns.startedAt', { date: formatDateTime(c.startedAt) }) : c.scheduledAt ? t('campaigns.plannedAt', { date: formatDateTime(c.scheduledAt) }) : t('campaigns.createdAt', { date: formatDateTime(c.createdAt) })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[c.status]}>{t(`campaignStatuses.${c.status}`)}</Badge>
                      {c.status === 'SENDING' && c.stats.queued > 0 && <div className="mt-1 text-xs text-muted-foreground">{t('campaigns.queued', { count: n(c.stats.queued) })}</div>}
                    </TableCell>
                    <TableCell className="text-end tabular">{c.status === 'DRAFT' ? '—' : n(c.recipientCount)}</TableCell>
                    <TableCell className="text-end tabular">{n(c.stats.sent)}</TableCell>
                    <TableCell className="text-end tabular">{n(c.stats.delivered)}</TableCell>
                    <TableCell className="text-end tabular">{n(c.stats.read)}</TableCell>
                    <TableCell className="text-end tabular">{n(c.stats.failed + c.stats.cancelled)}</TableCell>
                    {manage && (
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {c.status === 'DRAFT' && (
                            <>
                              <Button variant="ghost" size="icon" aria-label={t('campaigns.launch')} onClick={() => setLaunching(c)}><Send /></Button>
                              <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(c)}><Pencil /></Button>
                              <Button variant="ghost" size="icon" aria-label={t('common.delete')} className="text-destructive" onClick={() => setDeleting(c)}><Trash2 /></Button>
                            </>
                          )}
                          {c.status === 'SENDING' && (
                            <Button variant="ghost" size="icon" aria-label={t('campaigns.cancel')} className="text-destructive" onClick={() => setCancelling(c)}><Ban /></Button>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={campaigns.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
      {editing && <CampaignDialog campaign={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(launching)}
        onOpenChange={(o) => !o && setLaunching(null)}
        title={t('campaigns.launch')}
        description={
          launchCount.data
            ? t('campaigns.launchConfirm', { name: launching?.name ?? '', count: n(launchCount.data.recipients) })
            : t('common.loading')
        }
        confirmLabel={t('campaigns.launch')}
        loading={action.isPending || launchCount.isFetching}
        onConfirm={() => launching && action.mutate({ c: launching, kind: 'launch' })}
      />
      <ConfirmDialog
        open={Boolean(cancelling)}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={t('campaigns.cancel')}
        description={t('campaigns.cancelConfirm', { name: cancelling?.name ?? '' })}
        confirmLabel={t('campaigns.cancel')}
        destructive
        loading={action.isPending}
        onConfirm={() => cancelling && action.mutate({ c: cancelling, kind: 'cancel' })}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('campaigns.deleteConfirm', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        loading={action.isPending}
        onConfirm={() => deleting && action.mutate({ c: deleting, kind: 'delete' })}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="marketing.view">
      <CampaignsPage />
    </RequirePermission>
  );
}
