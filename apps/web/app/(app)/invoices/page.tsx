'use client';
import { INVOICE_STATUSES, type InvoiceDto, type InvoiceStatus, type InvoiceTotalsDto, type Paginated } from '@dentclinic/shared';
import {
  Alert,
  Button,
  Card,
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
import { useQuery } from '@tanstack/react-query';
import { Plus, Receipt, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Figure, InvoiceStateBadge } from '@/components/finance/common';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatIsoDay } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatCents } from '@/lib/money';
import { useBranches } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 25;
type PaymentFilter = '' | 'OUTSTANDING' | 'UNPAID' | 'PARTIAL' | 'PAID';

function InvoicesPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const router = useRouter();
  const params = useSearchParams();
  const patientId = params.get('patientId') ?? undefined;
  const branches = useBranches();
  const [status, setStatus] = useState<InvoiceStatus | ''>('');
  const [payment, setPayment] = useState<PaymentFilter>('');
  const [branchId, setBranchId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [status, payment, branchId, from, to, search]);

  const filters = { patientId, status: status || undefined, payment: payment || undefined, branchId: branchId || undefined, from: from || undefined, to: to || undefined, search: search.trim() || undefined };
  const list = useQuery({
    queryKey: ['invoices', 'list', filters, page],
    queryFn: () => api<Paginated<InvoiceDto>>('/invoices', { query: { ...filters, page, pageSize: PAGE_SIZE } }),
  });
  const totals = useQuery({
    queryKey: ['invoices', 'totals', filters],
    queryFn: () => api<InvoiceTotalsDto>('/invoices/totals', { query: { ...filters, status: undefined } }),
    enabled: status !== 'DRAFT' && status !== 'CANCELLED',
  });

  return (
    <>
      <PageHeader
        title={t('invoices.title')}
        description={t('invoices.subtitle')}
        actions={can(me, 'finance.invoice') && <Button asChild><Link href="/invoices/new"><Plus /> {t('invoices.new')}</Link></Button>}
      />
      {totals.data && (
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <Figure label={t('invoices.issuedCount')} value={String(totals.data.count)} />
          <Figure label={t('finance.invoiced')} value={formatCents(totals.data.invoiced, locale)} />
          <Figure label={t('finance.collected')} value={formatCents(totals.data.paid, locale)} tone="success" />
          <Figure label={t('finance.outstanding')} value={formatCents(totals.data.balance, locale)} tone={totals.data.balance > 0 ? 'destructive' : undefined} />
        </div>
      )}
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input className="ps-8" placeholder={t('invoices.searchPlaceholder')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <NativeSelect aria-label={t('common.status')} className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as InvoiceStatus | '')}>
            <option value="">{t('invoices.allStatuses')}</option>
            {INVOICE_STATUSES.map((s) => <option key={s} value={s}>{t(`invoiceStatuses.${s}`)}</option>)}
          </NativeSelect>
          <NativeSelect aria-label={t('invoices.paymentFilter')} className="w-auto" value={payment} onChange={(e) => setPayment(e.target.value as PaymentFilter)}>
            <option value="">{t('invoices.allPayments')}</option>
            <option value="OUTSTANDING">{t('invoices.outstandingOnly')}</option>
            {(['UNPAID', 'PARTIAL', 'PAID'] as const).map((s) => <option key={s} value={s}>{t(`paymentStates.${s}`)}</option>)}
          </NativeSelect>
          {(branches.data?.length ?? 0) > 1 && (
            <NativeSelect aria-label={t('fields.branch')} className="w-auto" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">{t('finance.allBranches')}</option>
              {branches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          )}
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.from')}
            <Input type="date" dir="ltr" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.to')}
            <Input type="date" dir="ltr" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        {patientId && (
          <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-sm">
            <span>{t('invoices.filteredByPatient')}</span>
            <Button size="sm" variant="ghost" onClick={() => router.replace('/invoices')}>{t('invoices.clearPatientFilter')}</Button>
          </div>
        )}
        {list.error && <Alert variant="error" className="m-3">{errorMessage(i18n, list.error)}</Alert>}
        {!list.data && !list.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : list.data?.items.length === 0 ? (
          <EmptyState icon={Receipt} title={t('invoices.empty')}>{t('invoices.emptyHint')}</EmptyState>
        ) : list.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('invoices.number')}</TableHead>
                  <TableHead>{t('fields.patient')}</TableHead>
                  <TableHead>{t('fields.date')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead className="text-end">{t('finance.total')}</TableHead>
                  <TableHead className="text-end">{t('finance.balance')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((inv) => (
                  <TableRow key={inv.id} className="cursor-pointer" onClick={() => router.push(`/invoices/${inv.id}`)}>
                    <TableCell>
                      <Link href={`/invoices/${inv.id}`} className="font-medium hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
                        {inv.number ?? t('invoices.draftNumber')}
                      </Link>
                      {inv.practitioner && <div className="text-xs text-muted-foreground">{inv.practitioner.name}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{inv.patient.name}</div>
                      <div className="text-xs text-muted-foreground" dir="ltr">{inv.patient.fileNumber}</div>
                    </TableCell>
                    <TableCell className="text-sm tabular">{inv.issueDate ? formatIsoDay(inv.issueDate, true) : '—'}</TableCell>
                    <TableCell><InvoiceStateBadge invoice={inv} /></TableCell>
                    <TableCell className="text-end tabular">{formatCents(inv.total, locale)}</TableCell>
                    <TableCell className={`text-end tabular ${inv.balance > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{inv.status === 'ISSUED' ? formatCents(inv.balance, locale) : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.view">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <InvoicesPage />
      </Suspense>
    </RequirePermission>
  );
}
