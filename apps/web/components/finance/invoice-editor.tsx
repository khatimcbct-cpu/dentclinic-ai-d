'use client';
import {
  INVOICE_MAX_LINES,
  invoiceSchema,
  invoiceTotals,
  lineTotal,
  type InvoiceDetailDto,
  type PatientSummaryDto,
  type TreatmentDto,
} from '@dentclinic/shared';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, NativeSelect, Textarea } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AmountInput } from '@/components/amount-input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PatientPicker } from '@/components/patient-picker';
import { api } from '@/lib/api';
import { errorMessage, fieldError, serverIssues, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { centsToInput, formatCents, inputToCents } from '@/lib/money';
import { useBranches, usePractitioners } from '@/lib/scheduling';

interface LineState {
  key: number;
  treatmentId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
}

let nextKey = 1;
const emptyLine = (): LineState => ({ key: nextKey++, treatmentId: '', description: '', quantity: '1', unitPrice: '', discount: '' });

export interface InvoiceDefaults {
  patient?: PatientSummaryDto | null;
  branchId?: string;
  practitionerId?: string | null;
  appointmentId?: string | null;
}

export function InvoiceEditor({ initial, defaults, onSaved }: { initial?: InvoiceDetailDto; defaults?: InvoiceDefaults; onSaved: (inv: InvoiceDetailDto) => void }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const queryClient = useQueryClient();
  const branches = useBranches();
  const practitioners = usePractitioners();
  const treatments = useQuery({ queryKey: ['treatments', 'active'], queryFn: () => api<TreatmentDto[]>('/treatments') });

  const [patient, setPatient] = useState<PatientSummaryDto | null>(
    initial
      ? ({ id: initial.patient.id, fileNumber: initial.patient.fileNumber, lastName: initial.patient.name, firstName: '', phone: initial.patient.phone } as PatientSummaryDto)
      : (defaults?.patient ?? null),
  );
  const [branchId, setBranchId] = useState(initial?.branch.id ?? defaults?.branchId ?? '');
  const [practitionerId, setPractitionerId] = useState(initial?.practitioner?.id ?? defaults?.practitionerId ?? '');
  const appointmentId = initial?.appointmentId ?? defaults?.appointmentId ?? null;
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '');
  const [discount, setDiscount] = useState(centsToInput(initial?.discount, true));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [lines, setLines] = useState<LineState[]>(
    initial?.lines.length
      ? initial.lines.map((l) => ({
          key: nextKey++,
          treatmentId: l.treatmentId ?? '',
          description: l.description,
          quantity: String(l.quantity),
          unitPrice: centsToInput(l.unitPrice),
          discount: centsToInput(l.discount, true),
        }))
      : [emptyLine()],
  );
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [confirmIssue, setConfirmIssue] = useState(false);

  // Default branch: the main one (or the only one the user can use).
  useEffect(() => {
    if (!branchId && branches.data?.length) setBranchId((branches.data.find((b) => b.isMain) ?? branches.data[0])!.id);
  }, [branches.data, branchId]);

  const amounts = lines.map((l) => ({
    quantity: Number(l.quantity) || 0,
    unitPrice: inputToCents(l.unitPrice) || 0,
    discount: inputToCents(l.discount) || 0,
  }));
  const totals = invoiceTotals(amounts, inputToCents(discount) || 0);

  const body = (issue: boolean) => ({
    patientId: patient?.id,
    branchId,
    practitionerId: practitionerId || null,
    appointmentId,
    dueDate: dueDate || null,
    discount: inputToCents(discount),
    notes,
    issue,
    lines: lines.map((l) => ({
      treatmentId: l.treatmentId || null,
      description: l.description,
      quantity: Number(l.quantity),
      unitPrice: inputToCents(l.unitPrice),
      discount: inputToCents(l.discount),
    })),
  });

  const save = useMutation({
    mutationFn: (b: ReturnType<typeof body>) =>
      initial ? api<InvoiceDetailDto>(`/invoices/${initial.id}`, { method: 'PUT', body: b }) : api<InvoiceDetailDto>('/invoices', { method: 'POST', body: b }),
    onSuccess: async (inv) => {
      toast.success(inv.status === 'ISSUED' ? t('finance.invoiceIssued', { number: inv.number ?? '' }) : t('finance.draftSaved'));
      await Promise.all(['invoices', 'dashboard', 'patient-finance'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      onSaved(inv);
    },
    onError: (e) => {
      setIssues(serverIssues(e));
      setConfirmIssue(false);
    },
  });

  const validate = (issue: boolean) => {
    const b = body(issue);
    const parsed = invoiceSchema.safeParse(b);
    if (!parsed.success) {
      setIssues(zodIssues(parsed.error));
      return null;
    }
    setIssues({});
    return b;
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  const clearIssues = (prefix: string) =>
    setIssues((cur) => (Object.keys(cur).some((k) => k.startsWith(prefix)) ? Object.fromEntries(Object.entries(cur).filter(([k]) => !k.startsWith(prefix))) : cur));
  const setLine = (key: number, patch: Partial<LineState>) => {
    const index = lines.findIndex((l) => l.key === key);
    clearIssues(`lines.${index}.`);
    setIssues((cur) => {
      if (!('lines' in cur)) return cur;
      const { lines: _removed, ...rest } = cur;
      return rest;
    });
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  const pickTreatment = (key: number, id: string) => {
    const tr = treatments.data?.find((x) => x.id === id);
    setLine(key, tr ? { treatmentId: id, description: tr.name, unitPrice: centsToInput(tr.price) } : { treatmentId: '' });
  };
  const grouped = useMemo(() => {
    const m = new Map<string, TreatmentDto[]>();
    for (const tr of treatments.data ?? []) {
      const k = tr.category ?? '';
      m.set(k, [...(m.get(k) ?? []), tr]);
    }
    return [...m.entries()];
  }, [treatments.data]);

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const b = validate(false);
        if (b) save.mutate(b);
      }}
    >
      {save.error && Object.keys(issues).length === 0 && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <FormField label={t('fields.patient')} error={err('patientId')} className="sm:col-span-2">
            <PatientPicker value={patient} onChange={(p) => { setPatient(p); clearIssues('patientId'); }} readOnly={Boolean(initial)} invalid={Boolean(issues.patientId)} />
          </FormField>
          <FormField label={t('fields.branch')} error={err('branchId')}>
            <NativeSelect value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label={t('finance.practitioner')} error={err('practitionerId')} optionalLabel={t('common.optional')}>
            <NativeSelect value={practitionerId} onChange={(e) => setPractitionerId(e.target.value)}>
              <option value="">—</option>
              {(practitioners.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label={t('finance.dueDate')} error={err('dueDate')} optionalLabel={t('common.optional')}>
            <Input type="date" dir="ltr" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </FormField>
          {appointmentId && <p className="self-end pb-2 text-sm text-muted-foreground">{t('finance.linkedAppointment')}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">{t('finance.lines')}</CardTitle>
          <Button size="sm" variant="outline" disabled={lines.length >= INVOICE_MAX_LINES} onClick={() => setLines((ls) => [...ls, emptyLine()])}>
            <Plus /> {t('finance.addLine')}
          </Button>
        </CardHeader>
        <CardContent className="grid gap-3">
          {err('lines') && <p className="text-sm text-destructive">{err('lines')}</p>}
          {lines.map((l, i) => (
            <fieldset key={l.key} className="grid gap-3 rounded-md border p-3 sm:grid-cols-12">
              <legend className="sr-only">{t('finance.lineN', { n: i + 1 })}</legend>
              <FormField label={t('finance.treatment')} className="sm:col-span-4">
                <NativeSelect value={l.treatmentId} onChange={(e) => pickTreatment(l.key, e.target.value)}>
                  <option value="">{t('finance.freeLine')}</option>
                  {grouped.map(([cat, items]) =>
                    cat ? (
                      <optgroup key={cat} label={cat}>
                        {items.map((tr) => <option key={tr.id} value={tr.id}>{tr.code ? `${tr.code} · ` : ''}{tr.name}</option>)}
                      </optgroup>
                    ) : (
                      items.map((tr) => <option key={tr.id} value={tr.id}>{tr.code ? `${tr.code} · ` : ''}{tr.name}</option>)
                    ),
                  )}
                </NativeSelect>
              </FormField>
              <FormField label={t('finance.description')} error={err(`lines.${i}.description`)} className="sm:col-span-8">
                <Input maxLength={200} value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} />
              </FormField>
              <FormField label={t('finance.quantity')} error={err(`lines.${i}.quantity`)} className="sm:col-span-2">
                <Input type="number" dir="ltr" min={1} max={99} value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
              </FormField>
              <FormField label={t('finance.unitPrice')} error={err(`lines.${i}.unitPrice`)} className="sm:col-span-3">
                <AmountInput value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} />
              </FormField>
              <FormField label={t('finance.lineDiscount')} error={err(`lines.${i}.discount`)} className="sm:col-span-3">
                <AmountInput value={l.discount} placeholder="0" onChange={(e) => setLine(l.key, { discount: e.target.value })} />
              </FormField>
              <div className="flex items-end justify-between gap-2 sm:col-span-4">
                <div className="pb-2 text-sm">
                  <span className="text-muted-foreground">{t('finance.lineTotal')} : </span>
                  <span className="font-medium tabular">{formatCents(lineTotal(amounts[i]!), locale)}</span>
                </div>
                <Button variant="ghost" size="icon" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('finance.removeLine')}>
                  <Trash2 />
                </Button>
              </div>
            </fieldset>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="pt-6">
            <FormField label={t('finance.notes')} hint={t('finance.notesHint')} error={err('notes')} optionalLabel={t('common.optional')}>
              <Textarea rows={4} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </FormField>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-3 pt-6 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">{t('finance.subtotal')}</span><span className="tabular">{formatCents(totals.subtotal, locale)}</span></div>
            <FormField label={t('finance.invoiceDiscount')} error={err('discount')}>
              <AmountInput value={discount} placeholder="0" onChange={(e) => { setDiscount(e.target.value); clearIssues('discount'); }} />
            </FormField>
            <div className="flex justify-between border-t pt-3 text-base font-semibold"><span>{t('finance.total')}</span><span className="tabular">{formatCents(Math.max(0, totals.total), locale)}</span></div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="submit" variant="outline" loading={save.isPending && !save.variables?.issue}>{t('finance.saveDraft')}</Button>
        <Button
          onClick={() => {
            if (validate(true)) setConfirmIssue(true);
          }}
        >
          <Send /> {t('finance.saveAndIssue')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmIssue}
        onOpenChange={setConfirmIssue}
        title={t('finance.issueTitle')}
        description={t('finance.issueConfirm', { total: formatCents(totals.total, locale) })}
        confirmLabel={t('finance.issue')}
        loading={save.isPending}
        onConfirm={() => {
          const b = validate(true);
          if (b) save.mutate(b);
        }}
      />
    </form>
  );
}
