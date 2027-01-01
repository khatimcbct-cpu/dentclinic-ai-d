'use client';
import type { InvoiceDto, InvoiceTotalsDto, Paginated } from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Skeleton } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatIsoDay } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatCents } from '@/lib/money';
import { can, useCurrentUser } from '@/lib/session';
import { InvoiceStateBadge } from './common';

/** Billing summary on the patient file (finance.view only): balance due and latest invoices. */
export function PatientBillingCard({ patientId, archived }: { patientId: string; archived: boolean }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const invoices = useQuery({
    queryKey: ['patient-finance', patientId, 'invoices'],
    queryFn: () => api<Paginated<InvoiceDto>>('/invoices', { query: { patientId, pageSize: 5 } }),
  });
  const totals = useQuery({
    queryKey: ['patient-finance', patientId, 'totals'],
    queryFn: () => api<InvoiceTotalsDto>('/invoices/totals', { query: { patientId } }),
  });

  return (
    <Card className="lg:col-span-1">
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-3">
        <CardTitle>{t('invoices.patientCard')}</CardTitle>
        {can(me, 'finance.invoice') && !archived && (
          <Button size="sm" variant="ghost" asChild>
            <Link href={`/invoices/new?patientId=${patientId}`}><Plus /> {t('invoices.new')}</Link>
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {(invoices.error || totals.error) && <Alert variant="error">{errorMessage(i18n, invoices.error ?? totals.error)}</Alert>}
        {totals.data && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md bg-muted/50 p-2">
              <div className="text-xs text-muted-foreground">{t('finance.invoiced')}</div>
              <div className="font-semibold tabular">{formatCents(totals.data.invoiced, locale)}</div>
            </div>
            <div className="rounded-md bg-muted/50 p-2">
              <div className="text-xs text-muted-foreground">{t('finance.balance')}</div>
              <div className={`font-semibold tabular ${totals.data.balance > 0 ? 'text-destructive' : ''}`}>{formatCents(totals.data.balance, locale)}</div>
            </div>
          </div>
        )}
        {!invoices.data && !invoices.error ? (
          <Skeleton className="h-20" />
        ) : invoices.data?.items.length === 0 ? (
          <p className="text-muted-foreground">{t('invoices.noneForPatient')}</p>
        ) : (
          <ul className="divide-y">
            {invoices.data?.items.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-2 py-2">
                <Link href={`/invoices/${inv.id}`} className="min-w-0 hover:underline">
                  <span className="font-medium" dir="ltr">{inv.number ?? t('invoices.draftNumber')}</span>
                  {inv.issueDate && <span className="ms-2 text-xs text-muted-foreground tabular">{formatIsoDay(inv.issueDate, true)}</span>}
                </Link>
                <span className="flex items-center gap-2">
                  <span className="tabular">{formatCents(inv.total, locale)}</span>
                  <InvoiceStateBadge invoice={inv} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {(invoices.data?.total ?? 0) > 5 && (
          <Link href={`/invoices?patientId=${patientId}`} className="text-xs text-primary hover:underline">{t('invoices.seeAll', { count: invoices.data!.total })}</Link>
        )}
      </CardContent>
    </Card>
  );
}
