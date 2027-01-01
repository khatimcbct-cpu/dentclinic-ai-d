'use client';
import { PAYMENT_METHODS, paymentSchema, type InvoiceDto, type PaymentDto, type PaymentMethod } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  NativeSelect,
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { AmountInput } from '@/components/amount-input';
import { api } from '@/lib/api';
import { errorMessage, fieldError, fromLocalInput, serverIssues, toLocalInput, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { centsToInput, formatCents, inputToCents } from '@/lib/money';

/** Status of an invoice as the staff reads it: draft, cancelled, or the payment state of an issued invoice. */
export function InvoiceStateBadge({ invoice }: { invoice: Pick<InvoiceDto, 'status' | 'paymentState'> }) {
  const { t } = useI18n();
  if (invoice.status === 'DRAFT') return <Badge variant="outline">{t('invoiceStatuses.DRAFT')}</Badge>;
  if (invoice.status === 'CANCELLED') return <Badge variant="default">{t('invoiceStatuses.CANCELLED')}</Badge>;
  const variant = invoice.paymentState === 'PAID' ? 'success' : invoice.paymentState === 'PARTIAL' ? 'warning' : 'destructive';
  return <Badge variant={variant}>{t(`paymentStates.${invoice.paymentState}`)}</Badge>;
}

/** Asks for a mandatory reason (cancellations, voids, deletions, reopening): it is kept in the audit trail. */
export function ReasonDialog({
  title,
  description,
  confirmLabel,
  loading,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  loading?: boolean;
  error?: unknown;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [reason, setReason] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim().length < 3) return setInvalid(true);
            onConfirm(reason.trim());
          }}
        >
          {Boolean(error) && <Alert variant="error">{errorMessage(i18n, error)}</Alert>}
          <FormField label={t('finance.reason')} hint={t('finance.reasonHint')} error={invalid ? t('errors.reasonRequired') : undefined}>
            <Textarea rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" variant="destructive" loading={loading}>{confirmLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PaymentMethodSelect({ value, onChange, id, allLabel }: { value: PaymentMethod | ''; onChange: (m: PaymentMethod | '') => void; id?: string; allLabel?: string }) {
  const { t } = useI18n();
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value as PaymentMethod | '')} className={allLabel ? 'w-auto' : undefined} aria-label={allLabel ? t('finance.method') : undefined}>
      {allLabel && <option value="">{allLabel}</option>}
      {PAYMENT_METHODS.map((m) => (
        <option key={m} value={m}>{t(`paymentMethods.${m}`)}</option>
      ))}
    </NativeSelect>
  );
}

/** Records a full or partial payment on an issued invoice (the server refuses more than the balance). */
export function RecordPaymentDialog({ invoice, onClose }: { invoice: InvoiceDto; onClose: () => void }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(centsToInput(invoice.balance));
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState(toLocalInput(new Date()));
  const [note, setNote] = useState('');
  const [issues, setIssues] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: object) => api<PaymentDto>('/payments', { method: 'POST', body }),
    onSuccess: async (p) => {
      toast.success(t('finance.paymentRecorded', { number: p.number }));
      await Promise.all(['invoices', 'payments', 'cash', 'dashboard', 'patient-finance'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { invoiceId: invoice.id, amount: inputToCents(amount), method, reference, paidAt: fromLocalInput(paidAt) || undefined, note };
    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    if (parsed.data.amount > invoice.balance) return setIssues({ amount: 'errors.paymentExceedsBalance' });
    setIssues({});
    save.mutate(body);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('finance.recordPayment')}</DialogTitle>
          <DialogDescription>
            {t('finance.paymentFor', { number: invoice.number ?? '', patient: invoice.patient.name })} · {t('finance.balance')} : <span className="tabular">{formatCents(invoice.balance, locale)}</span>
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {save.error && !issues.amount && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('finance.amount')} error={err('amount')}>
              <AmountInput value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
            </FormField>
            <FormField label={t('finance.method')}>
              <PaymentMethodSelect value={method} onChange={(m) => m && setMethod(m)} />
            </FormField>
          </div>
          <FormField label={t('finance.reference')} hint={t('finance.referenceHint')} error={err('reference')}>
            <Input dir="ltr" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
          </FormField>
          <FormField label={t('finance.paidAt')} error={err('paidAt')}>
            <Input type="datetime-local" dir="ltr" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </FormField>
          <FormField label={t('finance.note')} error={err('note')}>
            <Input maxLength={255} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t('finance.recordPayment')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Small labelled figure used at the top of the finance pages. */
export function Figure({ label, value, tone }: { label: string; value: string; tone?: 'destructive' | 'success' }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold tabular ${tone === 'destructive' ? 'text-destructive' : tone === 'success' ? 'text-success' : ''}`}>{value}</div>
    </div>
  );
}
