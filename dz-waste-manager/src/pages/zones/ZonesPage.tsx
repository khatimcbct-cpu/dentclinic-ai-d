import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, List, Map as MapIcon, MapPinned, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, DataTable, FilterSelect, IconButton, PageHeader, ProgressBar, SearchBar, Toolbar, useFeedback, type Column, Badge, KpiCard } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions } from '../../lib/options';
import { FREQUENCY, WILAYAS } from '../../data/constants';
import { fmtNumber } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { Zone } from '../../types';
import { ZoneForm } from './ZoneForm';
import { Container, Users, Gauge } from 'lucide-react';

export default function ZonesPage() {
  const { L, tl } = useI18n();
  const { state, mutate, log } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const [q, setQ] = useState('');
  const [wilaya, setWilaya] = useState('');
  const [freq, setFreq] = useState('');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState<Zone | undefined>();

  const containerCount = useMemo(() => {
    const m = new Map<string, number>();
    state.containers.forEach((c) => m.set(c.zoneId, (m.get(c.zoneId) ?? 0) + 1));
    return m;
  }, [state.containers]);

  const rows = state.zones.filter((z) => (!wilaya || z.wilaya === wilaya) && (!freq || z.frequency === freq) && (!q || `${z.code} ${z.name} ${z.commune}`.toLowerCase().includes(q.toLowerCase())));

  const del = async (z: Zone) => {
    const used = state.operations.some((o) => o.zoneId === z.id && ['pending', 'assigned', 'in_progress'].includes(o.status));
    if (used) return toast('error', L('Suppression impossible', 'تعذر الحذف'), L('Des opérations actives sont liées à cette zone.', 'توجد عمليات نشطة مرتبطة بهذه المنطقة.'));
    if (await confirm({ title: L('Supprimer la zone ?', 'حذف المنطقة؟'), message: L(`${z.code} — ${z.name}. Les conteneurs associés seront détachés.`, `${z.code} — ${z.name}.`), danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      mutate((s) => ({ ...s, zones: s.zones.filter((x) => x.id !== z.id), teams: s.teams.map((t) => ({ ...t, zoneIds: t.zoneIds.filter((id) => id !== z.id) })) }));
      log({ module: 'zones', action: 'delete', label: `Zone ${z.code} supprimée` });
      toast('success', L('Zone supprimée', 'تم حذف المنطقة'), z.code);
    }
  };

  const columns: Column<Zone>[] = [
    { key: 'code', header: 'Code', sortValue: (z) => z.code, render: (z) => <span className="font-semibold">{z.code}</span> },
    { key: 'name', header: L('Zone', 'المنطقة'), sortValue: (z) => z.name, render: (z) => <div><p className="font-medium text-slate-900">{z.name}</p><p className="text-xs text-slate-500">{z.commune} · {z.wilaya}</p></div> },
    { key: 'pop', header: L('Population', 'السكان'), hideOnMobile: true, sortValue: (z) => z.population, render: (z) => <span className="tabular-nums">{fmtNumber(z.population)}</span> },
    { key: 'freq', header: L('Fréquence', 'التواتر'), hideOnMobile: true, render: (z) => tl(FREQUENCY[z.frequency]) },
    { key: 'teams', header: L('Équipes', 'الفرق'), hideOnMobile: true, render: (z) => <div className="flex flex-wrap gap-1">{z.teamIds.map((t) => <Badge key={t} tone="green">{lk.teams.get(t)?.name.replace('Équipe ', '')}</Badge>)}{z.teamIds.length === 0 && <span className="text-slate-400">—</span>}</div> },
    { key: 'containers', header: L('Conteneurs', 'الحاويات'), sortValue: (z) => containerCount.get(z.id) ?? 0, render: (z) => <span className="tabular-nums">{containerCount.get(z.id) ?? 0}</span> },
    { key: 'perf', header: L('Performance', 'الأداء'), sortValue: (z) => z.performance, render: (z) => <div className="w-28"><ProgressBar value={z.performance} tone="forest" showLabel /></div> },
    {
      key: 'a',
      header: '',
      render: (z) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <IconButton icon={Eye} label={L('Détails', 'التفاصيل')} onClick={() => navigate(`/zones/${z.id}`)} />
          <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditing(z); setForm(true); }} />
          <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={() => del(z)} />
        </div>
      ),
    },
  ];

  const avgPerf = rows.length ? rows.reduce((s, z) => s + z.performance, 0) / rows.length : 0;

  return (
    <>
      <PageHeader
        icon={MapPinned}
        title={L('Zones de collecte', 'مناطق الجمع')}
        subtitle={L('Découpage territorial, affectation des équipes et performance par zone', 'التقسيم الإقليمي، تخصيص الفرق والأداء حسب المنطقة')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv('zones', rows, [{ header: 'Code', value: (z) => z.code }, { header: 'Nom', value: (z) => z.name }, { header: 'Commune', value: (z) => z.commune }, { header: 'Wilaya', value: (z) => z.wilaya }, { header: 'Population', value: (z) => z.population }, { header: 'Fréquence', value: (z) => FREQUENCY[z.frequency].fr }, { header: 'Conteneurs', value: (z) => containerCount.get(z.id) ?? 0 }, { header: 'Performance %', value: (z) => z.performance }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
            <Button icon={Plus} onClick={() => { setEditing(undefined); setForm(true); }}>{L('Nouvelle zone', 'منطقة جديدة')}</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Zones', 'المناطق')} value={fmtNumber(rows.length)} icon={MapPinned} />
        <KpiCard label={L('Population desservie', 'السكان المخدومون')} value={fmtNumber(rows.reduce((s, z) => s + z.population, 0))} icon={Users} accent="blue" />
        <KpiCard label={L('Conteneurs', 'الحاويات')} value={fmtNumber(rows.reduce((s, z) => s + (containerCount.get(z.id) ?? 0), 0))} icon={Container} accent="teal" />
        <KpiCard label={L('Performance moyenne', 'متوسط الأداء')} value={`${avgPerf.toFixed(1)}%`} icon={Gauge} accent="violet" />
      </div>
      <Toolbar>
        <SearchBar value={q} onChange={setQ} />
        <FilterSelect value={wilaya} onChange={setWilaya} allLabel={L('Toutes wilayas', 'كل الولايات')} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} />
        <FilterSelect value={freq} onChange={setFreq} allLabel={L('Toutes fréquences', 'كل التواترات')} options={enumOptions(FREQUENCY, tl)} />
        <div className="ms-auto inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button onClick={() => setView('list')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'list' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}><List className="size-3.5" /> {L('Liste', 'قائمة')}</button>
          <button onClick={() => setView('map')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'map' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}><MapIcon className="size-3.5" /> {L('Carte', 'خريطة')}</button>
        </div>
      </Toolbar>
      {view === 'list' ? (
        <DataTable rows={rows} columns={columns} rowKey={(z) => z.id} onRowClick={(z) => navigate(`/zones/${z.id}`)} initialSort={{ key: 'code', dir: 'asc' }} />
      ) : (
        <MapView height={560} zones={rows} zoneColors={Object.fromEntries(rows.map((z) => [z.id, lk.teams.get(z.teamIds[0])?.color ?? '#16442e']))} fitTo={rows.map((z) => [z.lat, z.lng])} />
      )}
      <ZoneForm open={form} onClose={() => setForm(false)} zone={editing} />
    </>
  );
}
