'use client';
import { cashCloseSchema, type CashClosingDto, type CashDayDto, type Paginated } from '@dentclinic/shared';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
import { ChevronLeft, ChevronRight, Lock, LockOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AmountInput } from '@/components/amount-input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Figure, ReasonDialog } from '@/components/finance/common';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { addDays, formatDateTime, formatIsoDay, formatLongDate, todayIso } from '@/lib/format';
import { errorMessage, fieldError, serverIssues, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { centsToInput, formatCents, inputToCents } from '@/lib/money';
import { useBranches } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

function CloseForm({ day, onDone }: { day: CashDayDto; onDone: () => void }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const [opening, setOpening] = useState(centsToInput(day.suggestedOpening));
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const openingCents = inputToCents(opening);
  const countedCents = inputToCents(counted);
  const expected = (Number.isNaN(openingCents) ? 0 : openingCents) + day.cashIn - day.cashOut;
  const difference = counted.trim() && !Number.isNaN(countedCents) ? countedCents - expected : null;

  const close = useMutation({
    mutationFn: (body: object) => api<CashClosingDto>('/cash/close', { method: 'POST', body }),
    onSuccess: () => {
      toast.success(t('cash.closed'));
      setConfirming(false);
      onDone();
    },
    onError: (e) => {
      setConfirming(false);
      setIssues(serverIssues(e));
    },
  });
  const body = { branchId: day.branchId, date: day.date, openingCash: openingCents, counted: counted.trim() ? countedCents : Number.NaN, note };
  const validate = () => {
    if (!counted.trim()) {
      setIssues({ counted: 'errors.fieldRequired' });
      return false;
    }
    const parsed = cashCloseSchema.safeParse(body);
    if (!parsed.success) {
      setIssues(zodIssues(parsed.error));
      return false;
    }
    setIssues({});
    return true;
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (validate()) setConfirming(true);
      }}
    >
      {close.error && Object.keys(issues).length === 0 && <Alert variant="error">{errorMessage(i18n, close.error)}</Alert>}
      <FormField label={t('cash.openingCash')} hint={t('cash.openingHint')} error={err('openingCash')}>
        <AmountInput value={opening} onChange={(e) => setOpening(e.target.value)} />
      </FormField>
      <div className="grid gap-1 rounded-md bg-muted/50 p-3 text-sm">
        <div className="flex justify-between"><span>{t('cash.cashIn')}</span><span className="tabular">+ {formatCents(day.cashIn, locale)}</span></div>
        <div className="flex justify-between"><span>{t('cash.cashOut')}</span><span className="tabular">− {formatCents(day.cashOut, locale)}</span></div>
        <div className="flex justify-between border-t pt-1 font-medium"><span>{t('cash.expected')}</span><span className="tabular">{formatCents(expected, locale)}</span></div>
      </div>
      <FormField label={t('cash.counted')} hint={t('cash.countedHint')} error={err('counted')}>
        <AmountInput value={counted} onChange={(e) => setCounted(e.target.value)} />
      </FormField>
      {difference !== null && (
        <p className={`text-sm font-medium ${difference === 0 ? 'text-success' : 'text-destructive'}`}>
          {difference === 0 ? t('cash.balanced') : t('cash.difference', { amount: formatCents(difference, locale) })}
        </p>
      )}
      <FormField label={t('finance.note')} error={err('note')} optionalLabel={t('common.optional')}>
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </FormField>
      <Button type="submit"><Lock /> {t('cash.close')}</Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('cash.closeTitle', { date: formatIsoDay(day.date, true) })}
        description={t('cash.closeConfirm')}
        confirmLabel={t('cash.close')}
        loading={close.isPending}
        onConfirm={() => close.mutate(body)}
      />
    </form>
  );
}

function CashPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const branches = useBranches();
  const [branchId, setBranchId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [reopening, setReopening] = useState<CashClosingDto | null>(null);
  useEffect(() => {
    if (!branchId && branches.data?.length) setBranchId((branches.data.find((b) => b.isMain) ?? branches.data[0])!.id);
  }, [branches.data, branchId]);

  const day = useQuery({
    queryKey: ['cash', 'day', branchId, date],
    queryFn: () => api<CashDayDto>('/cash/day', { query: { branchId, date } }),
    enabled: Boolean(branchId),
  });
  const closings = useQuery({
    queryKey: ['cash', 'closings', branchId],
    queryFn: () => api<Paginated<CashClosingDto>>('/cash/closings', { query: { branchId, pageSize: 10 } }),
    enabled: Boolean(branchId),
  });
  const refresh = () => Promise.all(['cash', 'dashboard'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
  const reopen = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api(`/cash/closings/${id}/reopen`, { method: 'POST', body: { reason } }),
    onSuccess: async () => {
      toast.success(t('cash.reopened'));
      setReopening(null);
      await refresh();
    },
  });
  const d = day.data;

  return (
    <>
      <PageHeader title={t('cash.title')} description={t('cash.subtitle')} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => setDate(addDays(date, -1))} aria-label={t('cash.previousDay')}><ChevronLeft className="rtl:rotate-180" /></Button>
        <Input type="date" dir="ltr" className="w-auto" max={todayIso()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t('fields.date')} />
        <Button variant="outline" size="icon" disabled={date >= todayIso()} onClick={() => setDate(addDays(date, 1))} aria-label={t('cash.nextDay')}><ChevronRight className="rtl:rotate-180" /></Button>
        {date !== todayIso() && <Button variant="ghost" onClick={() => setDate(todayIso())}>{t('cash.today')}</Button>}
        <span className="text-sm font-medium capitalize">{formatLongDate(date, locale)}</span>
        {(branches.data?.length ?? 0) > 1 && (
          <NativeSelect aria-label={t('fields.branch')} className="ms-auto w-auto" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {branches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </NativeSelect>
        )}
      </div>
      {day.error && <Alert variant="error" className="mb-4">{errorMessage(i18n, day.error)}</Alert>}
      {!d ? (
        !day.error && <Skeleton className="h-80" />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Figure label={t('cash.cashIn')} value={formatCents(d.cashIn, locale)} tone="success" />
            <Figure label={t('cash.cashOut')} value={formatCents(d.cashOut, locale)} />
            <Figure label={t('cash.allMethodsIn')} value={formatCents(d.byMethod.reduce((s, m) => s + m.received, 0), locale)} />
            <Figure label={t('cash.status')} value={d.closing ? t('cash.statusClosed') : t('cash.statusOpen')} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="grid gap-4 lg:col-span-2">
              <Card>
                <CardHeader><CardTitle className="text-base">{t('cash.byMethod')}</CardTitle></CardHeader>
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>{t('finance.method')}</TableHead>
                      <TableHead className="text-end">{t('cash.received')}</TableHead>
                      <TableHead className="text-end">{t('cash.spent')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.byMethod.map((m) => (
                      <TableRow key={m.method}>
                        <TableCell>{t(`paymentMethods.${m.method}`)}</TableCell>
                        <TableCell className="text-end tabular">{m.received ? formatCents(m.received, locale) : '—'}</TableCell>
                        <TableCell className="text-end tabular">{m.spent ? formatCents(m.spent, locale) : '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">{t('cash.movements')}</CardTitle></CardHeader>
                {d.movements.length === 0 ? (
                  <CardContent className="text-sm text-muted-foreground">{t('cash.noMovements')}</CardContent>
                ) : (
                  <Table>
                    <TableBody>
                      {d.movements.map((m) => (
                        <TableRow key={`${m.kind}-${m.id}`}>
                          <TableCell className="text-sm tabular">{formatDateTime(m.at).slice(11)}</TableCell>
                          <TableCell>
                            <div className="text-sm font-medium">{m.kind === 'PAYMENT' ? <span dir="ltr">{m.label}</span> : m.label}</div>
                            {m.party && <div className="text-xs text-muted-foreground">{m.party}</div>}
                          </TableCell>
                          <TableCell className="text-sm">{t(`paymentMethods.${m.method}`)}</TableCell>
                          <TableCell className={`text-end tabular ${m.amount < 0 ? 'text-destructive' : 'text-success'}`}>{m.amount < 0 ? '− ' : '+ '}{formatCents(Math.abs(m.amount), locale)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Card>
            </div>
            <Card className="self-start">
              <CardHeader><CardTitle className="text-base">{t('cash.closing')}</CardTitle></CardHeader>
              <CardContent>
                {d.closing ? (
                  <div className="grid gap-1.5 text-sm">
                    <p className="mb-2 flex items-center gap-2 font-medium"><Lock className="size-4" /> {t('cash.closedBy', { name: d.closing.closedByName ?? '—', at: formatDateTime(d.closing.closedAt) })}</p>
                    <div className="flex justify-between"><span>{t('cash.openingCash')}</span><span className="tabular">{formatCents(d.closing.openingCash, locale)}</span></div>
                    <div className="flex justify-between"><span>{t('cash.cashIn')}</span><span className="tabular">+ {formatCents(d.closing.cashIn, locale)}</span></div>
                    <div className="flex justify-between"><span>{t('cash.cashOut')}</span><span className="tabular">− {formatCents(d.closing.cashOut, locale)}</span></div>
                    <div className="flex justify-between font-medium"><span>{t('cash.expected')}</span><span className="tabular">{formatCents(d.closing.expected, locale)}</span></div>
                    <div className="flex justify-between font-medium"><span>{t('cash.counted')}</span><span className="tabular">{formatCents(d.closing.counted, locale)}</span></div>
                    <div className={`flex justify-between font-semibold ${d.closing.difference === 0 ? 'text-success' : 'text-destructive'}`}>
                      <span>{t('cash.differenceLabel')}</span><span className="tabular">{formatCents(d.closing.difference, locale)}</span>
                    </div>
                    {d.closing.note && <p className="mt-2 text-muted-foreground">{d.closing.note}</p>}
                    <p className="mt-2 text-xs text-muted-foreground">{t('cash.lockedHint')}</p>
                    {can(me, 'finance.void') && (
                      <Button variant="outline" className="mt-2" onClick={() => setReopening(d.closing)}><LockOpen /> {t('cash.reopen')}</Button>
                    )}
                  </div>
                ) : d.future ? (
                  <p className="text-sm text-muted-foreground">{t('errors.cashDayFuture')}</p>
                ) : (
                  <CloseForm key={`${branchId}-${date}`} day={d} onDone={refresh} />
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Card className="mt-4">
        <CardHeader><CardTitle className="text-base">{t('cash.history')}</CardTitle></CardHeader>
        {closings.data?.items.length ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('fields.date')}</TableHead>
                <TableHead className="text-end">{t('cash.expected')}</TableHead>
                <TableHead className="text-end">{t('cash.counted')}</TableHead>
                <TableHead className="text-end">{t('cash.differenceLabel')}</TableHead>
                <TableHead>{t('cash.closedByLabel')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {closings.data.items.map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => setDate(c.date)}>
                  <TableCell className="tabular">{formatIsoDay(c.date, true)}</TableCell>
                  <TableCell className="text-end tabular">{formatCents(c.expected, locale)}</TableCell>
                  <TableCell className="text-end tabular">{formatCents(c.counted, locale)}</TableCell>
                  <TableCell className={`text-end tabular ${c.difference === 0 ? '' : 'text-destructive'}`}>{formatCents(c.difference, locale)}</TableCell>
                  <TableCell className="text-sm">{c.closedByName ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <CardContent className="text-sm text-muted-foreground">{closings.isLoading ? '…' : t('cash.noHistory')}</CardContent>
        )}
      </Card>

      {reopening && (
        <ReasonDialog
          title={t('cash.reopenTitle', { date: formatIsoDay(reopening.date, true) })}
          description={t('cash.reopenHint')}
          confirmLabel={t('cash.reopen')}
          loading={reopen.isPending}
          error={reopen.error}
          onConfirm={(reason) => reopen.mutate({ id: reopening.id, reason })}
          onClose={() => setReopening(null)}
        />
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.cash">
      <CashPage />
    </RequirePermission>
  );
}
