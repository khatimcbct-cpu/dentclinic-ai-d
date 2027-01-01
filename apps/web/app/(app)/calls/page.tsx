'use client';
import {
  CALL_DIRECTIONS,
  CALL_STATUSES,
  callLogSchema,
  type CallDirection,
  type CallLogDto,
  type CallStatsDto,
  type CallStatus,
  type Paginated,
  type PatientSummaryDto,
} from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  cn,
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
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, Plus, Search, Settings } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { PatientPicker } from '@/components/patient-picker';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone } from '@/lib/format';
import { errorMessage, fieldError, fromLocalInput, serverIssues, toLocalInput, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 25;

const duration = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`);

function LogCallDialog({ onClose }: { onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const [patient, setPatient] = useState<PatientSummaryDto | null>(null);
  const [phone, setPhone] = useState('');
  const [direction, setDirection] = useState<CallDirection>('INBOUND');
  const [status, setStatus] = useState<CallStatus>('ANSWERED');
  const [startedAt, setStartedAt] = useState(toLocalInput(new Date()));
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [createCallbackTask, setCreateCallbackTask] = useState(false);
  const [issues, setIssues] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: object) => api<CallLogDto>('/calls', { method: 'POST', body }),
    onSuccess: async () => {
      toast.success(t('calls.logged'));
      await queryClient.invalidateQueries({ queryKey: ['calls'] });
      await queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = {
      patientId: patient?.id ?? null,
      phone: patient ? undefined : phone.trim() || undefined,
      direction,
      status,
      startedAt: fromLocalInput(startedAt) || undefined,
      durationSec: minutes ? Math.round(Number(minutes) * 60) : 0,
      note,
      createCallbackTask,
    };
    const parsed = callLogSchema.safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    setIssues({});
    save.mutate(body);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('calls.logCall')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          <FormField label={t('fields.patient')} error={err('patientId')}>
            <PatientPicker value={patient} onChange={setPatient} />
          </FormField>
          {!patient && (
            <FormField label={t('followUps.phoneWithoutFile')} hint={t('calls.phoneHint')} error={err('phone')}>
              <Input dir="ltr" inputMode="tel" placeholder="0550 12 34 56" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('calls.direction')}>
              <NativeSelect value={direction} onChange={(e) => setDirection(e.target.value as CallDirection)}>
                {CALL_DIRECTIONS.map((x) => <option key={x} value={x}>{t(`callDirections.${x}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('common.status')}>
              <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as CallStatus)}>
                {CALL_STATUSES.map((x) => <option key={x} value={x}>{t(`callStatuses.${x}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('calls.startedAt')} error={err('startedAt')}>
              <Input type="datetime-local" dir="ltr" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />
            </FormField>
            <FormField label={t('calls.durationMinutes')} error={err('durationSec')}>
              <Input type="number" dir="ltr" min={0} step="0.5" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </FormField>
          </div>
          <FormField label={t('calls.note')} hint={t('calls.noteHint')} error={err('note')}>
            <Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={createCallbackTask} onChange={(e) => setCreateCallbackTask(e.target.checked)} /> {t('calls.createCallbackTask')}
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CallIcon({ call }: { call: CallLogDto }) {
  const { t } = useI18n();
  const missed = call.direction === 'INBOUND' && call.status !== 'ANSWERED';
  const Icon = missed ? PhoneMissed : call.direction === 'INBOUND' ? PhoneIncoming : PhoneOutgoing;
  return <Icon className={cn('size-4 shrink-0', missed ? 'text-destructive' : 'text-muted-foreground')} aria-label={t(`callDirections.${call.direction}`)} />;
}

function CallsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const [status, setStatus] = useState<CallStatus | ''>('');
  const [direction, setDirection] = useState<CallDirection | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [logging, setLogging] = useState(false);
  useEffect(() => setPage(1), [status, direction, search]);

  const stats = useQuery({ queryKey: ['calls', 'stats'], queryFn: () => api<CallStatsDto>('/calls/stats'), refetchInterval: 30_000 });
  const calls = useQuery({
    queryKey: ['calls', 'list', { status, direction, search, page }],
    queryFn: () => api<Paginated<CallLogDto>>('/calls', { query: { status: status || undefined, direction: direction || undefined, search: search.trim() || undefined, page, pageSize: PAGE_SIZE } }),
    refetchInterval: 30_000,
  });

  return (
    <>
      <PageHeader
        title={t('calls.title')}
        description={t('calls.subtitle')}
        actions={
          <div className="flex gap-2">
            {can(me, 'calls.configure') && (
              <Button variant="outline" asChild>
                <Link href="/settings/telephony"><Settings /> {t('nav.telephony')}</Link>
              </Button>
            )}
            {can(me, 'calls.log') && <Button onClick={() => setLogging(true)}><Plus /> {t('calls.logCall')}</Button>}
          </div>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {(
          [
            ['inbound', stats.data?.today.inbound],
            ['outbound', stats.data?.today.outbound],
            ['missed', stats.data?.today.missed],
            ['awaitingCallback', stats.data?.awaitingCallback],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">{t(`calls.stats.${key}`)}</div>
            <div className={cn('text-2xl font-semibold tabular', key === 'awaitingCallback' && value ? 'text-destructive' : '')}>{value ?? '–'}</div>
          </div>
        ))}
      </div>
      {stats.data && stats.data.awaitingCallback > 0 && can(me, 'followups.view') && (
        <Alert variant="info" className="mb-4">
          {t('calls.callbackHint', { count: stats.data.awaitingCallback })}{' '}
          <Link className="underline" href="/follow-ups">{t('nav.followUps')}</Link>
        </Alert>
      )}
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input className="ps-8" placeholder={t('calls.searchPlaceholder')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <NativeSelect aria-label={t('calls.direction')} className="w-auto" value={direction} onChange={(e) => setDirection(e.target.value as CallDirection | '')}>
            <option value="">{t('calls.allDirections')}</option>
            {CALL_DIRECTIONS.map((x) => <option key={x} value={x}>{t(`callDirections.${x}`)}</option>)}
          </NativeSelect>
          <NativeSelect aria-label={t('common.status')} className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as CallStatus | '')}>
            <option value="">{t('calls.allStatuses')}</option>
            {CALL_STATUSES.map((x) => <option key={x} value={x}>{t(`callStatuses.${x}`)}</option>)}
          </NativeSelect>
        </div>
        {calls.error && <Alert variant="error" className="m-3">{errorMessage(i18n, calls.error)}</Alert>}
        {!calls.data && !calls.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : calls.data?.items.length === 0 ? (
          <EmptyState icon={PhoneCall} title={t('calls.empty')}>{t('calls.emptyHint')}</EmptyState>
        ) : calls.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('calls.caller')}</TableHead>
                  <TableHead>{t('calls.startedAt')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead>{t('calls.duration')}</TableHead>
                  <TableHead>{t('calls.handledBy')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {calls.data.items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <CallIcon call={c} />
                        <div>
                          {c.patientId ? (
                            can(me, 'patients.view') ? <Link className="font-medium hover:underline" href={`/patients/${c.patientId}`}>{c.patientName}</Link> : <span className="font-medium">{c.patientName}</span>
                          ) : (
                            <span className="text-muted-foreground">{t('followUps.unknownCaller')}</span>
                          )}
                          <a href={`tel:${c.phone}`} dir="ltr" className="block text-xs text-primary hover:underline">{formatPhone(c.phone)}</a>
                        </div>
                      </div>
                      {c.note && <div className="mt-1 text-xs text-muted-foreground">{c.note}</div>}
                    </TableCell>
                    <TableCell className="text-sm tabular">{formatDateTime(c.startedAt)}</TableCell>
                    <TableCell>
                      <Badge variant={c.status === 'ANSWERED' ? 'success' : c.direction === 'INBOUND' ? 'destructive' : 'outline'}>{t(`callStatuses.${c.status}`)}</Badge>
                      {c.openTaskId && <div className="mt-1 text-xs text-warning">{t('calls.callbackPending')}</div>}
                    </TableCell>
                    <TableCell className="text-sm tabular">{c.durationSec ? duration(c.durationSec) : '—'}</TableCell>
                    <TableCell className="text-sm">
                      {c.handledBy ?? (c.source === 'PBX' ? t('calls.pbx') : '—')}
                      {c.extension && <div className="text-xs text-muted-foreground" dir="ltr">{t('calls.extension', { ext: c.extension })}</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={calls.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
      {logging && <LogCallDialog onClose={() => setLogging(false)} />}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="calls.view">
      <CallsPage />
    </RequirePermission>
  );
}
