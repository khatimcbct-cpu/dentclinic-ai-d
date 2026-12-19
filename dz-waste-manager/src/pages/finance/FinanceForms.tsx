import { useEffect, useState } from 'react';
import { Button, Field, FormGrid, Input, Modal, Select, Textarea, useFeedback, useForm } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { CLIENT_TYPE, EXPENSE_CATEGORY, INVOICE_STATUS, PAYMENT_METHOD } from '../../data/constants';
import { nextReference } from '../../lib/workflows';
import { fmtDZD, fmtDate, todayYmd, ymdOffset } from '../../lib/format';
import type { Expense, ExpenseCategory, Invoice } from '../../types';
import { LogoMark } from '../../components/layout/Logo';

export function ExpenseForm({ open, onClose, expense, defaultCategory }: { open: boolean; onClose: () => void; expense?: Expense; defaultCategory?: ExpenseCategory }) {
  const { L, tl } = useI18n();
  const { state, create, update } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  interface V { date: string; category: ExpenseCategory; description: string; amount: string; vehicleId: string; employeeId: string; supplier: string; paymentMethod: Expense['paymentMethod'] }
  const init = (): V => ({ date: expense?.date ?? todayYmd(), category: expense?.category ?? defaultCategory ?? 'operational', description: expense?.description ?? '', amount: String(expense?.amount ?? ''), vehicleId: expense?.vehicleId ?? '', employeeId: expense?.employeeId ?? '', supplier: expense?.supplier ?? '', paymentMethod: expense?.paymentMethod ?? 'transfer' });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    description: v.description.trim().length < 4 ? L('Libellé requis', 'البيان مطلوب') : undefined,
    amount: !(Number(v.amount) > 0) ? L('Montant invalide', 'مبلغ غير صالح') : undefined,
    date: !v.date ? L('Date requise', 'التاريخ مطلوب') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense?.id]);
  return (
    <Modal open={open} onClose={onClose} title={expense ? L('Modifier la dépense', 'تعديل المصروف') : L('Nouvelle dépense', 'مصروف جديد')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => submit((v) => {
      const data = { date: v.date, category: v.category, description: v.description.trim(), amount: Math.round(Number(v.amount)), vehicleId: v.vehicleId || undefined, employeeId: v.employeeId || undefined, supplier: v.supplier.trim() || undefined, paymentMethod: v.paymentMethod };
      if (expense) update('expenses', expense.id, data);
      else create('expenses', { id: newId('exp'), reference: nextReference('DEP-', state.expenses.map((e) => e.reference)), ...data });
      toast('success', expense ? L('Dépense modifiée', 'تم تعديل المصروف') : L('Dépense enregistrée', 'تم تسجيل المصروف'), fmtDZD(data.amount));
      onClose();
    })}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid>
        <Field label={L('Date', 'التاريخ')} required error={errors.date}><Input type="date" value={values.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label={L('Catégorie', 'الصنف')}><Select value={values.category} onChange={(e) => set('category', e.target.value as ExpenseCategory)} options={enumOptions(EXPENSE_CATEGORY, tl)} /></Field>
        <Field label={L('Libellé', 'البيان')} required error={errors.description} className="sm:col-span-2"><Input value={values.description} onChange={(e) => set('description', e.target.value)} invalid={!!errors.description} /></Field>
        <Field label={L('Montant (DZD)', 'المبلغ (دج)')} required error={errors.amount}><Input type="number" value={values.amount} onChange={(e) => set('amount', e.target.value)} invalid={!!errors.amount} /></Field>
        <Field label={L('Mode de paiement', 'طريقة الدفع')}><Select value={values.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value as Expense['paymentMethod'])} options={enumOptions(PAYMENT_METHOD, tl)} /></Field>
        <Field label={L('Fournisseur', 'المورد')}><Input value={values.supplier} onChange={(e) => set('supplier', e.target.value)} /></Field>
        {(values.category === 'fuel' || values.category === 'maintenance') && <Field label={L('Véhicule concerné', 'المركبة المعنية')}><Select value={values.vehicleId} onChange={(e) => set('vehicleId', e.target.value)} options={opts.vehicles} placeholder="—" /></Field>}
        {values.category === 'salaries' && <Field label={L('Employé (optionnel)', 'الموظف (اختياري)')}><Select value={values.employeeId} onChange={(e) => set('employeeId', e.target.value)} options={opts.employees} placeholder={L('— Masse salariale —', '— كتلة الأجور —')} /></Field>}
      </FormGrid>
    </Modal>
  );
}

