import { useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Download, Printer, Truck, Users, Recycle, Wallet, Weight } from 'lucide-react';
import { Button, Card, CardHeader, DataTable, FilterSelect, KpiCard, PageHeader, Tabs, useFeedback, type Column } from '../../components/ui';
import { Bars, Donut, Lines, TrendArea } from '../../components/charts/Charts';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { EXPENSE_CATEGORY, VEHICLE_TYPE, WASTE_CATEGORY, WILAYAS } from '../../data/constants';
import { fmtCompactDZD, fmtDZD, fmtNumber, fmtTons, fullName, pct, todayYmd, ymdOffset } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { ExpenseCategory, WasteCategory } from '../../types';

type Period = 'daily' | 'weekly' | 'monthly';
type Section = 'collection' | 'vehicles' | 'employees' | 'recycling' | 'costs';

const pad = (n: number) => String(n).padStart(2, '0');
function bucketKey(d: Date, p: Period) {
  if (p === 'daily') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (p === 'monthly') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(m.getDate())}`;
}

export default function ReportsPage() {
  const { L, tl, locale } = useI18n();
  const { state } = useData();
  const lk = useLookups();
  const { toast } = useFeedback();
  const [period, setPeriod] = useState<Period>('weekly');
  const [from, setFrom] = useState(ymdOffset(-90));
  const [to, setTo] = useState(todayYmd());
  const [wilaya, setWilaya] = useState('');
  const [section, setSection] = useState<Section>('collection');

  const setPreset = (p: Period) => {
    setPeriod(p);
    setFrom(ymdOffset(p === 'daily' ? -14 : p === 'weekly' ? -90 : -180));
    setTo(todayYmd());
  };

  const inRange = (iso: string) => {
    const d = iso.slice(0, 10);
    return d >= from && d <= to;
  };
  const zoneOk = (zoneId?: string) => !wilaya || lk.zones.get(zoneId ?? '')?.wilaya === wilaya;

  const records = useMemo(() => state.wasteRecords.filter((w) => inRange(w.date) && zoneOk(w.zoneId)), [state.wasteRecords, from, to, wilaya]); // eslint-disable-line react-hooks/exhaustive-deps
  const ops = useMemo(() => state.operations.filter((o) => inRange(o.scheduledDate) && zoneOk(o.zoneId)), [state.operations, from, to, wilaya]); // eslint-disable-line react-hooks/exhaustive-deps
  const expenses = useMemo(() => state.expenses.filter((e) => inRange(e.date) && (!wilaya || !e.vehicleId || lk.vehicles.get(e.vehicleId)?.wilaya === wilaya)), [state.expenses, from, to, wilaya]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = (key: string) => {
    if (period === 'monthly') return new Date(key + '-01T00:00:00').toLocaleDateString(locale, { month: 'short', year: '2-digit' });
    const d = new Date(key + 'T00:00:00');
    return (period === 'weekly' ? L('Sem. ', 'أسبوع ') : '') + d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  };

  const series = useMemo(() => {
    const m = new Map<string, { key: string; total: number; recycled: number; ops: number; completed: number; cost: number; n: number }>();
    const get = (k: string) => m.get(k) ?? (m.set(k, { key: k, total: 0, recycled: 0, ops: 0, completed: 0, cost: 0, n: 0 }), m.get(k)!);
    records.forEach((w) => {
      const b = get(bucketKey(new Date(w.date), period));
      b.total += w.weightKg;
      b.n += 1;
      if (w.destination === 'recycling' || w.destination === 'composting') b.recycled += w.weightKg;
    });
    ops.forEach((o) => {
      const b = get(bucketKey(new Date(o.scheduledDate + 'T08:00:00'), period));
      b.ops += 1;
      if (o.status === 'completed') b.completed += 1;
    });
    expenses.forEach((e) => (get(bucketKey(new Date(e.date + 'T08:00:00'), period)).cost += e.amount));
    return [...m.values()].sort((a, b) => a.key.localeCompare(b.key)).map((b) => ({ ...b, label: label(b.key), tonnes: Number((b.total / 1000).toFixed(2)), recyclingRate: Number(pct(b.recycled, b.total).toFixed(1)), costPerTon: b.total ? Math.round(b.cost / (b.total / 1000)) : 0 }));
  }, [records, ops, expenses, period]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => {
    const total = records.reduce((s, w) => s + w.weightKg, 0);
    const rec = records.filter((w) => w.destination === 'recycling' || w.destination === 'composting').reduce((s, w) => s + w.weightKg, 0);
    const cost = expenses.reduce((s, e) => s + e.amount, 0);
    return { total, rec, cost, ops: ops.length, completed: ops.filter((o) => o.status === 'completed').length };
  }, [records, expenses, ops]);

  const vehiclePerf = useMemo(
    () =>
      state.vehicles
        .filter((v) => !wilaya || v.wilaya === wilaya)
        .map((v) => {
          const kg = records.filter((w) => w.vehicleId === v.id).reduce((s, w) => s + w.weightKg, 0);
          const vo = ops.filter((o) => o.vehicleId === v.id);
          const fuel = expenses.filter((e) => e.vehicleId === v.id && e.category === 'fuel').reduce((s, e) => s + e.amount, 0);
          const maint = expenses.filter((e) => e.vehicleId === v.id && e.category === 'maintenance').reduce((s, e) => s + e.amount, 0);
          return { id: v.id, code: v.code, registration: v.registration, type: tl(VEHICLE_TYPE[v.type]), kg, ops: vo.length, done: vo.filter((o) => o.status === 'completed').length, fuel, maint, costPerTon: kg ? Math.round((fuel + maint) / (kg / 1000)) : 0 };
        })
        .sort((a, b) => b.kg - a.kg),
    [state.vehicles, records, ops, expenses, wilaya, tl],
  );

  const teamPerf = useMemo(
    () =>
      state.teams
        .map((t) => {
          const kg = records.filter((w) => w.teamId === t.id).reduce((s, w) => s + w.weightKg, 0);
          const tOps = ops.filter((o) => o.teamId === t.id);
          const closed = tOps.filter((o) => ['completed', 'failed'].includes(o.status)).length;
          const members = [t.supervisorId, ...t.memberIds].map((id) => lk.employees.get(id ?? '')).filter(Boolean);
          const att = members.flatMap((m) => m!.attendance.filter((a) => a.date >= from && a.date <= to));
          return { id: t.id, name: t.name, supervisor: fullName(lk.employees.get(t.supervisorId ?? '')), members: members.length, kg, ops: tOps.length, success: closed ? Math.round((tOps.filter((o) => o.status === 'completed').length / closed) * 100) : 100, attendance: att.length ? Math.round((att.filter((a) => a.status === 'present' || a.status === 'late').length / att.length) * 100) : 100 };
        })
        .filter((t) => !wilaya || state.teams.find((x) => x.id === t.id)?.zoneIds.some((z) => lk.zones.get(z)?.wilaya === wilaya))
        .sort((a, b) => b.kg - a.kg),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.teams, records, ops, lk, wilaya, from, to],
  );

  const byCategory = (Object.keys(WASTE_CATEGORY) as WasteCategory[]).map((c) => ({ name: tl(WASTE_CATEGORY[c]), value: records.filter((w) => w.category === c).reduce((s, w) => s + w.weightKg, 0), color: WASTE_CATEGORY[c].color })).filter((x) => x.value > 0);
  const byExpense = (Object.keys(EXPENSE_CATEGORY) as ExpenseCategory[]).map((c) => ({ name: tl(EXPENSE_CATEGORY[c]), value: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0), color: EXPENSE_CATEGORY[c].color })).filter((x) => x.value > 0);
  const sortedRecycling = state.receptions.filter((r) => r.status === 'sorted' && inRange(r.sortedAt ?? r.date));
  const recoveredByMat = (['plastic', 'paper', 'cardboard', 'glass', 'metal', 'organic'] as WasteCategory[]).map((m) => ({ name: tl(WASTE_CATEGORY[m]), kg: Math.round(sortedRecycling.reduce((s, r) => s + (r.recovered ?? []).filter((x) => x.material === m).reduce((a, x) => a + x.kg, 0), 0)) }));
  const sales = state.movements.filter((m) => m.kind === 'sale' && inRange(m.date)).reduce((s, m) => s + (m.amount ?? 0), 0);

  type Row = (typeof series)[number];
  const periodCols: Column<Row>[] = [
    { key: 'label', header: L('Période', 'الفترة'), sortValue: (r) => r.key, render: (r) => <span className="font-medium">{r.label}</span> },
    { key: 'tonnes', header: L('Tonnage', 'الحمولة'), sortValue: (r) => r.total, render: (r) => <span className="tabular-nums">{fmtTons(r.total, 2)}</span> },
    { key: 'n', header: L('Pesées', 'الأوزان'), render: (r) => r.n },
    { key: 'ops', header: L('Opérations', 'العمليات'), render: (r) => `${r.completed} / ${r.ops}` },
    { key: 'rate', header: L('Valorisation', 'التثمين'), sortValue: (r) => r.recyclingRate, render: (r) => `${r.recyclingRate}%` },
    { key: 'cost', header: L('Coûts', 'التكاليف'), sortValue: (r) => r.cost, render: (r) => <span className="tabular-nums">{fmtDZD(r.cost)}</span> },
    { key: 'cpt', header: L('Coût / tonne', 'التكلفة / طن'), sortValue: (r) => r.costPerTon, render: (r) => <span className="tabular-nums">{fmtDZD(r.costPerTon)}</span> },
  ];
  type VRow = (typeof vehiclePerf)[number];
  const vehicleCols: Column<VRow>[] = [
    { key: 'code', header: L('Véhicule', 'المركبة'), sortValue: (r) => r.code, render: (r) => <span className="font-medium">{r.code} · <span dir="ltr">{r.registration}</span></span> },
    { key: 'type', header: L('Type', 'النوع'), hideOnMobile: true, render: (r) => r.type },
    { key: 'kg', header: L('Transporté', 'المنقول'), sortValue: (r) => r.kg, render: (r) => fmtTons(r.kg) },
    { key: 'ops', header: L('Opérations', 'العمليات'), sortValue: (r) => r.ops, render: (r) => `${r.done} / ${r.ops}` },
    { key: 'fuel', header: L('Carburant', 'الوقود'), sortValue: (r) => r.fuel, render: (r) => fmtDZD(r.fuel) },
    { key: 'maint', header: L('Maintenance', 'الصيانة'), sortValue: (r) => r.maint, render: (r) => fmtDZD(r.maint) },
    { key: 'cpt', header: L('Coût / t', 'التكلفة / طن'), sortValue: (r) => r.costPerTon, render: (r) => fmtDZD(r.costPerTon) },
  ];
  type TRow = (typeof teamPerf)[number];
  const teamCols: Column<TRow>[] = [
    { key: 'name', header: L('Équipe', 'الفرقة'), sortValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'sup', header: L('Chef d’équipe', 'رئيس الفرقة'), hideOnMobile: true, render: (r) => r.supervisor },
    { key: 'm', header: L('Effectif', 'التعداد'), render: (r) => r.members },
    { key: 'kg', header: L('Tonnage', 'الحمولة'), sortValue: (r) => r.kg, render: (r) => fmtTons(r.kg) },
    { key: 'ops', header: L('Opérations', 'العمليات'), sortValue: (r) => r.ops, render: (r) => r.ops },
    { key: 's', header: L('Réussite', 'النجاح'), sortValue: (r) => r.success, render: (r) => `${r.success}%` },
    { key: 'a', header: L('Présence', 'الحضور'), sortValue: (r) => r.attendance, render: (r) => `${r.attendance}%` },
  ];

  const doExport = () => {
    const name = `rapport_${section}_${period}_${from}_${to}`;
    if (section === 'collection' || section === 'costs')
      exportCsv(name, series, [{ header: 'Période', value: (r) => r.key }, { header: 'Tonnage (t)', value: (r) => r.tonnes.toString().replace('.', ',') }, { header: 'Pesées', value: (r) => r.n }, { header: 'Opérations', value: (r) => r.ops }, { header: 'Terminées', value: (r) => r.completed }, { header: 'Taux valorisation %', value: (r) => r.recyclingRate.toString().replace('.', ',') }, { header: 'Coûts DZD', value: (r) => r.cost }, { header: 'Coût/tonne DZD', value: (r) => r.costPerTon }]);
    else if (section === 'vehicles') exportCsv(name, vehiclePerf, [{ header: 'Code', value: (r) => r.code }, { header: 'Immatriculation', value: (r) => r.registration }, { header: 'Type', value: (r) => r.type }, { header: 'Transporté kg', value: (r) => r.kg }, { header: 'Opérations', value: (r) => r.ops }, { header: 'Terminées', value: (r) => r.done }, { header: 'Carburant DZD', value: (r) => r.fuel }, { header: 'Maintenance DZD', value: (r) => r.maint }, { header: 'Coût/t DZD', value: (r) => r.costPerTon }]);
    else if (section === 'employees') exportCsv(name, teamPerf, [{ header: 'Équipe', value: (r) => r.name }, { header: 'Chef', value: (r) => r.supervisor }, { header: 'Effectif', value: (r) => r.members }, { header: 'Tonnage kg', value: (r) => r.kg }, { header: 'Opérations', value: (r) => r.ops }, { header: 'Réussite %', value: (r) => r.success }, { header: 'Présence %', value: (r) => r.attendance }]);
    else exportCsv(name, recoveredByMat, [{ header: 'Matière', value: (r) => r.name }, { header: 'Récupéré kg', value: (r) => r.kg }]);
    toast('success', L('Rapport exporté en CSV', 'تم تصدير التقرير'), `${name}.csv`);
  };

  return (
    <>
      <PageHeader
        icon={BarChart3}
        title={L('Rapports & analyses', 'التقارير والتحليلات')}
        subtitle={L('Indicateurs consolidés, filtrables par période et par wilaya', 'مؤشرات موحدة قابلة للتصفية حسب الفترة والولاية')}
        actions={
          <>
            <Button variant="outline" icon={Printer} onClick={() => window.print()}>{L('Imprimer / PDF', 'طباعة / PDF')}</Button>
            <Button icon={Download} onClick={doExport}>{L('Exporter CSV', 'تصدير CSV')}</Button>
          </>
        }
      />
      <Card className="mb-4 !p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(['daily', 'weekly', 'monthly'] as Period[]).map((p) => (
              <button key={p} onClick={() => setPreset(p)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${period === p ? 'bg-forest-700 text-white shadow' : 'text-slate-600'}`}>
                {p === 'daily' ? L('Quotidien', 'يومي') : p === 'weekly' ? L('Hebdomadaire', 'أسبوعي') : L('Mensuel', 'شهري')}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <CalendarDays className="size-4 text-slate-400" />
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="input w-auto" />
            <span className="text-slate-400">→</span>
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="input w-auto" />
          </div>
          <FilterSelect value={wilaya} onChange={setWilaya} allLabel={L('Toutes wilayas', 'كل الولايات')} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} />
          <div className="ms-auto flex flex-wrap gap-1">
            {[{ l: L('7 j', '7 أيام'), d: -7 }, { l: L('30 j', '30 يوما'), d: -30 }, { l: L('90 j', '90 يوما'), d: -90 }, { l: L('6 mois', '6 أشهر'), d: -180 }].map((x) => (
              <Button key={x.d} size="xs" variant="ghost" onClick={() => { setFrom(ymdOffset(x.d)); setTo(todayYmd()); }}>{x.l}</Button>
            ))}
          </div>
        </div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Tonnage collecté', 'الحمولة المجمعة')} value={fmtTons(totals.total)} icon={Weight} hint={L(`${records.length} pesées`, `${records.length} وزن`)} />
        <KpiCard label={L('Taux de valorisation', 'نسبة التثمين')} value={`${pct(totals.rec, totals.total).toFixed(1)}%`} icon={Recycle} accent="teal" />
        <KpiCard label={L('Opérations terminées', 'العمليات المنجزة')} value={`${totals.completed} / ${totals.ops}`} icon={Truck} accent="blue" />
        <KpiCard label={L('Coûts opérationnels', 'التكاليف التشغيلية')} value={fmtCompactDZD(totals.cost)} icon={Wallet} accent="red" hint={totals.total ? L(`${fmtDZD(totals.cost / (totals.total / 1000))} / t`, `${fmtDZD(totals.cost / (totals.total / 1000))} / طن`) : undefined} />
      </div>
      <Tabs
        value={section}
        onChange={setSection}
        tabs={[
          { key: 'collection', label: L('Collecte', 'الجمع'), icon: Weight },
          { key: 'vehicles', label: L('Véhicules', 'المركبات'), icon: Truck },
          { key: 'employees', label: L('Équipes & personnel', 'الفرق والمستخدمون'), icon: Users },
          { key: 'recycling', label: L('Recyclage', 'الرسكلة'), icon: Recycle },
          { key: 'costs', label: L('Coûts opérationnels', 'التكاليف التشغيلية'), icon: Wallet },
        ]}
      />
      {section === 'collection' && (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2"><CardHeader title={L('Tonnage collecté par période', 'الحمولة حسب الفترة')} subtitle={L('Tonnes', 'أطنان')} /><TrendArea data={series} xKey="label" series={[{ key: 'tonnes', name: L('Tonnes', 'طن'), color: '#1b5538' }]} /></Card>
            <Card><CardHeader title={L('Répartition par catégorie', 'التوزيع حسب الصنف')} /><Donut data={byCategory} height={190} format={(v) => fmtTons(v)} /></Card>
          </div>
          <DataTable rows={series} columns={periodCols} rowKey={(r) => r.key} initialSort={{ key: 'label', dir: 'desc' }} />
        </div>
      )}
      {section === 'vehicles' && (
        <div className="space-y-4">
          <Card><CardHeader title={L('Tonnage transporté par véhicule', 'الحمولة المنقولة حسب المركبة')} subtitle={L('Top 12 — tonnes', 'أفضل 12 — أطنان')} /><Bars data={vehiclePerf.slice(0, 12).map((v) => ({ name: v.code, t: Number((v.kg / 1000).toFixed(1)) }))} xKey="name" series={[{ key: 't', name: L('Tonnes', 'طن'), color: '#0284c7' }]} height={260} /></Card>
          <DataTable rows={vehiclePerf} columns={vehicleCols} rowKey={(r) => r.id} initialSort={{ key: 'kg', dir: 'desc' }} />
        </div>
      )}
      {section === 'employees' && (
        <div className="space-y-4">
          <Card><CardHeader title={L('Performance des équipes', 'أداء الفرق')} subtitle={L('Taux de réussite et de présence (%)', 'نسبة النجاح والحضور (%)')} /><Bars data={teamPerf.map((t) => ({ name: t.name.replace('Équipe ', ''), success: t.success, attendance: t.attendance }))} xKey="name" series={[{ key: 'success', name: L('Réussite', 'النجاح'), color: '#1b5538' }, { key: 'attendance', name: L('Présence', 'الحضور'), color: '#7fcb3b' }]} height={260} format={(v) => `${v}%`} /></Card>
          <DataTable rows={teamPerf} columns={teamCols} rowKey={(r) => r.id} initialSort={{ key: 'kg', dir: 'desc' }} />
        </div>
      )}
      {section === 'recycling' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card><CardHeader title={L('Taux de valorisation par période', 'نسبة التثمين حسب الفترة')} subtitle="%" /><Lines data={series} xKey="label" series={[{ key: 'recyclingRate', name: L('Valorisation %', 'التثمين %'), color: '#0d9488' }]} format={(v) => `${v}%`} /></Card>
          <Card><CardHeader title={L('Matières récupérées au tri', 'المواد المسترجعة')} subtitle={L(`Ventes sur la période : ${fmtDZD(sales)}`, `المبيعات خلال الفترة: ${fmtDZD(sales)}`)} /><Bars data={recoveredByMat} xKey="name" series={[{ key: 'kg', name: 'kg', color: '#65a30d' }]} /></Card>
        </div>
      )}
      {section === 'costs' && (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2"><CardHeader title={L('Coûts et coût à la tonne', 'التكاليف والتكلفة لكل طن')} /><Bars data={series} xKey="label" series={[{ key: 'cost', name: L('Coûts (DZD)', 'التكاليف (دج)'), color: '#be123c' }]} format={(v) => fmtCompactDZD(v)} /></Card>
            <Card><CardHeader title={L('Répartition des dépenses', 'توزيع المصاريف')} /><Donut data={byExpense} height={190} format={(v) => fmtDZD(v)} /></Card>
          </div>
          <DataTable rows={series} columns={periodCols} rowKey={(r) => r.key} initialSort={{ key: 'label', dir: 'desc' }} />
        </div>
      )}
      <p className="mt-4 text-center text-xs text-slate-400">{L(`Rapport généré le ${new Date().toLocaleString(locale)} à partir des données de démonstration (${fmtNumber(state.wasteRecords.length)} pesées).`, `تم إنشاء التقرير من بيانات العرض.`)}</p>
    </>
  );
}
