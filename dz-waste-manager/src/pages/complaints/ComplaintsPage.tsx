import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Download, Eye, Image, List, Map as MapIcon, MessageSquareWarning, Plus, Timer, Inbox } from 'lucide-react';
import { Badge, Button, Card, CardHeader, DataTable, FilterSelect, IconButton, KpiCard, PageHeader, SearchBar, StatusBadge, Toolbar, useFeedback, type Column } from '../../components/ui';
import { Bars, Donut } from '../../components/charts/Charts';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { COMPLAINT_CATEGORY, COMPLAINT_CHANNEL, COMPLAINT_STATUS, PRIORITY } from '../../data/constants';
import { fmtDateTime, fmtNumber } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { Complaint, ComplaintCategory, ComplaintStatus } from '../../types';
import { ComplaintForm } from './ComplaintForm';

export default function ComplaintsPage() {
  const { L, tl } = useI18n();
  const { state } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [cat, setCat] = useState('');
  const [zone, setZone] = useState('');
  const [priority, setPriority] = useState('');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [form, setForm] = useState(false);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('new') === '1') {
      setForm(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const rows = state.complaints.filter(
    (c) => (!status || c.status === status) && (!cat || c.category === cat) && (!zone || c.zoneId === zone) && (!priority || c.priority === priority) && (!q || `${c.reference} ${c.citizenName} ${c.address} ${c.description}`.toLowerCase().includes(q.toLowerCase())),
  );

  const stats = useMemo(() => {
    const resolved = state.complaints.filter((c) => c.status === 'resolved' && c.resolvedAt);
    const avgH = resolved.length ? resolved.reduce((s, c) => s + (new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000, 0) / resolved.length : 0;
    const byCat = (Object.keys(COMPLAINT_CATEGORY) as ComplaintCategory[]).map((k) => ({ name: tl(COMPLAINT_CATEGORY[k]), n: state.complaints.filter((c) => c.category === k).length }));
    const colors: Record<ComplaintStatus, string> = { new: '#f59e0b', assigned: '#0284c7', in_progress: '#7c3aed', resolved: '#16a34a', rejected: '#94a3b8' };
    const byStatus = (Object.keys(COMPLAINT_STATUS) as ComplaintStatus[]).map((k) => ({ name: tl(COMPLAINT_STATUS[k]), value: state.complaints.filter((c) => c.status === k).length, color: colors[k] }));
    return { avgH, byCat, byStatus, open: state.complaints.filter((c) => !['resolved', 'rejected'].includes(c.status)).length, resolved: resolved.length };
  }, [state.complaints, tl]);

  const columns: Column<Complaint>[] = [
    { key: 'ref', header: L('Référence', 'المرجع'), sortValue: (c) => c.reference, render: (c) => <span className="inline-flex items-center gap-1 font-semibold">{c.reference}{c.photo && <Image className="size-3.5 text-slate-400" />}</span> },
    { key: 'date', header: L('Reçue le', 'تاريخ الاستلام'), sortValue: (c) => c.createdAt, render: (c) => <span className="text-xs whitespace-nowrap">{fmtDateTime(c.createdAt)}</span> },
    { key: 'cat', header: L('Objet', 'الموضوع'), render: (c) => <div className="min-w-[14rem]"><p className="font-medium">{tl(COMPLAINT_CATEGORY[c.category])}</p><p className="line-clamp-1 text-xs text-slate-500">{c.address}</p></div> },
    { key: 'citizen', header: L('Citoyen', 'المواطن'), hideOnMobile: true, render: (c) => <div><p className="text-sm">{c.citizenName}</p><p className="text-xs text-slate-500">{tl(COMPLAINT_CHANNEL[c.channel])}</p></div> },
    { key: 'team', header: L('Équipe', 'الفرقة'), hideOnMobile: true, render: (c) => lk.teams.get(c.teamId ?? '')?.name ?? <span className="text-slate-400">—</span> },
    { key: 'prio', header: L('Priorité', 'الأولوية'), sortValue: (c) => ['low', 'normal', 'high', 'urgent'].indexOf(c.priority), render: (c) => <StatusBadge map={PRIORITY} value={c.priority} dot={false} /> },
    { key: 'status', header: L('Statut', 'الحالة'), sortValue: (c) => c.status, render: (c) => <StatusBadge map={COMPLAINT_STATUS} value={c.status} /> },
    { key: 'a', header: '', render: (c) => <IconButton icon={Eye} label={L('Détails', 'التفاصيل')} onClick={() => navigate(`/complaints/${c.id}`)} /> },
  ];

  return (
    <>
      <PageHeader
        icon={MessageSquareWarning}
        title={L('Réclamations citoyennes', 'شكاوى المواطنين')}
        subtitle={L('Réception, affectation, suivi et résolution des signalements', 'الاستلام، الإسناد، المتابعة والحل')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv('reclamations', rows, [{ header: 'Référence', value: (c) => c.reference }, { header: 'Date', value: (c) => c.createdAt.slice(0, 16).replace('T', ' ') }, { header: 'Catégorie', value: (c) => COMPLAINT_CATEGORY[c.category].fr }, { header: 'Citoyen', value: (c) => c.citizenName }, { header: 'Téléphone', value: (c) => c.citizenPhone }, { header: 'Canal', value: (c) => COMPLAINT_CHANNEL[c.channel].fr }, { header: 'Adresse', value: (c) => c.address }, { header: 'Zone', value: (c) => lk.zones.get(c.zoneId)?.name }, { header: 'Équipe', value: (c) => lk.teams.get(c.teamId ?? '')?.name }, { header: 'Priorité', value: (c) => PRIORITY[c.priority].fr }, { header: 'Statut', value: (c) => COMPLAINT_STATUS[c.status].fr }, { header: 'Résolue le', value: (c) => c.resolvedAt?.slice(0, 10) ?? '' }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
            <Button icon={Plus} onClick={() => setForm(true)}>{L('Nouvelle réclamation', 'شكوى جديدة')}</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Nouvelles', 'جديدة')} value={fmtNumber(state.complaints.filter((c) => c.status === 'new').length)} icon={Inbox} accent="amber" />
        <KpiCard label={L('Ouvertes', 'مفتوحة')} value={fmtNumber(stats.open)} icon={Clock} accent="blue" />
        <KpiCard label={L('Résolues', 'محلولة')} value={fmtNumber(stats.resolved)} icon={CheckCircle2} accent="teal" hint={`${Math.round((stats.resolved / Math.max(1, state.complaints.length)) * 100)}%`} />
        <KpiCard label={L('Délai moyen de résolution', 'متوسط مدة الحل')} value={`${stats.avgH.toFixed(0)} h`} icon={Timer} accent="violet" />
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={L('Réclamations par catégorie', 'الشكاوى حسب الصنف')} />
          <Bars data={stats.byCat} xKey="name" horizontal series={[{ key: 'n', name: L('Réclamations', 'الشكاوى'), color: '#7c3aed' }]} height={230} />
        </Card>
        <Card>
          <CardHeader title={L('Répartition par statut', 'التوزيع حسب الحالة')} />
          <Donut data={stats.byStatus} height={200} centerValue={String(state.complaints.length)} centerLabel={L('au total', 'المجموع')} />
        </Card>
      </div>
      <Toolbar>
        <SearchBar value={q} onChange={setQ} placeholder={L('Référence, citoyen, adresse…', 'المرجع، المواطن، العنوان…')} />
        <FilterSelect value={status} onChange={setStatus} allLabel={L('Tous statuts', 'كل الحالات')} options={enumOptions(COMPLAINT_STATUS, tl)} />
        <FilterSelect value={cat} onChange={setCat} allLabel={L('Toutes catégories', 'كل الأصناف')} options={enumOptions(COMPLAINT_CATEGORY, tl)} />
        <FilterSelect value={zone} onChange={setZone} allLabel={L('Toutes zones', 'كل المناطق')} options={opts.zones} />
        <FilterSelect value={priority} onChange={setPriority} allLabel={L('Toutes priorités', 'كل الأولويات')} options={enumOptions(PRIORITY, tl)} />
        <div className="ms-auto inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button onClick={() => setView('list')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'list' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}><List className="size-3.5" /> {L('Liste', 'قائمة')}</button>
          <button onClick={() => setView('map')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'map' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}><MapIcon className="size-3.5" /> {L('Carte', 'خريطة')}</button>
        </div>
      </Toolbar>
      {view === 'list' ? <DataTable rows={rows} columns={columns} rowKey={(c) => c.id} onRowClick={(c) => navigate(`/complaints/${c.id}`)} initialSort={{ key: 'date', dir: 'desc' }} /> : <MapView height={540} complaints={rows} fitTo={rows.map((c) => [c.lat, c.lng])} />}
      {rows.length > 0 && view === 'list' && <p className="mt-2 text-xs text-slate-400"><Badge tone="gray">{L('Démo', 'عرض')}</Badge> {L('Les noms et numéros des citoyens sont fictifs.', 'أسماء وأرقام المواطنين وهمية.')}</p>}
      <ComplaintForm open={form} onClose={() => setForm(false)} onCreated={(c) => navigate(`/complaints/${c.id}`)} />
    </>
  );
}