export function InvoiceForm({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice?: Invoice }) {
  const { L, tl } = useI18n();
  const { state, create, update } = useData();
  const { toast } = useFeedback();
  interface V { client: string; clientType: Invoice['clientType']; issueDate: string; dueDate: string; description: string; amountHT: string; tvaRate: string; status: Invoice['status'] }
  const init = (): V => ({ client: invoice?.client ?? '', clientType: invoice?.clientType ?? 'municipality', issueDate: invoice?.issueDate ?? todayYmd(), dueDate: invoice?.dueDate ?? ymdOffset(30), description: invoice?.description ?? '', amountHT: String(invoice?.amountHT ?? ''), tvaRate: String(invoice?.tvaRate ?? 0.19), status: invoice?.status ?? 'pending' });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    client: v.client.trim().length < 3 ? L('Client requis', 'الزبون مطلوب') : undefined,
    description: v.description.trim().length < 4 ? L('Objet requis', 'الموضوع مطلوب') : undefined,
    amountHT: !(Number(v.amountHT) > 0) ? L('Montant invalide', 'مبلغ غير صالح') : undefined,
    dueDate: v.dueDate < v.issueDate ? L('Échéance antérieure à l’émission', 'تاريخ الاستحقاق قبل الإصدار') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice?.id]);
  const ht = Number(values.amountHT) || 0;
  const tva = ht * Number(values.tvaRate);
  return (
    <Modal open={open} onClose={onClose} size="lg" title={invoice ? L(`Modifier ${invoice.number}`, `تعديل ${invoice.number}`) : L('Nouvelle facture client', 'فاتورة جديدة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => submit((v) => {
      const data = { client: v.client.trim(), clientType: v.clientType, issueDate: v.issueDate, dueDate: v.dueDate, description: v.description.trim(), amountHT: Math.round(Number(v.amountHT)), tvaRate: Number(v.tvaRate), status: v.status };
      if (invoice) update('invoices', invoice.id, { ...data, paidAmount: v.status === 'paid' ? Math.round(data.amountHT * (1 + data.tvaRate)) : invoice.paidAmount });
      else create('invoices', { id: newId('inv'), number: nextReference(`FAC-${new Date().getFullYear()}-`, state.invoices.map((i) => i.number)), ...data, paidAmount: v.status === 'paid' ? Math.round(data.amountHT * (1 + data.tvaRate)) : 0 });
      toast('success', invoice ? L('Facture modifiée', 'تم تعديل الفاتورة') : L('Facture créée', 'تم إنشاء الفاتورة'), fmtDZD(ht + tva));
      onClose();
    })}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid cols={3}>
        <Field label={L('Client', 'الزبون')} required error={errors.client} className="sm:col-span-2"><Input value={values.client} onChange={(e) => set('client', e.target.value)} invalid={!!errors.client} placeholder="APC …" /></Field>
        <Field label={L('Type de client', 'نوع الزبون')}><Select value={values.clientType} onChange={(e) => set('clientType', e.target.value as Invoice['clientType'])} options={enumOptions(CLIENT_TYPE, tl)} /></Field>
        <Field label={L('Objet', 'الموضوع')} required error={errors.description} className="sm:col-span-3"><Textarea value={values.description} onChange={(e) => set('description', e.target.value)} invalid={!!errors.description} className="!min-h-[50px]" /></Field>
        <Field label={L('Date d’émission', 'تاريخ الإصدار')}><Input type="date" value={values.issueDate} onChange={(e) => set('issueDate', e.target.value)} /></Field>
        <Field label={L('Échéance', 'تاريخ الاستحقاق')} error={errors.dueDate}><Input type="date" value={values.dueDate} onChange={(e) => set('dueDate', e.target.value)} invalid={!!errors.dueDate} /></Field>
        <Field label={L('Statut', 'الحالة')}><Select value={values.status} onChange={(e) => set('status', e.target.value as Invoice['status'])} options={enumOptions(INVOICE_STATUS, tl)} /></Field>
        <Field label={L('Montant HT (DZD)', 'المبلغ دون رسوم (دج)')} required error={errors.amountHT}><Input type="number" value={values.amountHT} onChange={(e) => set('amountHT', e.target.value)} invalid={!!errors.amountHT} /></Field>
        <Field label="TVA"><Select value={values.tvaRate} onChange={(e) => set('tvaRate', e.target.value)} options={[{ value: '0.19', label: '19 %' }, { value: '0.09', label: '9 %' }, { value: '0', label: L('Exonéré', 'معفى') }]} /></Field>
      </FormGrid>
      <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center text-sm">
        <div><p className="text-xs text-slate-500">HT</p><p className="font-semibold">{fmtDZD(ht)}</p></div>
        <div><p className="text-xs text-slate-500">TVA</p><p className="font-semibold">{fmtDZD(tva)}</p></div>
        <div><p className="text-xs text-slate-500">TTC</p><p className="font-bold text-forest-800">{fmtDZD(ht + tva)}</p></div>
      </div>
    </Modal>
  );
}

