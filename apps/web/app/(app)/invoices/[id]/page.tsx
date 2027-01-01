'use client';
import type { InvoiceDetailDto, PaymentDto } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, HandCoins, Pencil, Printer, Send, Trash2, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { InvoiceStateBadge, ReasonDialog, RecordPaymentDialog } from '@/components/finance/common';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, formatIsoDay } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatCents } from '@/lib/money';
import { can, useCurrentUser } from '@/lib/session';

const INVALIDATE = ['invoices', 'payments', 'cash', 'dashboard', 'patient-finance'];

function InvoiceDetail() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const me = useCurrentUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const [paying, setPaying] = useState(false);
  const [confirm, setConfirm] = useState<'issue' | 'delete' | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [voiding, setVoiding] = useState<PaymentDto | null>(null);

  const invoice = useQuery({ queryKey: ['invoices', 'detail', id], queryFn: () => api<InvoiceDetailDto>(`/invoices/${id}`) });
  const refresh = () => Promise.all(INVALIDATE.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));

  const issue = useMutation({
    mutationFn: () => api<InvoiceDetailDto>(`/invoices/${id}/issue`, { method: 'POST' }),
    onSuccess: async (inv) => {
      toast.success(t('finance.invoiceIssued', { number: inv.number ?? '' }));
      setConfirm(null);
      await refresh();
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(errorMessage(i18n, e));
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/invoices/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('invoices.draftDeleted'));
      await refresh();
      router.replace('/invoices');
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(errorMessage(i18n, e));
    },
  });
  const cancel = useMutation({
    mutationFn: (reason: string) => api(`/invoices/${id}/cancel`, { method: 'POST', body: { reason } }),
    onSuccess: async () => {
      toast.success(t('invoices.cancelled'));
      setCancelling(false);
      await refresh();
    },
  });
  const voidPayment = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) => api(`/payments/${paymentId}/void`, { method: 'POST', body: { reason } }),
    onSuccess: async () => {
      toast.success(t('finance.paymentVoided'));
      setVoiding(null);
      await refresh();
    },
  });

  if (invoice.error) return <Alert variant="error">{errorMessage(i18n, invoice.error)}</Alert>;
  if (!invoice.data) return <Skeleton className="h-96" />;
  const inv = invoice.data;
  const draft = inv.status === 'DRAFT';
  const issued = inv.status === 'ISSUED';

  return (
    <>
      <PageHeader
        title={inv.number ? t('invoices.titleNumber', { number: inv.number }) : t('invoices.draftTitle')}
        description={`${inv.patient.name} · ${inv.branch.name}`}
        actions={
          <>
            {draft && can(me, 'finance.invoice') && (
              <>
                <Button variant="outline" onClick={() => setConfirm('delete')}><Trash2 /> {t('common.delete')}</Button>
                <Button variant="outline" asChild><Link href={`/invoices/${id}/edit`}><Pencil /> {t('common.edit')}</Link></Button>
                <Button onClick={() => setConfirm('issue')}><Send /> {t('finance.issue')}</Button>
              </>
            )}
            {issued && inv.paid === 0 && can(me, 'finance.void') && (
              <Button variant="outline" onClick={() => setCancelling(true)}><Ban /> {t('invoices.cancel')}</Button>
            )}
            {!draft && (
              <Button variant="outline" asChild>
                <Link href={`/print/invoices/${id}`} target="_blank" rel="noopener"><Printer /> {t('finance.printPdf')}</Link>
              </Button>
            )}
            {issued && inv.balance > 0 && can(me, 'finance.payment') && (
              <Button onClick={() => setPaying(true)}><HandCoins /> {t('finance.recordPayment')}</Button>
            )}
          </>
        }
      />
      {draft && <Alert variant="info" className="mb-4">{t('invoices.draftHint')}</Alert>}
      {inv.status === 'CANCELLED' && (
        <Alert variant="error" className="mb-4">
          {t('invoices.cancelledOn', { date: inv.cancelledAt ? formatDateTime(inv.cancelledAt) : '' })} — {inv.cancelReason}
        </Alert>
      )}
      {issued && inv.paid > 0 && can(me, 'finance.void') && <p className="mb-4 text-sm text-muted-foreground">{t('invoices.cancelNeedsVoid')}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">{t('finance.lines')}</CardTitle></CardHeader>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('finance.description')}</TableHead>
                <TableHead className="text-end">{t('finance.quantity')}</TableHead>
                <TableHead className="text-end">{t('finance.unitPrice')}</TableHead>
                <TableHead className="text-end">{t('finance.lineDiscount')}</TableHead>
                <TableHead className="text-end">{t('finance.lineTotal')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inv.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{l.description}</TableCell>
                  <TableCell className="text-end tabular">{l.quantity}</TableCell>
                  <TableCell className="text-end tabular">{formatCents(l.unitPrice, locale)}</TableCell>
                  <TableCell className="text-end tabular">{l.discount ? formatCents(l.discount, locale) : '—'}</TableCell>
                  <TableCell className="text-end font-medium tabular">{formatCents(l.total, locale)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <CardContent className="ms-auto grid max-w-xs gap-1.5 pt-4 text-sm">
            <div className="flex justify-between gap-6"><span className="text-muted-foreground">{t('finance.subtotal')}</span><span className="tabular">{formatCents(inv.subtotal, locale)}</span></div>
            {inv.discount > 0 && <div className="flex justify-between gap-6"><span className="text-muted-foreground">{t('finance.invoiceDiscount')}</span><span className="tabular">− {formatCents(inv.discount, locale)}</span></div>}
            <div className="flex justify-between gap-6 border-t pt-1.5 text-base font-semibold"><span>{t('finance.total')}</span><span className="tabular">{formatCents(inv.total, locale)}</span></div>
            {issued && (
              <>
                <div className="flex justify-between gap-6"><span className="text-muted-foreground">{t('finance.paid')}</span><span className="tabular text-success">{formatCents(inv.paid, locale)}</span></div>
                <div className="flex justify-between gap-6 font-medium"><span>{t('finance.balance')}</span><span className={`tabular ${inv.balance > 0 ? 'text-destructive' : ''}`}>{formatCents(inv.balance, locale)}</span></div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">{t('invoices.information')}</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="flex items-center justify-between"><span className="text-muted-foreground">{t('common.status')}</span><InvoiceStateBadge invoice={inv} /></div>
            <div>
              <div className="text-muted-foreground">{t('fields.patient')}</div>
              {can(me, 'patients.view') ? <Link className="font-medium hover:underline" href={`/patients/${inv.patient.id}`}>{inv.patient.name}</Link> : <span className="font-medium">{inv.patient.name}</span>}
              <span className="ms-2 text-xs text-muted-foreground" dir="ltr">{inv.patient.fileNumber}</span>
            </div>
            {inv.practitioner && <div><div className="text-muted-foreground">{t('finance.practitioner')}</div>{inv.practitioner.name}</div>}
            {inv.issueDate && <div><div className="text-muted-foreground">{t('invoices.issueDate')}</div><span className="tabular">{formatIsoDay(inv.issueDate, true)}</span>{inv.issuedByName && <span className="text-muted-foreground"> · {inv.issuedByName}</span>}</div>}
            {inv.dueDate && <div><div className="text-muted-foreground">{t('finance.dueDate')}</div><span className="tabular">{formatIsoDay(inv.dueDate, true)}</span></div>}
            {inv.createdByName && <div><div className="text-muted-foreground">{t('invoices.createdBy')}</div>{inv.createdByName} · <span className="tabular">{formatDateTime(inv.createdAt)}</span></div>}
            {inv.notes && <div><div className="text-muted-foreground">{t('finance.notes')}</div><p className="whitespace-pre-line">{inv.notes}</p></div>}
          </CardContent>
        </Card>
      </div>

      {!draft && (
        <Card className="mt-4">
          <CardHeader><CardTitle className="text-base">{t('invoices.payments')}</CardTitle></CardHeader>
          {inv.payments.length === 0 ? (
            <CardContent className="text-sm text-muted-foreground">{t('invoices.noPayments')}</CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('payments.receipt')}</TableHead>
                  <TableHead>{t('finance.paidAt')}</TableHead>
                  <TableHead>{t('finance.method')}</TableHead>
                  <TableHead>{t('payments.receivedBy')}</TableHead>
                  <TableHead className="text-end">{t('finance.amount')}</TableHead>
                  <TableHead><span className="sr-only">{t('common.actions')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inv.payments.map((p) => (
                  <TableRow key={p.id} className={p.voidedAt ? 'text-muted-foreground' : undefined}>
                    <TableCell dir="ltr" className="font-medium">{p.number}</TableCell>
                    <TableCell className="tabular">{formatDateTime(p.paidAt)}</TableCell>
                    <TableCell>
                      {t(`paymentMethods.${p.method}`)}
                      {p.reference && <div className="text-xs text-muted-foreground" dir="ltr">{p.reference}</div>}
                    </TableCell>
                    <TableCell>{p.receivedByName ?? '—'}</TableCell>
                    <TableCell className={`text-end tabular ${p.voidedAt ? 'line-through' : ''}`}>{formatCents(p.amount, locale)}</TableCell>
                    <TableCell className="text-end">
                      {p.voidedAt ? (
                        <Badge variant="outline" title={p.voidReason ?? undefined}>{t('payments.voided')}</Badge>
                      ) : (
                        can(me, 'finance.void') && (
                          <Button size="sm" variant="ghost" onClick={() => setVoiding(p)}><Undo2 /> {t('payments.void')}</Button>
                        )
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}

      {paying && <RecordPaymentDialog invoice={inv} onClose={() => setPaying(false)} />}
      <ConfirmDialog
        open={confirm === 'issue'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t('finance.issueTitle')}
        description={t('finance.issueConfirm', { total: formatCents(inv.total, locale) })}
        confirmLabel={t('finance.issue')}
        loading={issue.isPending}
        onConfirm={() => issue.mutate()}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t('invoices.deleteDraft')}
        description={t('invoices.deleteDraftConfirm')}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      {cancelling && (
        <ReasonDialog
          title={t('invoices.cancel')}
          description={t('invoices.cancelHint')}
          confirmLabel={t('invoices.cancel')}
          loading={cancel.isPending}
          error={cancel.error}
          onConfirm={(reason) => cancel.mutate(reason)}
          onClose={() => setCancelling(false)}
        />
      )}
      {voiding && (
        <ReasonDialog
          title={t('payments.voidTitle', { number: voiding.number })}
          description={t('payments.voidHint', { amount: formatCents(voiding.amount, locale) })}
          confirmLabel={t('payments.void')}
          loading={voidPayment.isPending}
          error={voidPayment.error}
          onConfirm={(reason) => voidPayment.mutate({ paymentId: voiding.id, reason })}
          onClose={() => setVoiding(null)}
        />
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.view">
      <InvoiceDetail />
    </RequirePermission>
  );
}
