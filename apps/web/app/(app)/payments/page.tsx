'use client';
import type { Paginated, PaymentDto, PaymentMethod } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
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
import { HandCoins, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Figure, PaymentMethodSelect, ReasonDialog } from '@/components/finance/common';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, presetRange, todayIso } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatCents } from '@/lib/money';
import { useBranches } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 25;

function PaymentsPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const branches = useBranches();
  const initial = presetRange('thisMonth');
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(todayIso());
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [includeVoided, setIncludeVoided] = useState(false);
  const [page, setPage] = useState(1);
  const [voiding, setVoiding] = useState<PaymentDto | null>(null);
  useEffect(() => setPage(1), [from, to, method, branchId, search, includeVoided]);

  const list = useQuery({
    queryKey: ['payments', 'list', { from, to, method, branchId, search, includeVoided, page }],
    queryFn: () =>
      api<Paginated<PaymentDto> & { sum: number }>('/payments', {
        query: {
          from: from || undefined,
          to: to || undefined,
          method: method || undefined,
          branchId: branchId || undefined,
          search: search.trim() || undefined,
          includeVoided: includeVoided ? 'true' : undefined,
          page,
          pageSize: PAGE_SIZE,
        },
      }),
  });
  const voidPayment = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api(`/payments/${id}/void`, { method: 'POST', body: { reason } }),
    onSuccess: async () => {
      toast.success(t('finance.paymentVoided'));
      setVoiding(null);
      await Promise.all(['invoices', 'payments', 'cash', 'dashboard', 'patient-finance'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
    },
  });

  return (
    <>
      <PageHeader title={t('payments.title')} description={t('payments.subtitle')} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Figure label={t('payments.sumPeriod')} value={list.data ? formatCents(list.data.sum, locale) : '–'} tone="success" />
        <Figure label={t('payments.count')} value={list.data ? String(list.data.total) : '–'} />
      </div>
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <Input className="min-w-48 flex-1" placeholder={t('payments.searchPlaceholder')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.from')}
            <Input type="date" dir="ltr" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.to')}
            <Input type="date" dir="ltr" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <PaymentMethodSelect value={method} onChange={setMethod} allLabel={t('finance.allMethods')} />
          {(branches.data?.length ?? 0) > 1 && (
            <NativeSelect aria-label={t('fields.branch')} className="w-auto" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">{t('finance.allBranches')}</option>
              {branches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          )}
          <label className="flex items-center gap-2 pb-2 text-sm">
            <Checkbox checked={includeVoided} onChange={(e) => setIncludeVoided(e.target.checked)} /> {t('payments.showVoided')}
          </label>
        </div>
        {list.error && <Alert variant="error" className="m-3">{errorMessage(i18n, list.error)}</Alert>}
        {!list.data && !list.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : list.data?.items.length === 0 ? (
          <EmptyState icon={HandCoins} title={t('payments.empty')}>{t('payments.emptyHint')}</EmptyState>
        ) : list.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('payments.receipt')}</TableHead>
                  <TableHead>{t('fields.patient')}</TableHead>
                  <TableHead>{t('finance.paidAt')}</TableHead>
                  <TableHead>{t('finance.method')}</TableHead>
                  <TableHead>{t('payments.receivedBy')}</TableHead>
                  <TableHead className="text-end">{t('finance.amount')}</TableHead>
                  <TableHead><span className="sr-only">{t('common.actions')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((p) => (
                  <TableRow key={p.id} className={p.voidedAt ? 'text-muted-foreground' : undefined}>
                    <TableCell>
                      <div className="font-medium" dir="ltr">{p.number}</div>
                      <Link href={`/invoices/${p.invoiceId}`} className="text-xs text-primary hover:underline" dir="ltr">{p.invoiceNumber}</Link>
                    </TableCell>
                    <TableCell>
                      <div>{p.patient.name}</div>
                      <div className="text-xs text-muted-foreground" dir="ltr">{p.patient.fileNumber}</div>
                    </TableCell>
                    <TableCell className="text-sm tabular">{formatDateTime(p.paidAt)}</TableCell>
                    <TableCell className="text-sm">
                      {t(`paymentMethods.${p.method}`)}
                      {p.reference && <div className="text-xs text-muted-foreground" dir="ltr">{p.reference}</div>}
                    </TableCell>
                    <TableCell className="text-sm">{p.receivedByName ?? '—'}</TableCell>
                    <TableCell className={`text-end tabular ${p.voidedAt ? 'line-through' : 'font-medium'}`}>{formatCents(p.amount, locale)}</TableCell>
                    <TableCell className="text-end">
                      {p.voidedAt ? (
                        <Badge variant="outline" title={p.voidReason ?? undefined}>{t('payments.voided')}</Badge>
                      ) : (
                        can(me, 'finance.void') && <Button size="sm" variant="ghost" onClick={() => setVoiding(p)}><Undo2 /> {t('payments.void')}</Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
      {voiding && (
        <ReasonDialog
          title={t('payments.voidTitle', { number: voiding.number })}
          description={t('payments.voidHint', { amount: formatCents(voiding.amount, locale) })}
          confirmLabel={t('payments.void')}
          loading={voidPayment.isPending}
          error={voidPayment.error}
          onConfirm={(reason) => voidPayment.mutate({ id: voiding.id, reason })}
          onClose={() => setVoiding(null)}
        />
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.view">
      <PaymentsPage />
    </RequirePermission>
  );
}