export function PaymentModal({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { L } = useI18n();
  const { update } = useData();
  const { toast } = useFeedback();
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState('');
  const ttc = invoice ? Math.round(invoice.amountHT * (1 + invoice.tvaRate)) : 0;
  const rest = invoice ? ttc - invoice.paidAmount : 0;
  useEffect(() => {
    if (invoice) {
      setAmount(String(rest));
      setErr('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.id]);
  return (
    <Modal open={!!invoice} onClose={onClose} size="sm" title={L('Enregistrer un paiement', 'تسجيل دفعة')} subtitle={invoice ? `${invoice.number} · ${invoice.client}` : ''} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button variant="success" onClick={() => {
      const n = Number(amount);
      if (!(n > 0) || n > rest) return setErr(L(`Montant entre 1 et ${fmtDZD(rest)}`, `المبلغ بين 1 و ${fmtDZD(rest)}`));
      const paid = invoice!.paidAmount + n;
      update('invoices', invoice!.id, { paidAmount: paid, status: paid >= ttc ? 'paid' : 'partial' });
      toast('success', L('Paiement enregistré', 'تم تسجيل الدفع'), paid >= ttc ? L('Facture soldée', 'تم تسديد الفاتورة') : L(`Reste : ${fmtDZD(ttc - paid)}`, `الباقي: ${fmtDZD(ttc - paid)}`));
      onClose();
    }}>{L('Valider', 'اعتماد')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{L('Reste à payer', 'المتبقي للدفع')} : <b>{fmtDZD(rest)}</b> / {fmtDZD(ttc)}</p>
      <Field label={L('Montant reçu (DZD)', 'المبلغ المستلم (دج)')} error={err}><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} invalid={!!err} /></Field>
    </Modal>
  );
}

export function InvoicePreview({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { state } = useData();
  const s = state.settings;
  if (!invoice) return null;
  const tva = invoice.amountHT * invoice.tvaRate;
  return (
    <Modal open onClose={onClose} size="lg" title={invoice.number} footer={<><Button variant="outline" onClick={onClose}>{L('Fermer', 'إغلاق')}</Button><Button onClick={() => window.print()}>{L('Imprimer', 'طباعة')}</Button></>}>
      <div className="relative rounded-lg border border-slate-200 p-6 text-sm">
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-6xl font-black text-slate-100 select-none" style={{ transform: 'rotate(-20deg)' }}>{L('DÉMO', 'عرض')}</div>
        <div className="relative">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">{s.logo ? <img src={s.logo} className="size-12 rounded object-contain" alt="" /> : <LogoMark className="size-12" />}<div><p className="font-bold">{s.orgLegalName}</p><p className="text-xs text-slate-500">{s.address}</p><p className="text-xs text-slate-500">NIF {s.nif} · RC {s.rc}</p></div></div>
            <div className="text-end"><p className="text-xl font-bold text-forest-800">{L('FACTURE', 'فاتورة')}</p><p className="font-mono">{invoice.number}</p><p className="text-xs text-slate-500">{L('Émise le', 'صدرت في')} {fmtDate(invoice.issueDate)}</p><p className="text-xs text-slate-500">{L('Échéance', 'الاستحقاق')} {fmtDate(invoice.dueDate)}</p></div>
          </div>
          <div className="mt-6 rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{L('Facturé à', 'إلى')}</p><p className="font-semibold">{invoice.client}</p><p className="text-xs text-slate-500">{tl(CLIENT_TYPE[invoice.clientType])}</p></div>
          <table className="mt-6 w-full">
            <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 text-start">{L('Désignation', 'البيان')}</th><th className="py-2 text-end">{L('Montant HT', 'المبلغ')}</th></tr></thead>
            <tbody><tr className="border-b border-slate-100"><td className="py-3">{invoice.description}</td><td className="py-3 text-end tabular-nums">{fmtDZD(invoice.amountHT)}</td></tr></tbody>
          </table>
          <div className="ms-auto mt-4 w-64 space-y-1 text-sm">
            <div className="flex justify-between"><span>{L('Total HT', 'المجموع')}</span><span className="tabular-nums">{fmtDZD(invoice.amountHT)}</span></div>
            <div className="flex justify-between"><span>TVA {Math.round(invoice.tvaRate * 100)}%</span><span className="tabular-nums">{fmtDZD(tva)}</span></div>
            <div className="flex justify-between border-t border-slate-200 pt-1 font-bold"><span>{L('Total TTC', 'المجموع مع الرسوم')}</span><span className="tabular-nums">{fmtDZD(invoice.amountHT + tva)}</span></div>
            <div className="flex justify-between text-slate-500"><span>{L('Déjà payé', 'المدفوع')}</span><span className="tabular-nums">{fmtDZD(invoice.paidAmount)}</span></div>
          </div>
          <p className="mt-6 text-center text-[11px] text-amber-700">{L('Document fictif généré par la démonstration DZ Waste Manager — sans valeur comptable.', 'وثيقة وهمية — بدون قيمة محاسبية.')}</p>
        </div>
      </div>
    </Modal>
  );
}
