'use client';
import type { InvoiceDetailDto } from '@dentclinic/shared';
import { Alert, Skeleton } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { InvoiceEditor } from '@/components/finance/invoice-editor';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

function EditInvoice() {
  const i18n = useI18n();
  const { t } = i18n;
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const invoice = useQuery({ queryKey: ['invoices', 'detail', id], queryFn: () => api<InvoiceDetailDto>(`/invoices/${id}`) });

  return (
    <>
      <PageHeader title={t('invoices.editDraft')} />
      {invoice.error ? (
        <Alert variant="error">{errorMessage(i18n, invoice.error)}</Alert>
      ) : !invoice.data ? (
        <Skeleton className="h-96" />
      ) : invoice.data.status !== 'DRAFT' ? (
        <Alert variant="info">{t('errors.invoiceNotEditable')}</Alert>
      ) : (
        <InvoiceEditor initial={invoice.data} onSaved={(inv) => router.replace(`/invoices/${inv.id}`)} />
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.invoice">
      <EditInvoice />
    </RequirePermission>
  );
}
