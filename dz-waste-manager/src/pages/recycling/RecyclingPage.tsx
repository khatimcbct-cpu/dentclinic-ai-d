import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boxes, Download, Factory, History, Pencil, Plus, Recycle, Scale, Shuffle, TrendingUp, MapPin, Phone, Coins } from 'lucide-react';
import { Badge, Button, Card, CardHeader, DataTable, FilterSelect, KpiCard, PageHeader, StatusBadge, Tabs, Toolbar, useFeedback, type Column, ProgressBar } from '../../components/ui';
import { Bars, Donut } from '../../components/charts/Charts';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { FACILITY_TYPE, RECEPTION_STATUS, RECYCLABLE, WASTE_CATEGORY } from '../../data/constants';
import { fmtDateTime, fmtDZD, fmtKg, fmtNumber, fmtTons, fmtWeight, pct } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { Facility, InventoryItem, InventoryMovement, Reception } from '../../types';
import { FacilityForm, ReceptionForm, SaleModal, SortModal, WeighModal } from './RecyclingForms';

type Tab = 'facilities' | 'receptions' | 'sorting' | 'inventory' | 'history' | 'performance';

export default function RecyclingPage() {
  const { L, tl } = useI18n();
  const { state } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const { toast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'receptions';
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const [facility, setFacility] = useState('');
  const [recStatus, setRecStatus] = useState('');
  const [facForm, setFacForm] = useState(false);
  const [editingFac, setEditingFac] = useState<Facility | undefined>();
  const [recForm, setRecForm] = useState(false);
  const [weighing, setWeighing] = useState<Reception | null>(null);
  const [sorting, setSorting] = useState<Reception | null>(null);
  const [selling, setSelling] = useState<InventoryItem | null>(null);

  const receptions = state.receptions.filter((r) => (!facility || r.facilityId === facility) && (!recStatus || r.status === recStatus));
  const sorted = state.receptions.filter((r) => r.status === 'sorted' && (!facility || r.facilityId === facility));
  const inventory = state.inventory.filter((i) => (!facility || i.facilityId === facility) && i.quantityKg > 0);
  const movements = state.movements.filter((m) => !facility || m.facilityId === facility);

  const perf = useMemo(() => {
    const input = sorted.reduce((s, r) => s + (r.netKg ?? 0), 0);
    const recovered = sorted.reduce((s, r) => s + (r.recovered ?? []).reduce((a, x) => a + x.kg, 0), 0);
    const sales = movements.filter((m) => m.kind === 'sale').reduce((s, m) => s + (m.amount ?? 0), 0);
    const stockValue = inventory.reduce((s, i) => s + i.quantityKg * i.pricePerKg, 0);
    const byMaterial = RECYCLABLE.map((m) => ({ name: tl(WASTE_CATEGORY[m]), value: sorted.reduce((s, r) => s + (r.recovered ?? []).filter((x) => x.material === m).reduce((a, x) => a + x.kg, 0), 0), color: WASTE_CATEGORY[m].color }));
    const byFacility = state.facilities.filter((f) => f.type !== 'cet').map((f) => {
      const rs = state.receptions.filter((r) => r.facilityId === f.id && r.status === 'sorted');
      const i = rs.reduce((s, r) => s + (r.netKg ?? 0), 0);
      const o = rs.reduce((s, r) => s + (r.recovered ?? []).reduce((a, x) => a + x.kg, 0), 0);
      return { name: f.name.replace(/^(Centre de tri|Unité de recyclage|Plateforme de compostage)\s*/, ''), entrant: Math.round(i / 100) / 10, recupere: Math.round(o / 100) / 10, rate: pct(o, i) };
    });
    return { input, recovered, sales, stockValue, byMaterial, byFacility };
  }, [sorted, movements, inventory, state.facilities, state.receptions, tl]);

  const recCols: Column<Reception>[] = [
    { key: 'ref', header: L('Réception', 'الاستلام'), sortValue: (r) => r.reference, render: (r) => <span className="font-semibold">{r.reference}</span> },
    { key: 'date', header: L('Date', 'التاريخ'), sortValue: (r) => r.date, render: (r) => <span className="text-xs whitespace-nowrap">{fmtDateTime(r.date)}</span> },
    { key: 'fac', header: L('Installation', 'المنشأة'), hideOnMobile: true, render: (r) => <span className="text-xs">{lk.facilities.get(r.facilityId)?.name}</span> },
    { key: 'cat', header: L('Catégorie', 'الصنف'), render: (r) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2.5 rounded-full" style={{ background: WASTE_CATEGORY[r.category].color }} />{tl(WASTE_CATEGORY[r.category])}</span> },
    { key: 'decl', header: L('Déclaré', 'المصرح'), hideOnMobile: true, sortValue: (r) => r.declaredKg, render: (r) => <span className="tabular-nums">{fmtKg(r.declaredKg)}</span> },
    { key: 'net', header: L('Net pesé', 'الصافي'), sortValue: (r) => r.netKg ?? 0, render: (r) => (r.netKg ? <span className="font-semibold tabular-nums">{fmtKg(r.netKg)}</span> : <span className="text-slate-400">—</span>) },
    { key: 'veh', header: L('Véhicule', 'المركبة'), hideOnMobile: true, render: (r) => <span dir="ltr" className="text-xs">{lk.vehicles.get(r.vehicleId ?? '')?.registration ?? L('Externe', 'خارجي')}</span> },
    { key: 'st', header: L('Statut', 'الحالة'), render: (r) => <StatusBadge map={RECEPTION_STATUS} value={r.status} /> },
    {
      key: 'a',
      header: '',
      render: (r) =>
        r.status === 'in_transit' ? <Button size="xs" variant="secondary" icon={Scale} onClick={() => setWeighing(r)}>{L('Peser', 'وزن')}</Button> : r.status === 'received' ? <Button size="xs" variant="secondary" icon={Shuffle} onClick={() => setSorting(r)}>{L('Trier', 'فرز')}</Button> : <Badge tone="green">✓</Badge>,
    },
  ];

  const sortCols: Column<Reception>[] = [
    { key: 'ref', header: L('Lot', 'الدفعة'), sortValue: (r) => r.reference, render: (r) => <span className="font-semibold">{r.reference}</span> },
    { key: 'date', header: L('Trié le', 'تاريخ الفرز'), sortValue: (r) => r.sortedAt ?? '', render: (r) => <span className="text-xs">{fmtDateTime(r.sortedAt)}</span> },
    { key: 'fac', header: L('Installation', 'المنشأة'), hideOnMobile: true, render: (r) => <span className="text-xs">{lk.facilities.get(r.facilityId)?.name}</span> },
    { key: 'in', header: L('Entrant', 'الداخل'), render: (r) => <span className="tabular-nums">{fmtKg(r.netKg ?? 0)}</span> },
    { key: 'out', header: L('Matières récupérées', 'المواد المسترجعة'), render: (r) => <div className="flex flex-wrap gap-1">{(r.recovered ?? []).map((x) => <span key={x.material} className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px]"><span className="size-2 rounded-full" style={{ background: WASTE_CATEGORY[x.material].color }} />{tl(WASTE_CATEGORY[x.material])} {fmtWeight(x.kg)}</span>)}</div> },
    { key: 'rate', header: L('Taux', 'النسبة'), sortValue: (r) => pct((r.recovered ?? []).reduce((s, x) => s + x.kg, 0), r.netKg ?? 0), render: (r) => <div className="w-24"><ProgressBar value={pct((r.recovered ?? []).reduce((s, x) => s + x.kg, 0), r.netKg ?? 0)} tone="forest" showLabel /></div> },
    { key: 'rej', header: L('Refus', 'المرفوض'), hideOnMobile: true, render: (r) => <span className="text-xs text-slate-500">{fmtKg(r.rejectsKg ?? 0)}</span> },
  ];

  const invCols: Column<InventoryItem>[] = [
    { key: 'mat', header: L('Matière', 'المادة'), sortValue: (i) => i.material, render: (i) => <span className="inline-flex items-center gap-2 font-medium"><span className="size-3 rounded-full" style={{ background: WASTE_CATEGORY[i.material].color }} />{tl(WASTE_CATEGORY[i.material])}</span> },
    { key: 'fac', header: L('Installation', 'المنشأة'), render: (i) => <span className="text-xs">{lk.facilities.get(i.facilityId)?.name}</span> },
    { key: 'qty', header: L('Stock', 'المخزون'), sortValue: (i) => i.quantityKg, render: (i) => <span className="font-semibold tabular-nums">{fmtWeight(i.quantityKg)}</span> },
    { key: 'price', header: L('Prix de reprise', 'سعر الاسترجاع'), hideOnMobile: true, render: (i) => <span className="tabular-nums">{i.pricePerKg} DZD/kg</span> },
    { key: 'val', header: L('Valeur estimée', 'القيمة المقدرة'), sortValue: (i) => i.quantityKg * i.pricePerKg, render: (i) => <span className="tabular-nums">{fmtDZD(i.quantityKg * i.pricePerKg)}</span> },
    { key: 'upd', header: L('Mis à jour', 'آخر تحديث'), hideOnMobile: true, render: (i) => <span className="text-xs text-slate-500">{fmtDateTime(i.updatedAt)}</span> },
    { key: 'a', header: '', render: (i) => <Button size="xs" variant="secondary" icon={Coins} onClick={() => setSelling(i)}>{L('Sortie / vente', 'إخراج / بيع')}</Button> },
  ];

  const movCols: Column<InventoryMovement>[] = [
    { key: 'date', header: L('Date', 'التاريخ'), sortValue: (m) => m.date, render: (m) => <span className="text-xs">{fmtDateTime(m.date)}</span> },
    { key: 'ref', header: L('Référence', 'المرجع'), render: (m) => <span className="font-semibold">{m.reference}</span> },
    { key: 'kind', header: L('Mouvement', 'الحركة'), render: (m) => <Badge tone={m.kind === 'sorting' ? 'green' : m.kind === 'sale' ? 'blue' : 'violet'}>{m.kind === 'sorting' ? L('Entrée (tri)', 'دخول (فرز)') : m.kind === 'sale' ? L('Vente', 'بيع') : m.kind === 'transfer' ? L('Transfert', 'تحويل') : L('Ajustement', 'تعديل')}</Badge> },
    { key: 'mat', header: L('Matière', 'المادة'), render: (m) => tl(WASTE_CATEGORY[m.material]) },
    { key: 'kg', header: L('Quantité', 'الكمية'), sortValue: (m) => m.kg, render: (m) => <span className={`font-semibold tabular-nums ${m.kg >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{m.kg >= 0 ? '+' : ''}{fmtKg(m.kg)}</span> },
    { key: 'fac', header: L('Installation', 'المنشأة'), hideOnMobile: true, render: (m) => <span className="text-xs">{lk.facilities.get(m.facilityId)?.name}</span> },
    { key: 'amt', header: L('Montant', 'المبلغ'), hideOnMobile: true, render: (m) => (m.amount ? <span className="tabular-nums">{fmtDZD(m.amount)}</span> : '—') },
    { key: 'buyer', header: L('Tiers', 'الطرف'), hideOnMobile: true, render: (m) => <span className="text-xs">{m.buyer ?? '—'}</span> },
  ];

  const counts = { in_transit: state.receptions.filter((r) => r.status === 'in_transit').length, received: state.receptions.filter((r) => r.status === 'received').length };

  return (
    <>
      <PageHeader
        icon={Recycle}
        title={L('Gestion du recyclage', 'تسيير الرسكلة')}
        subtitle={L('Réception, pesée, tri, inventaire des matières et performance de valorisation', 'الاستلام، الوزن، الفرز، مخزون المواد وأداء التثمين')}
        actions={
          <>
            {tab === 'facilities' && <Button icon={Plus} onClick={() => { setEditingFac(undefined); setFacForm(true); }}>{L('Nouvelle installation', 'منشأة جديدة')}</Button>}
            {tab === 'receptions' && <Button icon={Plus} onClick={() => setRecForm(true)}>{L('Nouvelle réception', 'استلام جديد')}</Button>}
            {tab === 'inventory' && <Button variant="outline" icon={Download} onClick={() => { exportCsv('inventaire', inventory, [{ header: 'Matière', value: (i) => WASTE_CATEGORY[i.material].fr }, { header: 'Installation', value: (i) => lk.facilities.get(i.facilityId)?.name }, { header: 'Stock (kg)', value: (i) => i.quantityKg }, { header: 'Prix DZD/kg', value: (i) => i.pricePerKg }, { header: 'Valeur DZD', value: (i) => i.quantityKg * i.pricePerKg }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>}
            {tab === 'history' && <Button variant="outline" icon={Download} onClick={() => { exportCsv('mouvements_stock', movements, [{ header: 'Date', value: (m) => m.date.slice(0, 10) }, { header: 'Référence', value: (m) => m.reference }, { header: 'Type', value: (m) => m.kind }, { header: 'Matière', value: (m) => WASTE_CATEGORY[m.material].fr }, { header: 'Kg', value: (m) => m.kg }, { header: 'Montant DZD', value: (m) => m.amount ?? '' }, { header: 'Tiers', value: (m) => m.buyer ?? '' }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Tonnage trié', 'الحمولة المفرزة')} value={fmtTons(perf.input)} icon={Scale} />
        <KpiCard label={L('Matières récupérées', 'المواد المسترجعة')} value={fmtTons(perf.recovered)} icon={Recycle} accent="teal" hint={`${pct(perf.recovered, perf.input).toFixed(1)}% ${L('de récupération', 'استرجاع')}`} />
        <KpiCard label={L('Valeur du stock', 'قيمة المخزون')} value={fmtDZD(perf.stockValue)} icon={Boxes} accent="violet" />
        <KpiCard label={L('Ventes de matières', 'مبيعات المواد')} value={fmtDZD(perf.sales)} icon={TrendingUp} accent="blue" />
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'receptions', label: L('Réceptions & pesées', 'الاستلام والوزن'), icon: Scale, count: counts.in_transit + counts.received },
          { key: 'sorting', label: L('Opérations de tri', 'عمليات الفرز'), icon: Shuffle },
          { key: 'inventory', label: L('Inventaire', 'المخزون'), icon: Boxes },
          { key: 'history', label: L('Historique', 'السجل'), icon: History },
          { key: 'performance', label: L('Performance', 'الأداء'), icon: TrendingUp },
          { key: 'facilities', label: L('Installations', 'المنشآت'), icon: Factory, count: state.facilities.length },
        ]}
      />
      {tab !== 'facilities' && tab !== 'performance' && (
        <Toolbar>
          <FilterSelect value={facility} onChange={setFacility} allLabel={L('Toutes installations', 'كل المنشآت')} options={opts.facilities} />
          {tab === 'receptions' && <FilterSelect value={recStatus} onChange={setRecStatus} allLabel={L('Tous statuts', 'كل الحالات')} options={enumOptions(RECEPTION_STATUS, tl)} />}
          {tab === 'receptions' && <p className="text-xs text-slate-500">{L('Circuit : en transit → pesée → tri → inventaire', 'المسار: في الطريق ← الوزن ← الفرز ← المخزون')}</p>}
        </Toolbar>
      )}
      {tab === 'receptions' && <DataTable rows={receptions} columns={recCols} rowKey={(r) => r.id} initialSort={{ key: 'date', dir: 'desc' }} />}
      {tab === 'sorting' && <DataTable rows={sorted} columns={sortCols} rowKey={(r) => r.id} initialSort={{ key: 'date', dir: 'desc' }} />}
      {tab === 'inventory' && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {RECYCLABLE.map((m) => {
              const q = inventory.filter((i) => i.material === m).reduce((s, i) => s + i.quantityKg, 0);
              return (
                <div key={m} className="card p-3">
                  <p className="flex items-center gap-1.5 text-xs text-slate-500"><span className="size-2.5 rounded-full" style={{ background: WASTE_CATEGORY[m].color }} />{tl(WASTE_CATEGORY[m])}</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">{fmtWeight(q)}</p>
                </div>
              );
            })}
          </div>
          <DataTable rows={inventory} columns={invCols} rowKey={(i) => i.id} initialSort={{ key: 'qty', dir: 'desc' }} emptyTitle={L('Inventaire vide', 'المخزون فارغ')} />
        </>
      )}
      {tab === 'history' && <DataTable rows={movements} columns={movCols} rowKey={(m) => m.id} initialSort={{ key: 'date', dir: 'desc' }} />}
      {tab === 'performance' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title={L('Entrant vs récupéré par installation', 'الداخل مقابل المسترجع حسب المنشأة')} subtitle={L('Tonnes', 'أطنان')} />
            <Bars data={perf.byFacility} xKey="name" series={[{ key: 'entrant', name: L('Entrant (t)', 'الداخل (طن)'), color: '#94a3b8' }, { key: 'recupere', name: L('Récupéré (t)', 'المسترجع (طن)'), color: '#1b5538' }]} height={280} />
          </Card>
          <Card>
            <CardHeader title={L('Matières récupérées', 'المواد المسترجعة')} subtitle={L('Répartition par matière', 'التوزيع حسب المادة')} />
            <Donut data={perf.byMaterial} height={220} centerValue={fmtTons(perf.recovered, 0)} centerLabel={L('récupérées', 'مسترجعة')} format={(v) => fmtWeight(v)} />
          </Card>
          <Card className="xl:col-span-2">
            <CardHeader title={L('Taux de récupération par installation', 'نسبة الاسترجاع حسب المنشأة')} />
            <div className="space-y-3">
              {perf.byFacility.map((f) => (
                <div key={f.name}>
                  <div className="mb-1 flex justify-between text-sm"><span>{f.name}</span><b>{f.rate.toFixed(1)}%</b></div>
                  <ProgressBar value={f.rate} tone="forest" />
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
      {tab === 'facilities' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
          <div className="grid gap-4 md:grid-cols-2">
            {state.facilities.map((f) => {
              const stock = state.inventory.filter((i) => i.facilityId === f.id).reduce((s, i) => s + i.quantityKg, 0);
              const recs = state.receptions.filter((r) => r.facilityId === f.id).length;
              return (
                <Card key={f.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <StatusBadge map={FACILITY_TYPE} value={f.type} dot={false} />
                      <h3 className="mt-2 font-semibold text-slate-900">{f.name}</h3>
                    </div>
                    <Button size="xs" variant="ghost" icon={Pencil} onClick={() => { setEditingFac(f); setFacForm(true); }} />
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5"><MapPin className="size-3.5" />{f.address}, {f.wilaya}</p>
                    <p className="flex items-center gap-1.5"><Phone className="size-3.5" /><span dir="ltr">{f.phone}</span> · {f.manager}</p>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded bg-slate-50 p-1.5"><p className="font-bold">{fmtNumber(f.capacityTonsPerDay)} t/j</p><p className="text-slate-500">{L('capacité', 'السعة')}</p></div>
                    <div className="rounded bg-slate-50 p-1.5"><p className="font-bold">{recs}</p><p className="text-slate-500">{L('réceptions', 'استلامات')}</p></div>
                    <div className="rounded bg-slate-50 p-1.5"><p className="font-bold">{fmtWeight(stock)}</p><p className="text-slate-500">{L('stock', 'مخزون')}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">{f.acceptedCategories.map((c) => <Badge key={c} tone="gray">{tl(WASTE_CATEGORY[c])}</Badge>)}</div>
                  {!f.active && <Badge tone="red" className="mt-2">{L('Inactive', 'غير نشطة')}</Badge>}
                </Card>
              );
            })}
          </div>
          <MapView height={520} facilities={state.facilities} fitTo={state.facilities.map((f) => [f.lat, f.lng])} />
        </div>
      )}
      <FacilityForm open={facForm} onClose={() => setFacForm(false)} facility={editingFac} />
      <ReceptionForm open={recForm} onClose={() => setRecForm(false)} />
      <WeighModal reception={weighing} onClose={() => setWeighing(null)} />
      <SortModal reception={sorting} onClose={() => setSorting(null)} />
      <SaleModal item={selling} onClose={() => setSelling(null)} />
    </>
  );
}
