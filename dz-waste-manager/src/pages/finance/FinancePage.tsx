import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banknote, Download, Eye, FileText, Fuel, LayoutDashboard, Pencil, Plus, Receipt, Trash2, TrendingDown, TrendingUp, UserRound, Wallet, Wrench, CalendarDays, Coins } from 'lucide-react';
import { Button, Card, CardHeader, DataTable, FilterSelect, IconButton, KpiCard, PageHeader, SearchBar, StatusBadge, Tabs, Toolbar, useFeedback, type Column } from '../../components/ui';
import { Bars, Donut } from '../../components/charts/Charts';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions } from '../../lib/options';
import { CLIENT_TYPE, EXPENSE_CATEGORY, INVOICE_STATUS, PAYMENT_METHOD, POSITION } from '../../data/constants';
import { fmtCompactDZD, fmtDate, fmtDZD, fmtNumber, todayYmd, ymdOffset } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { Expense, ExpenseCategory, Invoice, Position } from '../../types';
import { ExpenseForm, InvoiceForm, InvoicePreview, PaymentModal } from './FinanceForms';

type Tab = 'summary' | 'expenses' | 'fuel' | 'maintenance' | 'payroll' | 'invoices';

export default function FinancePage() {
  const { L, tl, locale } = useI18n();
  const { state, remove } = useData();
  const lk = useLookups();
  const { confirm, toast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'summary';
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [invStatus, setInvStatus] = useState('');
  const [from, setFrom] = useState(ymdOffset(-180));
  const [to, setTo] = useState(todayYmd());
  const [expForm, setExpForm] = useState(false);
  const [editingExp, setEditingExp] = useState<Expense | undefined>();
  const [invForm, setInvForm] = useState(false);
  const [editingInv, setEditingInv] = useState<Invoice | undefined>();
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [preview, setPreview] = useState<Invoice | null>(null);

  const expenses = state.expenses.filter((e) => e.date >= from && e.date <= to);
  const invoices = state.invoices.filter((i) => i.issueDate >= from && i.issueDate <= to);
  const ttc = (i: Invoice) => Math.round(i.amountHT * (1 + i.tvaRate));

  const summary = useMemo(() => {
    const totalExp = expenses.reduce((s, e) => s + e.amount, 0);
    const invoiced = invoices.filter((i) => i.status !== 'draft').reduce((s, i) => s + ttc(i), 0);
    const collected = invoices.reduce((s, i) => s + i.paidAmount, 0);
    const sales = state.movements.filter((m) => m.kind === 'sale' && m.date.slice(0, 10) >= from && m.date.slice(0, 10) <= to).reduce((s, m) => s + (m.amount ?? 0), 0);
    const outstanding = state.invoices.filter((i) => ['pending', 'overdue', 'partial'].includes(i.status)).reduce((s, i) => s + ttc(i) - i.paidAmount, 0);
    const months: { key: string; label: string; depenses: number; recettes: number }[] = [];
    const start = new Date(from + 'T00:00:00');
    const end = new Date(to + 'T00:00:00');
    for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= end; d.setMonth(d.getMonth() + 1)) {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: d.toLocaleDateString(locale, { month: 'short', year: '2-digit' }), depenses: 0, recettes: 0 });
    }
    expenses.forEach((e) => { const m = months.find((x) => e.date.startsWith(x.key)); if (m) m.depenses += e.amount; });
    invoices.forEach((i) => { const m = months.find((x) => i.issueDate.startsWith(x.key)); if (m) m.recettes += i.paidAmount; });
    const byCat = (Object.keys(EXPENSE_CATEGORY) as ExpenseCategory[]).map((c) => ({ name: tl(EXPENSE_CATEGORY[c]), value: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0), color: EXPENSE_CATEGORY[c].color }));
    return { totalExp, invoiced, collected, sales, outstanding, months, byCat };
  }, [expenses, invoices, state.movements, state.invoices, from, to, locale, tl]);

  const filteredExp = (category?: ExpenseCategory) => expenses.filter((e) => (!category || e.category === category) && (!cat || category || e.category === cat) && (!q || `${e.reference} ${e.description} ${e.supplier ?? ''}`.toLowerCase().includes(q.toLowerCase())));

  const delExp = async (e: Expense) => {
    if (await confirm({ title: L('Supprimer la dépense ?', 'حذف المصروف؟'), message: `${e.reference} — ${fmtDZD(e.amount)}`, danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      remove('expenses', e.id);
      toast('success', L('Dépense supprimée', 'تم الحذف'));
    }
  };

  const expCols: Column<Expense>[] = [
    { key: 'date', header: L('Date', 'التاريخ'), sortValue: (e) => e.date, render: (e) => <span className="whitespace-nowrap">{fmtDate(e.date)}</span> },
    { key: 'ref', header: L('Réf.', 'المرجع'), hideOnMobile: true, render: (e) => <span className="text-xs font-semibold">{e.reference}</span> },
    { key: 'cat', header: L('Catégorie', 'الصنف'), sortValue: (e) => e.category, render: (e) => <StatusBadge map={EXPENSE_CATEGORY} value={e.category} dot={false} /> },
    { key: 'desc', header: L('Libellé', 'البيان'), render: (e) => <div className="min-w-[14rem]"><p className="line-clamp-1">{e.description}</p>{e.supplier && <p className="text-xs text-slate-500">{e.supplier}</p>}</div> },
    { key: 'pay', header: L('Paiement', 'الدفع'), hideOnMobile: true, render: (e) => <span className="text-xs">{tl(PAYMENT_METHOD[e.paymentMethod])}</span> },
    { key: 'amount', header: L('Montant', 'المبلغ'), sortValue: (e) => e.amount, className: 'text-end', headerClassName: 'text-end', render: (e) => <span className="font-semibold tabular-nums">{fmtDZD(e.amount)}</span> },
    { key: 'a', header: '', render: (e) => <div className="flex justify-end"><IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditingExp(e); setExpForm(true); }} /><IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={() => delExp(e)} /></div> },
  ];
  const vehicleCol: Column<Expense> = { key: 'veh', header: L('Véhicule', 'المركبة'), render: (e) => <span className="text-xs" dir="ltr">{lk.vehicles.get(e.vehicleId ?? '')?.registration ?? '—'}</span> };

  const invCols: Column<Invoice>[] = [
    { key: 'num', header: L('N° facture', 'رقم الفاتورة'), sortValue: (i) => i.number, render: (i) => <span className="font-mono text-[13px] font-semibold">{i.number}</span> },
    { key: 'client', header: L('Client', 'الزبون'), sortValue: (i) => i.client, render: (i) => <div><p className="font-medium">{i.client}</p><p className="text-xs text-slate-500">{tl(CLIENT_TYPE[i.clientType])}</p></div> },
    { key: 'issue', header: L('Émission', 'الإصدار'), sortValue: (i) => i.issueDate, hideOnMobile: true, render: (i) => fmtDate(i.issueDate) },
    { key: 'due', header: L('Échéance', 'الاستحقاق'), sortValue: (i) => i.dueDate, hideOnMobile: true, render: (i) => <span className={i.status === 'overdue' ? 'font-semibold text-red-600' : ''}>{fmtDate(i.dueDate)}</span> },
    { key: 'ttc', header: 'TTC', sortValue: (i) => ttc(i), className: 'text-end', headerClassName: 'text-end', render: (i) => <span className="font-semibold tabular-nums">{fmtDZD(ttc(i))}</span> },
    { key: 'paid', header: L('Payé', 'المدفوع'), hideOnMobile: true, className: 'text-end', headerClassName: 'text-end', render: (i) => <span className="tabular-nums text-slate-600">{fmtDZD(i.paidAmount)}</span> },
    { key: 'status', header: L('Statut', 'الحالة'), sortValue: (i) => i.status, render: (i) => <StatusBadge map={INVOICE_STATUS} value={i.status} /> },
    {
      key: 'a',
      header: '',
      render: (i) => (
        <div className="flex items-center justify-end gap-0.5">
          {['pending', 'overdue', 'partial'].includes(i.status) && <Button size="xs" variant="secondary" icon={Banknote} onClick={() => setPaying(i)}>{L('Paiement', 'دفع')}</Button>}
          {i.status === 'draft' && <Button size="xs" variant="secondary" onClick={() => { setEditingInv(i); setInvForm(true); }}>{L('Émettre', 'إصدار')}</Button>}
          <IconButton icon={Eye} label={L('Aperçu', 'معاينة')} onClick={() => setPreview(i)} />
          <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditingInv(i); setInvForm(true); }} />
          <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={async () => { if (await confirm({ title: L('Supprimer la facture ?', 'حذف الفاتورة؟'), message: i.number, danger: true, confirmLabel: L('Supprimer', 'حذف') })) { remove('invoices', i.id); toast('success', L('Facture supprimée', 'تم الحذف')); } }} />
        </div>
      ),
    },
  ];

  const payroll = (Object.keys(POSITION) as Position[]).map((p) => {
    const emps = state.employees.filter((e) => e.position === p);
    const gross = emps.reduce((s, e) => s + e.salary, 0);
    return { position: p, n: emps.length, gross, charges: Math.round(gross * 0.26), total: Math.round(gross * 1.26) };
  }).filter((x) => x.n > 0);

  const exportExp = (rows: Expense[], name: string) => {
    exportCsv(name, rows, [{ header: 'Date', value: (e) => e.date }, { header: 'Référence', value: (e) => e.reference }, { header: 'Catégorie', value: (e) => EXPENSE_CATEGORY[e.category].fr }, { header: 'Libellé', value: (e) => e.description }, { header: 'Fournisseur', value: (e) => e.supplier ?? '' }, { header: 'Véhicule', value: (e) => lk.vehicles.get(e.vehicleId ?? '')?.registration ?? '' }, { header: 'Paiement', value: (e) => PAYMENT_METHOD[e.paymentMethod].fr }, { header: 'Montant DZD', value: (e) => e.amount }]);
    toast('success', L('Export CSV généré', 'تم التصدير'), L(`${rows.length} lignes`, `${rows.length} سطر`));
  };

  const catTotal = (c: ExpenseCategory) => expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0);

  return (
    <>
      <PageHeader
        icon={Wallet}
        title={L('Finances', 'المالية')}
        subtitle={L('Dépenses opérationnelles, carburant, maintenance, personnel et facturation — en dinars algériens (DZD)', 'المصاريف التشغيلية، الوقود، الصيانة، المستخدمون والفوترة — بالدينار الجزائري')}
        actions={
          <>
            {tab === 'invoices' ? (
              <>
                <Button variant="outline" icon={Download} onClick={() => { exportCsv('factures', invoices, [{ header: 'N°', value: (i) => i.number }, { header: 'Client', value: (i) => i.client }, { header: 'Type', value: (i) => CLIENT_TYPE[i.clientType].fr }, { header: 'Émission', value: (i) => i.issueDate }, { header: 'Échéance', value: (i) => i.dueDate }, { header: 'HT', value: (i) => i.amountHT }, { header: 'TVA', value: (i) => Math.round(i.amountHT * i.tvaRate) }, { header: 'TTC', value: (i) => ttc(i) }, { header: 'Payé', value: (i) => i.paidAmount }, { header: 'Statut', value: (i) => INVOICE_STATUS[i.status].fr }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
                <Button icon={Plus} onClick={() => { setEditingInv(undefined); setInvForm(true); }}>{L('Nouvelle facture', 'فاتورة جديدة')}</Button>
              </>
            ) : (
              <>
                <Button variant="outline" icon={Download} onClick={() => exportExp(tab === 'fuel' ? filteredExp('fuel') : tab === 'maintenance' ? filteredExp('maintenance') : filteredExp(), `depenses_${tab}_${from}_${to}`)}>CSV</Button>
                <Button icon={Plus} onClick={() => { setEditingExp(undefined); setExpForm(true); }}>{L('Nouvelle dépense', 'مصروف جديد')}</Button>
              </>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <CalendarDays className="size-4 text-slate-400" />
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input w-auto" />
        <span className="text-slate-400">→</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input w-auto" />
        {[{ l: L('Ce mois', 'هذا الشهر'), f: todayYmd().slice(0, 8) + '01' }, { l: L('3 mois', '3 أشهر'), f: ymdOffset(-90) }, { l: L('6 mois', '6 أشهر'), f: ymdOffset(-180) }].map((p) => <Button key={p.l} size="xs" variant="ghost" onClick={() => { setFrom(p.f); setTo(todayYmd()); }}>{p.l}</Button>)}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Dépenses de la période', 'مصاريف الفترة')} value={fmtCompactDZD(summary.totalExp)} icon={TrendingDown} accent="red" />
        <KpiCard label={L('Facturé (TTC)', 'المفوتر')} value={fmtCompactDZD(summary.invoiced)} icon={FileText} accent="blue" />
        <KpiCard label={L('Encaissé + ventes matières', 'المحصل + مبيعات المواد')} value={fmtCompactDZD(summary.collected + summary.sales)} icon={TrendingUp} accent="forest" />
        <KpiCard label={L('Créances en cours', 'الديون الجارية')} value={fmtCompactDZD(summary.outstanding)} icon={Receipt} accent="amber" hint={L(`${state.invoices.filter((i) => i.status === 'overdue').length} en retard`, `${state.invoices.filter((i) => i.status === 'overdue').length} متأخرة`)} />
      </div>
      <Tabs
        value={tab}
        onChange={(t) => { setTab(t); setQ(''); setCat(''); }}
        tabs={[
          { key: 'summary', label: L('Synthèse', 'الملخص'), icon: LayoutDashboard },
          { key: 'expenses', label: L('Dépenses opérationnelles', 'المصاريف التشغيلية'), icon: Coins, count: expenses.length },
          { key: 'fuel', label: L('Carburant', 'الوقود'), icon: Fuel },
          { key: 'maintenance', label: L('Maintenance', 'الصيانة'), icon: Wrench },
          { key: 'payroll', label: L('Personnel', 'المستخدمون'), icon: UserRound },
          { key: 'invoices', label: L('Factures clients', 'فواتير الزبائن'), icon: FileText, count: invoices.length },
        ]}
      />
      {tab === 'summary' && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2"><CardHeader title={L('Dépenses vs encaissements mensuels', 'المصاريف مقابل التحصيلات الشهرية')} subtitle="DZD" /><Bars data={summary.months} xKey="label" series={[{ key: 'depenses', name: L('Dépenses', 'المصاريف'), color: '#be123c' }, { key: 'recettes', name: L('Encaissements', 'التحصيلات'), color: '#1b5538' }]} height={280} format={(v) => fmtCompactDZD(v)} /></Card>
          <Card><CardHeader title={L('Structure des coûts', 'هيكل التكاليف')} /><Donut data={summary.byCat} height={190} format={(v) => fmtDZD(v)} centerValue={fmtCompactDZD(summary.totalExp)} centerLabel={L('total', 'المجموع')} /></Card>
          <Card className="xl:col-span-3">
            <CardHeader title={L('Synthèse financière', 'الملخص المالي')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {(Object.keys(EXPENSE_CATEGORY) as ExpenseCategory[]).map((c) => (
                <div key={c} className="rounded-lg border border-slate-200 p-3"><p className="flex items-center gap-1.5 text-xs text-slate-500"><span className="size-2.5 rounded-sm" style={{ background: EXPENSE_CATEGORY[c].color }} />{tl(EXPENSE_CATEGORY[c])}</p><p className="mt-1 text-base font-bold tabular-nums">{fmtDZD(catTotal(c))}</p><p className="text-[11px] text-slate-400">{summary.totalExp ? Math.round((catTotal(c) / summary.totalExp) * 100) : 0}%</p></div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-forest-50 px-4 py-3 text-sm">
              <span className="text-forest-900">{L('Résultat d’exploitation simplifié (encaissé + ventes − dépenses)', 'النتيجة المبسطة (المحصل + المبيعات − المصاريف)')}</span>
              <b className={`text-lg tabular-nums ${summary.collected + summary.sales - summary.totalExp >= 0 ? 'text-forest-800' : 'text-red-600'}`}>{fmtDZD(summary.collected + summary.sales - summary.totalExp)}</b>
            </div>
          </Card>
        </div>
      )}
      {tab === 'expenses' && (
        <>
          <Toolbar>
            <SearchBar value={q} onChange={setQ} placeholder={L('Libellé, fournisseur…', 'البيان، المورد…')} />
            <FilterSelect value={cat} onChange={setCat} allLabel={L('Toutes catégories', 'كل الأصناف')} options={enumOptions(EXPENSE_CATEGORY, tl)} />
            <span className="text-sm text-slate-500">{L('Total filtré', 'المجموع')} : <b className="text-slate-900">{fmtDZD(filteredExp().reduce((s, e) => s + e.amount, 0))}</b></span>
          </Toolbar>
          <DataTable rows={filteredExp()} columns={expCols} rowKey={(e) => e.id} initialSort={{ key: 'date', dir: 'desc' }} />
        </>
      )}
      {(tab === 'fuel' || tab === 'maintenance') && (
        <>
          <div className="mb-4 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title={tab === 'fuel' ? L('Coût carburant par véhicule', 'تكلفة الوقود حسب المركبة') : L('Coût maintenance par véhicule', 'تكلفة الصيانة حسب المركبة')} subtitle="Top 10 — DZD" />
              <Bars
                data={state.vehicles.map((v) => ({ name: v.code, montant: filteredExp(tab).filter((e) => e.vehicleId === v.id).reduce((s, e) => s + e.amount, 0) })).sort((a, b) => b.montant - a.montant).slice(0, 10)}
                xKey="name"
                series={[{ key: 'montant', name: 'DZD', color: tab === 'fuel' ? '#0284c7' : '#d97706' }]}
                height={240}
                format={(v) => fmtCompactDZD(v)}
              />
            </Card>
            <Card>
              <CardHeader title={L('Indicateurs', 'المؤشرات')} />
              <div className="space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">{L('Total période', 'مجموع الفترة')}</span><b>{fmtDZD(catTotal(tab))}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">{L('Nombre d’écritures', 'عدد القيود')}</span><b>{filteredExp(tab).length}</b></div>
                {tab === 'fuel' && <div className="flex justify-between"><span className="text-slate-500">{L('Litres consommés', 'اللترات المستهلكة')}</span><b>{fmtNumber(state.fuelLogs.filter((f) => f.date >= from && f.date <= to).reduce((s, f) => s + f.liters, 0))} L</b></div>}
                {tab === 'fuel' && <div className="flex justify-between"><span className="text-slate-500">{L('Prix gasoil (Naftal)', 'سعر المازوت')}</span><b>29,01 DZD/L</b></div>}
                {tab === 'maintenance' && <div className="flex justify-between"><span className="text-slate-500">{L('Interventions planifiées', 'تدخلات مبرمجة')}</span><b>{state.maintenance.filter((m) => m.status === 'scheduled').length}</b></div>}
                <div className="flex justify-between"><span className="text-slate-500">{L('Moyenne / véhicule', 'المتوسط / مركبة')}</span><b>{fmtDZD(catTotal(tab) / Math.max(1, state.vehicles.length))}</b></div>
              </div>
            </Card>
          </div>
          <Toolbar><SearchBar value={q} onChange={setQ} /></Toolbar>
          <DataTable rows={filteredExp(tab)} columns={[...expCols.slice(0, 1), vehicleCol, ...expCols.slice(3)]} rowKey={(e) => e.id} initialSort={{ key: 'date', dir: 'desc' }} />
        </>
      )}
      {tab === 'payroll' && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2" padded={false}>
            <div className="p-5 pb-0"><CardHeader title={L('Masse salariale mensuelle par poste', 'كتلة الأجور الشهرية حسب المنصب')} subtitle={L('Charges patronales CNAS estimées à 26 %', 'الأعباء الاجتماعية مقدرة بـ 26%')} /></div>
            <table className="w-full text-sm">
              <thead><tr className="border-y border-slate-200 bg-slate-50 text-[11px] text-slate-500 uppercase"><th className="px-5 py-2 text-start">{L('Poste', 'المنصب')}</th><th className="px-3 py-2 text-end">{L('Effectif', 'التعداد')}</th><th className="px-3 py-2 text-end">{L('Brut', 'الإجمالي')}</th><th className="px-3 py-2 text-end">{L('Charges', 'الأعباء')}</th><th className="px-5 py-2 text-end">{L('Coût total', 'التكلفة الكلية')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {payroll.map((p) => <tr key={p.position}><td className="px-5 py-2.5">{tl(POSITION[p.position])}</td><td className="px-3 py-2.5 text-end">{p.n}</td><td className="px-3 py-2.5 text-end tabular-nums">{fmtDZD(p.gross)}</td><td className="px-3 py-2.5 text-end tabular-nums">{fmtDZD(p.charges)}</td><td className="px-5 py-2.5 text-end font-semibold tabular-nums">{fmtDZD(p.total)}</td></tr>)}
                <tr className="bg-forest-50 font-bold"><td className="px-5 py-3">Total</td><td className="px-3 py-3 text-end">{payroll.reduce((s, p) => s + p.n, 0)}</td><td className="px-3 py-3 text-end tabular-nums">{fmtDZD(payroll.reduce((s, p) => s + p.gross, 0))}</td><td className="px-3 py-3 text-end tabular-nums">{fmtDZD(payroll.reduce((s, p) => s + p.charges, 0))}</td><td className="px-5 py-3 text-end tabular-nums">{fmtDZD(payroll.reduce((s, p) => s + p.total, 0))}</td></tr>
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHeader title={L('Salaires versés (période)', 'الأجور المدفوعة (الفترة)')} />
            <ul className="space-y-2">
              {filteredExp('salaries').map((e) => <li key={e.id} className="flex justify-between gap-2 text-sm"><span className="text-slate-600">{fmtDate(e.date)}</span><span className="font-semibold tabular-nums">{fmtDZD(e.amount)}</span></li>)}
              {filteredExp('salaries').length === 0 && <li className="text-sm text-slate-500">—</li>}
            </ul>
            <Button size="sm" variant="secondary" className="mt-4 w-full" icon={Plus} onClick={() => { setEditingExp(undefined); setExpForm(true); }}>{L('Ajouter une dépense de personnel', 'إضافة مصروف للمستخدمين')}</Button>
          </Card>
        </div>
      )}
      {tab === 'invoices' && (
        <>
          <Toolbar>
            <SearchBar value={q} onChange={setQ} placeholder={L('N°, client…', 'الرقم، الزبون…')} />
            <FilterSelect value={invStatus} onChange={setInvStatus} allLabel={L('Tous statuts', 'كل الحالات')} options={enumOptions(INVOICE_STATUS, tl)} />
          </Toolbar>
          <DataTable rows={invoices.filter((i) => (!invStatus || i.status === invStatus) && (!q || `${i.number} ${i.client}`.toLowerCase().includes(q.toLowerCase())))} columns={invCols} rowKey={(i) => i.id} initialSort={{ key: 'issue', dir: 'desc' }} />
        </>
      )}
      <ExpenseForm open={expForm} onClose={() => setExpForm(false)} expense={editingExp} defaultCategory={tab === 'fuel' ? 'fuel' : tab === 'maintenance' ? 'maintenance' : tab === 'payroll' ? 'salaries' : undefined} />
      <InvoiceForm open={invForm} onClose={() => setInvForm(false)} invoice={editingInv} />
      <PaymentModal invoice={paying} onClose={() => setPaying(null)} />
      <InvoicePreview invoice={preview} onClose={() => setPreview(null)} />
    </>
  );
}
