import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Container as ContainerIcon, Download, Eye, List, Map as MapIcon, Pencil, Plus, QrCode, ScanLine, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge, Button, DataTable, FilterSelect, IconButton, KpiCard, PageHeader, ProgressBar, SearchBar, StatusBadge, Toolbar, useFeedback, type Column } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { CONTAINER_STATUS, CONTAINER_TYPE, WASTE_CATEGORY } from '../../data/constants';
import { fmtDateTime, fmtNumber } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { Container } from '../../types';
import { ContainerForm, QrModal } from './ContainerForms';

export default function ContainersPage() {
  const { L, tl } = useI18n();
  const { state, remove, log } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [zone, setZone] = useState('');
  const [status, setStatus] = useState('');
  const [fill, setFill] = useState('');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState<Container | undefined>();
  const [qr, setQr] = useState<Container | null>(null);
  const threshold = state.settings.fillAlertThreshold;

  const rows = state.containers.filter(
    (c) =>
      (!type || c.type === type) &&
      (!zone || c.zoneId === zone) &&
      (!status || c.status === status) &&
      (!fill || (fill === 'full' ? c.fillLevel >= threshold : fill === 'mid' ? c.fillLevel >= 50 && c.fillLevel < threshold : c.fillLevel < 50)) &&
      (!q || `${c.code} ${c.address}`.toLowerCase().includes(q.toLowerCase())),
  );

  const columns: Column<Container>[] = [
    { key: 'code', header: 'Code', sortValue: (c) => c.code, render: (c) => <span className="font-mono text-[13px] font-semibold">{c.code}</span> },
    { key: 'type', header: L('Type', 'النوع'), sortValue: (c) => c.type, render: (c) => <div><p className="text-sm">{tl(CONTAINER_TYPE[c.type])}</p><p className="text-xs text-slate-500">{tl(WASTE_CATEGORY[c.wasteCategory])}</p></div> },
    { key: 'loc', header: L('Emplacement', 'الموقع'), render: (c) => <div className="min-w-[12rem]"><p className="line-clamp-1 text-sm">{c.address}</p><p className="text-xs text-slate-500">{lk.zones.get(c.zoneId)?.code} · {lk.zones.get(c.zoneId)?.wilaya}</p></div> },
    { key: 'fill', header: L('Remplissage', 'الامتلاء'), sortValue: (c) => c.fillLevel, render: (c) => <div className="w-28"><ProgressBar value={c.fillLevel} showLabel /></div> },
    { key: 'last', header: L('Dernière collecte', 'آخر جمع'), hideOnMobile: true, sortValue: (c) => c.lastCollection ?? '', render: (c) => <span className="text-xs">{fmtDateTime(c.lastCollection)}</span> },
    { key: 'qr', header: 'QR', hideOnMobile: true, render: (c) => (c.qrGenerated ? <Badge tone="green">{L('Généré', 'مُنشأ')}</Badge> : <Badge>{L('À générer', 'للإنشاء')}</Badge>) },
    { key: 'status', header: L('État', 'الحالة'), sortValue: (c) => c.status, render: (c) => <StatusBadge map={CONTAINER_STATUS} value={c.status} /> },
    {
      key: 'a',
      header: '',
      render: (c) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <IconButton icon={QrCode} label="QR code" onClick={() => setQr(c)} />
          <IconButton icon={Eye} label={L('Détails', 'التفاصيل')} onClick={() => navigate(`/containers/${c.id}`)} />
          <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditing(c); setForm(true); }} />
          <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={async () => { if (await confirm({ title: L('Supprimer le conteneur ?', 'حذف الحاوية؟'), message: c.code, danger: true, confirmLabel: L('Supprimer', 'حذف') })) { remove('containers', c.id); log({ module: 'containers', action: 'delete', label: `Conteneur ${c.code} supprimé` }); toast('success', L('Conteneur supprimé', 'تم الحذف')); } }} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        icon={ContainerIcon}
        title={L('Conteneurs & QR codes', 'الحاويات ورموز QR')}
        subtitle={L('Parc de conteneurs, identification QR, localisation et historique de collecte', 'حظيرة الحاويات، التعريف بـ QR، الموقع وسجل الجمع')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv('conteneurs', rows, [{ header: 'Code', value: (c) => c.code }, { header: 'Type', value: (c) => CONTAINER_TYPE[c.type].fr }, { header: 'Flux', value: (c) => WASTE_CATEGORY[c.wasteCategory].fr }, { header: 'Adresse', value: (c) => c.address }, { header: 'Zone', value: (c) => lk.zones.get(c.zoneId)?.name }, { header: 'Latitude', value: (c) => c.lat }, { header: 'Longitude', value: (c) => c.lng }, { header: 'Remplissage %', value: (c) => c.fillLevel }, { header: 'État', value: (c) => CONTAINER_STATUS[c.status].fr }, { header: 'Dernière collecte', value: (c) => c.lastCollection ?? '' }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
            <Button variant="secondary" icon={ScanLine} onClick={() => navigate('/containers/scan')}>{L('Scanner un QR', 'مسح رمز QR')}</Button>
            <Button icon={Plus} onClick={() => { setEditing(undefined); setForm(true); }}>{L('Enregistrer un conteneur', 'تسجيل حاوية')}</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Conteneurs', 'الحاويات')} value={fmtNumber(state.containers.length)} icon={ContainerIcon} />
        <KpiCard label={L(`Pleins (≥ ${threshold}%)`, `ممتلئة (≥ ${threshold}%)`)} value={fmtNumber(state.containers.filter((c) => c.fillLevel >= threshold).length)} icon={AlertTriangle} accent="red" />
        <KpiCard label={L('En service', 'في الخدمة')} value={fmtNumber(state.containers.filter((c) => c.status === 'active').length)} icon={CheckCircle2} accent="teal" />
        <KpiCard label={L('QR générés', 'رموز QR المنشأة')} value={`${state.containers.filter((c) => c.qrGenerated).length} / ${state.containers.length}`} icon={QrCode} accent="violet" />
      </div>
      <Toolbar>
        <SearchBar value={q} onChange={setQ} placeholder={L('Code, adresse…', 'الرمز، العنوان…')} />
        <FilterSelect value={type} onChange={setType} allLabel={L('Tous types', 'كل الأنواع')} options={enumOptions(CONTAINER_TYPE, tl)} />
        <FilterSelect value={zone} onChange={setZone} allLabel={L('Toutes zones', 'كل المناطق')} options={opts.zones} />
        <FilterSelect value={status} onChange={setStatus} allLabel={L('Tous états', 'كل الحالات')} options={enumOptions(CONTAINER_STATUS, tl)} />
        <FilterSelect value={fill} onChange={setFill} allLabel={L('Tout remplissage', 'كل المستويات')} options={[{ value: 'full', label: L(`≥ ${threshold}%`, `≥ ${threshold}%`) }, { value: 'mid', label: `50–${threshold}%` }, { value: 'low', label: '< 50%' }]} />
        <div className="ms-auto inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button onClick={() => setView('list')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'list' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}><List className="size-3.5" /> {L('Liste', 'قائمة')}</button>
          <button onClick={() => setView('map')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'map' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}><MapIcon className="size-3.5" /> {L('Carte', 'خريطة')}</button>
        </div>
      </Toolbar>
      {view === 'list' ? <DataTable rows={rows} columns={columns} rowKey={(c) => c.id} onRowClick={(c) => navigate(`/containers/${c.id}`)} initialSort={{ key: 'fill', dir: 'desc' }} /> : <MapView height={560} containers={rows} fitTo={rows.map((c) => [c.lat, c.lng])} />}
      <ContainerForm open={form} onClose={() => setForm(false)} container={editing} onCreated={(c) => setQr(c)} />
      <QrModal container={qr} onClose={() => setQr(null)} />
    </>
  );
}
