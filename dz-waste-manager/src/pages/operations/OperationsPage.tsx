import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ClipboardList, Download, Eye, KanbanSquare, List, Pencil, Plus, Trash2, UserPlus, Play, CheckCircle2, CalendarDays } from 'lucide-react';
import { Button, DataTable, FilterSelect, IconButton, PageHeader, SearchBar, StatusBadge, Toolbar, useFeedback, type Column, Badge } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { COLLECTION_TYPE, OPERATION_STATUS, PRIORITY } from '../../data/constants';
import { fmtDate, fmtKg, fullName } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import { useWorkflows } from '../../lib/workflows';
import type { Operation, OperationStatus } from '../../types';
import { OperationForm } from './OperationForm';
import { AssignModal, CompleteModal } from './OperationActions';

export default function OperationsPage() {
  const { L, tl } = useI18n();
  const { state, remove, log } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const { opSetStatus } = useWorkflows();
  const [params, setParams] = useSearchParams();

  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [type, setType] = useState('');
  const [zone, setZone] = useState(params.get('zone') ?? '');
  const [team, setTeam] = useState(params.get('team') ?? '');
  const [priority, setPriority] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [view, setView] = useState<'list' | 'kanban'>('list');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Operation | undefined>();
  const [assigning, setAssigning] = useState<Operation | null>(null);
  const [completing, setCompleting] = useState<Operation | null>(null);

  useEffect(() => {
    if (params.get('new') === '1') {
      setEditing(undefined);
      setFormOpen(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return state.operations.filter((o) => {
      if (status === 'pending' ? !(o.status === 'pending' || o.status === 'assigned') : status && o.status !== status) return false;
      if (type && o.type !== type) return false;
      if (zone && o.zoneId !== zone) return false;
      if (team && o.teamId !== team) return false;
      if (priority && o.priority !== priority) return false;
      if (from && o.scheduledDate < from) return false;
      if (to && o.scheduledDate > to) return false;
      if (s) {
        const z = lk.zones.get(o.zoneId);
        const hay = `${o.reference} ${o.title} ${z?.commune} ${lk.teams.get(o.teamId ?? '')?.name ?? ''}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [state.operations, q, status, type, zone, team, priority, from, to, lk]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    state.operations.forEach((o) => (c[o.status] = (c[o.status] ?? 0) + 1));
    return c;
  }, [state.operations]);

  const del = async (o: Operation) => {
    if (await confirm({ title: L('Supprimer l’opération ?', 'حذف العملية؟'), message: L(`L’opération ${o.reference} sera définitivement supprimée.`, `سيتم حذف العملية ${o.reference} نهائيا.`), danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      remove('operations', o.id);
      log({ module: 'operations', action: 'delete', label: `${o.reference} — supprimée` });
      toast('success', L('Opération supprimée', 'تم حذف العملية'), o.reference);
    }
  };

  const nextAction = (o: Operation) => {
    if (o.status === 'pending') return { label: L('Assigner', 'إسناد'), icon: UserPlus, run: () => setAssigning(o) };
    if (o.status === 'assigned') return { label: L('Démarrer', 'بدء'), icon: Play, run: () => { opSetStatus(o.id, 'in_progress'); toast('info', L('Tournée démarrée', 'بدأت الجولة'), o.reference); } };
    if (o.status === 'in_progress') return { label: L('Terminer', 'إنهاء'), icon: CheckCircle2, run: () => setCompleting(o) };
    return null;
  };

  const columns: Column<Operation>[] = [
    { key: 'reference', header: L('Référence', 'المرجع'), sortValue: (o) => o.reference, render: (o) => <span className="font-semibold whitespace-nowrap text-slate-900">{o.reference}</span> },
    {
      key: 'title',
      header: L('Opération', 'العملية'),
      sortValue: (o) => o.title,
      render: (o) => (
        <div className="min-w-[14rem]">
          <p className="line-clamp-1 font-medium text-slate-800">{o.title}</p>
          <p className="text-xs text-slate-500">{tl(COLLECTION_TYPE[o.type])} · {lk.zones.get(o.zoneId)?.code}</p>
        </div>
      ),
    },
    { key: 'date', header: L('Planifiée', 'مبرمجة'), sortValue: (o) => o.scheduledDate + o.scheduledTime, render: (o) => <span className="whitespace-nowrap">{fmtDate(o.scheduledDate)} <span className="text-slate-400">{o.scheduledTime}</span></span> },
    {
      key: 'team',
      header: L('Équipe / véhicule', 'الفرقة / المركبة'),
      hideOnMobile: true,
      render: (o) =>
        o.teamId ? (
          <div className="whitespace-nowrap">
            <p className="text-sm">{lk.teams.get(o.teamId)?.name}</p>
            <p className="text-xs text-slate-500">{lk.vehicles.get(o.vehicleId ?? '')?.registration ?? '—'} · {fullName(lk.employees.get(o.driverId ?? ''))}</p>
          </div>
        ) : (
          <Badge tone="amber">{L('Non assignée', 'غير مسندة')}</Badge>
        ),
    },
    { key: 'kg', header: L('Quantité', 'الكمية'), hideOnMobile: true, sortValue: (o) => o.collectedKg ?? o.estimatedKg, render: (o) => <span className="whitespace-nowrap tabular-nums">{o.collectedKg ? fmtKg(o.collectedKg) : <span className="text-slate-400">~{fmtKg(o.estimatedKg)}</span>}</span> },
    { key: 'priority', header: L('Priorité', 'الأولوية'), hideOnMobile: true, sortValue: (o) => ['low', 'normal', 'high', 'urgent'].indexOf(o.priority), render: (o) => <StatusBadge map={PRIORITY} value={o.priority} dot={false} /> },
    { key: 'status', header: L('Statut', 'الحالة'), sortValue: (o) => o.status, render: (o) => <StatusBadge map={OPERATION_STATUS} value={o.status} /> },
    {
      key: 'actions',
      header: '',
      className: 'text-end',
      render: (o) => {
        const na = nextAction(o);
        return (
          <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
            {na && (
              <Button size="xs" variant="secondary" icon={na.icon} onClick={na.run}>
                {na.label}
              </Button>
            )}
            <IconButton icon={Eye} label={L('Détails', 'التفاصيل')} onClick={() => navigate(`/operations/${o.id}`)} />
            <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditing(o); setFormOpen(true); }} />
            <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={() => del(o)} />
          </div>
        );
      },
    },
  ];

  const doExport = () => {
    exportCsv(`operations_${new Date().toISOString().slice(0, 10)}`, rows, [
      { header: 'Référence', value: (o) => o.reference },
      { header: 'Intitulé', value: (o) => o.title },
      { header: 'Type', value: (o) => COLLECTION_TYPE[o.type].fr },
      { header: 'Zone', value: (o) => lk.zones.get(o.zoneId)?.name },
      { header: 'Wilaya', value: (o) => lk.zones.get(o.zoneId)?.wilaya },
      { header: 'Date', value: (o) => o.scheduledDate },
      { header: 'Heure', value: (o) => o.scheduledTime },
      { header: 'Équipe', value: (o) => lk.teams.get(o.teamId ?? '')?.name },
      { header: 'Véhicule', value: (o) => lk.vehicles.get(o.vehicleId ?? '')?.registration },
      { header: 'Chauffeur', value: (o) => (o.driverId ? fullName(lk.employees.get(o.driverId)) : '') },
      { header: 'Priorité', value: (o) => PRIORITY[o.priority].fr },
      { header: 'Statut', value: (o) => OPERATION_STATUS[o.status].fr },
      { header: 'Estimé (kg)', value: (o) => o.estimatedKg },
      { header: 'Collecté (kg)', value: (o) => o.collectedKg ?? '' },
    ]);
    toast('success', L('Export CSV généré', 'تم إنشاء ملف CSV'), L(`${rows.length} opérations exportées`, `تم تصدير ${rows.length} عملية`));
  };

  const statusKeys = Object.keys(OPERATION_STATUS) as OperationStatus[];
  const hasFilters = q || status || type || zone || team || priority || from || to;

  return (
    <>
      <PageHeader
        icon={ClipboardList}
        title={L('Gestion des opérations', 'تسيير العمليات')}
        subtitle={L('Planifiez, assignez et suivez les opérations de collecte', 'خطط، أسند وتابع عمليات الجمع')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={doExport}>
              CSV
            </Button>
            <Button icon={Plus} onClick={() => { setEditing(undefined); setFormOpen(true); }}>
              {L('Nouvelle opération', 'عملية جديدة')}
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {statusKeys.map((s) => (
          <button key={s} onClick={() => setStatus(status === s ? '' : s)} className={`card px-3 py-2.5 text-start transition ${status === s ? 'border-forest-500 ring-2 ring-forest-500/15' : 'hover:border-slate-300'}`}>
            <StatusBadge map={OPERATION_STATUS} value={s} />
            <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">{counts[s] ?? 0}</p>
          </button>
        ))}
      </div>

      <Toolbar>
        <SearchBar value={q} onChange={setQ} placeholder={L('Référence, intitulé, commune…', 'المرجع، العنوان، البلدية…')} />
        <FilterSelect value={status} onChange={setStatus} allLabel={L('Tous statuts', 'كل الحالات')} options={enumOptions(OPERATION_STATUS, tl)} />
        <FilterSelect value={type} onChange={setType} allLabel={L('Tous types', 'كل الأنواع')} options={enumOptions(COLLECTION_TYPE, tl)} />
        <FilterSelect value={zone} onChange={setZone} allLabel={L('Toutes zones', 'كل المناطق')} options={opts.zones} />
        <FilterSelect value={team} onChange={setTeam} allLabel={L('Toutes équipes', 'كل الفرق')} options={opts.teams} />
        <FilterSelect value={priority} onChange={setPriority} allLabel={L('Toutes priorités', 'كل الأولويات')} options={enumOptions(PRIORITY, tl)} />
        <div className="flex items-center gap-1.5">
          <CalendarDays className="size-4 text-slate-400" />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input w-auto" title={L('Du', 'من')} />
          <span className="text-slate-400">→</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input w-auto" title={L('Au', 'إلى')} />
        </div>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={() => { setQ(''); setStatus(''); setType(''); setZone(''); setTeam(''); setPriority(''); setFrom(''); setTo(''); }}>
            {L('Réinitialiser', 'إعادة تعيين')}
          </Button>
        )}
        <div className="ms-auto inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button onClick={() => setView('list')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'list' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}>
            <List className="size-3.5" /> {L('Liste', 'قائمة')}
          </button>
          <button onClick={() => setView('kanban')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === 'kanban' ? 'bg-forest-700 text-white' : 'text-slate-600'}`}>
            <KanbanSquare className="size-3.5" /> Kanban
          </button>
        </div>
      </Toolbar>

      {view === 'list' ? (
        <DataTable
          rows={rows}
          columns={columns}
          rowKey={(o) => o.id}
          onRowClick={(o) => navigate(`/operations/${o.id}`)}
          initialSort={{ key: 'date', dir: 'desc' }}
          emptyTitle={L('Aucune opération trouvée', 'لم يتم العثور على أي عملية')}
          emptyAction={<Button icon={Plus} size="sm" onClick={() => { setEditing(undefined); setFormOpen(true); }}>{L('Créer une opération', 'إنشاء عملية')}</Button>}
        />
      ) : (
        <div className="scroll-thin grid auto-cols-[minmax(250px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
          {statusKeys.map((s) => {
            const items = rows.filter((o) => o.status === s);
            return (
              <div key={s} className="rounded-xl bg-slate-200/50 p-2">
                <div className="mb-2 flex items-center justify-between px-1">
                  <StatusBadge map={OPERATION_STATUS} value={s} />
                  <span className="text-xs font-bold text-slate-500">{items.length}</span>
                </div>
                <div className="scroll-thin max-h-[65vh] space-y-2 overflow-y-auto">
                  {items.map((o) => {
                    const na = nextAction(o);
                    return (
                      <div key={o.id} onClick={() => navigate(`/operations/${o.id}`)} className="card cursor-pointer p-3 transition hover:shadow-md">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-500">{o.reference}</span>
                          <StatusBadge map={PRIORITY} value={o.priority} dot={false} />
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm font-medium text-slate-900">{o.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {fmtDate(o.scheduledDate)} · {o.scheduledTime} · {lk.teams.get(o.teamId ?? '')?.name ?? L('Non assignée', 'غير مسندة')}
                        </p>
                        {na && (
                          <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                            <Button size="xs" variant="secondary" icon={na.icon} onClick={na.run} className="w-full">
                              {na.label}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {items.length === 0 && <p className="py-6 text-center text-xs text-slate-400">{L('Vide', 'فارغ')}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <OperationForm open={formOpen} onClose={() => setFormOpen(false)} operation={editing} />
      <AssignModal op={assigning} onClose={() => setAssigning(null)} />
      <CompleteModal op={completing} onClose={() => setCompleting(null)} />
    </>
  );
}
