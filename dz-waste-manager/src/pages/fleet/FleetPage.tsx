import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, Eye, Fuel, Pencil, Plus, Trash2, Truck, Wrench, CheckCircle2, Ban } from 'lucide-react';
import { Badge, Button, DataTable, FilterSelect, IconButton, KpiCard, PageHeader, ProgressBar, SearchBar, StatusBadge, Tabs, Toolbar, useFeedback, type Column } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions } from '../../lib/options';
import { FUEL_TYPE, MAINTENANCE_TYPE, VEHICLE_STATUS, VEHICLE_TYPE, WILAYAS } from '../../data/constants';
import { daysUntil, fmtDate, fmtDZD, fmtNumber, fullName } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { MaintenanceRecord, Vehicle } from '../../types';
import { VehicleForm } from './FleetForms';

export default function FleetPage() {
  const { L, tl } = useI18n();
  const { state, mutate, log } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const [tab, setTab] = useState<'vehicles' | 'alerts' | 'maintenance'>('vehicles');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [wilaya, setWilaya] = useState('');
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState<Vehicle | undefined>();

  const rows = state.vehicles.filter(
    (v) => (!status || v.status === status) && (!type || v.type === type) && (!wilaya || v.wilaya === wilaya) && (!q || `${v.code} ${v.registration} ${v.brand} ${v.model} ${fullName(lk.employees.get(v.driverId ?? ''))}`.toLowerCase().includes(q.toLowerCase())),
  );
  const alerts = state.vehicles
    .filter((v) => v.status !== 'out_of_service')
    .map((v) => ({ v, d: daysUntil(v.nextMaintenance), ins: daysUntil(v.insuranceExpiry) }))
    .filter((x) => x.d <= 30 || x.ins <= 30 || x.v.fuelLevel < 20)
    .sort((a, b) => a.d - b.d);

  const del = async (v: Vehicle) => {
    if (state.operations.some((o) => o.vehicleId === v.id && o.status === 'in_progress')) return toast('error', L('Suppression impossible', 'تعذر الحذف'), L('Ce véhicule est engagé dans une opération en cours.', 'المركبة في عملية جارية.'));
    if (await confirm({ title: L('Supprimer le véhicule ?', 'حذف المركبة؟'), message: `${v.code} · ${v.registration}`, danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      mutate((s) => ({ ...s, vehicles: s.vehicles.filter((x) => x.id !== v.id), teams: s.teams.map((t) => ({ ...t, vehicleIds: t.vehicleIds.filter((x) => x !== v.id) })) }));
      log({ module: 'fleet', action: 'delete', label: `Véhicule ${v.code} supprimé` });
      toast('success', L('Véhicule supprimé', 'تم حذف المركبة'), v.registration);
    }
  };

  const setAvail = (v: Vehicle, s: Vehicle['status']) => {
    mutate((st) => ({ ...st, vehicles: st.vehicles.map((x) => (x.id === v.id ? { ...x, status: s } : x)) }));
    toast('success', L('Disponibilité mise à jour', 'تم تحديث الجاهزية'), `${v.code} → ${tl(VEHICLE_STATUS[s])}`);
  };

  const columns: Column<Vehicle>[] = [
    { key: 'code', header: 'Code', sortValue: (v) => v.code, render: (v) => <span className="font-semibold">{v.code}</span> },
    { key: 'reg', header: L('Immatriculation', 'الترقيم'), sortValue: (v) => v.registration, render: (v) => <div><p className="font-mono text-[13px] font-semibold text-slate-900" dir="ltr">{v.registration}</p><p className="text-xs text-slate-500">{v.brand} · {v.year}</p></div> },
    { key: 'type', header: L('Type', 'النوع'), hideOnMobile: true, render: (v) => <div><p>{tl(VEHICLE_TYPE[v.type])}</p><p className="text-xs text-slate-500">{fmtNumber(v.capacityKg)} kg</p></div> },
    { key: 'driver', header: L('Chauffeur', 'السائق'), hideOnMobile: true, render: (v) => (v.driverId ? fullName(lk.employees.get(v.driverId)) : <span className="text-slate-400">{L('Non affecté', 'غير معين')}</span>) },
    { key: 'fuel', header: L('Carburant', 'الوقود'), hideOnMobile: true, sortValue: (v) => v.fuelLevel, render: (v) => <div className="w-24"><ProgressBar value={v.fuelLevel} tone={v.fuelLevel < 20 ? 'auto' : 'blue'} showLabel /></div> },
    { key: 'km', header: 'Km', hideOnMobile: true, sortValue: (v) => v.mileage, render: (v) => <span className="tabular-nums">{fmtNumber(v.mileage)}</span> },
    { key: 'maint', header: L('Maintenance', 'الصيانة'), sortValue: (v) => v.nextMaintenance, render: (v) => { const d = daysUntil(v.nextMaintenance); return <span className={`text-xs font-medium ${d < 0 ? 'text-red-600' : d <= 7 ? 'text-amber-600' : 'text-slate-600'}`}>{fmtDate(v.nextMaintenance)}</span>; } },
    { key: 'status', header: L('Statut', 'الحالة'), sortValue: (v) => v.status, render: (v) => <StatusBadge map={VEHICLE_STATUS} value={v.status} /> },
    {
      key: 'a',
      header: '',
      render: (v) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <IconButton icon={Eye} label={L('Fiche', 'البطاقة')} onClick={() => navigate(`/fleet/${v.id}`)} />
          <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditing(v); setForm(true); }} />
          <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={() => del(v)} />
        </div>
      ),
    },
  ];

  const maintCols: Column<MaintenanceRecord>[] = [
    { key: 'date', header: L('Date', 'التاريخ'), sortValue: (m) => m.date, render: (m) => fmtDate(m.date) },
    { key: 'veh', header: L('Véhicule', 'المركبة'), render: (m) => { const v = lk.vehicles.get(m.vehicleId); return v ? <span className="font-medium">{v.code} · <span dir="ltr">{v.registration}</span></span> : '—'; } },
    { key: 'type', header: L('Type', 'النوع'), render: (m) => <StatusBadge map={MAINTENANCE_TYPE} value={m.type} dot={false} /> },
    { key: 'desc', header: L('Intervention', 'التدخل'), render: (m) => <span className="line-clamp-1">{m.description}</span> },
    { key: 'garage', header: L('Atelier', 'الورشة'), hideOnMobile: true, render: (m) => <span className="text-xs">{m.garage}</span> },
    { key: 'cost', header: L('Coût', 'التكلفة'), sortValue: (m) => m.cost, render: (m) => <span className="tabular-nums">{fmtDZD(m.cost)}</span> },
    { key: 'st', header: L('État', 'الحالة'), render: (m) => <Badge tone={m.status === 'done' ? 'green' : 'amber'} dot>{m.status === 'done' ? L('Réalisée', 'منجزة') : L('Planifiée', 'مبرمجة')}</Badge> },
  ];

  const count = (s: Vehicle['status']) => state.vehicles.filter((v) => v.status === s).length;

  return (
    <>
      <PageHeader
        icon={Truck}
        title={L('Gestion de la flotte', 'تسيير الحظيرة')}
        subtitle={L('Véhicules, chauffeurs, carburant et maintenance', 'المركبات، السائقون، الوقود والصيانة')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv('flotte', rows, [{ header: 'Code', value: (v) => v.code }, { header: 'Immatriculation', value: (v) => v.registration }, { header: 'Type', value: (v) => VEHICLE_TYPE[v.type].fr }, { header: 'Marque', value: (v) => v.brand }, { header: 'Modèle', value: (v) => v.model }, { header: 'Année', value: (v) => v.year }, { header: 'Capacité kg', value: (v) => v.capacityKg }, { header: 'Carburant', value: (v) => FUEL_TYPE[v.fuelType].fr }, { header: 'Niveau %', value: (v) => v.fuelLevel }, { header: 'Km', value: (v) => v.mileage }, { header: 'Chauffeur', value: (v) => (v.driverId ? fullName(lk.employees.get(v.driverId)) : '') }, { header: 'Statut', value: (v) => VEHICLE_STATUS[v.status].fr }, { header: 'Prochaine maintenance', value: (v) => v.nextMaintenance }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
            <Button icon={Plus} onClick={() => { setEditing(undefined); setForm(true); }}>{L('Enregistrer un véhicule', 'تسجيل مركبة')}</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Disponibles', 'متاحة')} value={fmtNumber(count('available'))} icon={CheckCircle2} accent="forest" />
        <KpiCard label={L('En opération', 'في مهمة')} value={fmtNumber(count('in_operation'))} icon={Truck} accent="blue" />
        <KpiCard label={L('En maintenance', 'في الصيانة')} value={fmtNumber(count('maintenance'))} icon={Wrench} accent="amber" />
        <KpiCard label={L('Hors service', 'خارج الخدمة')} value={fmtNumber(count('out_of_service'))} icon={Ban} accent="red" />
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'vehicles', label: L('Répertoire des véhicules', 'سجل المركبات'), icon: Truck, count: state.vehicles.length },
          { key: 'alerts', label: L('Alertes maintenance', 'تنبيهات الصيانة'), icon: AlertTriangle, count: alerts.length },
          { key: 'maintenance', label: L('Historique maintenance', 'سجل الصيانة'), icon: Wrench, count: state.maintenance.length },
        ]}
      />
      {tab === 'vehicles' && (
        <>
          <Toolbar>
            <SearchBar value={q} onChange={setQ} placeholder={L('Immatriculation, marque, chauffeur…', 'الترقيم، العلامة، السائق…')} />
            <FilterSelect value={status} onChange={setStatus} allLabel={L('Tous statuts', 'كل الحالات')} options={enumOptions(VEHICLE_STATUS, tl)} />
            <FilterSelect value={type} onChange={setType} allLabel={L('Tous types', 'كل الأنواع')} options={enumOptions(VEHICLE_TYPE, tl)} />
            <FilterSelect value={wilaya} onChange={setWilaya} allLabel={L('Toutes wilayas', 'كل الولايات')} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} />
          </Toolbar>
          <DataTable rows={rows} columns={columns} rowKey={(v) => v.id} onRowClick={(v) => navigate(`/fleet/${v.id}`)} initialSort={{ key: 'code', dir: 'asc' }} />
        </>
      )}
      {tab === 'alerts' && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {alerts.map(({ v, d, ins }) => (
            <div key={v.id} className={`card p-4 ${d < 0 ? 'border-red-200' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{v.code} · <span dir="ltr">{v.registration}</span></p>
                  <p className="text-xs text-slate-500">{v.brand} {v.model}</p>
                </div>
                <StatusBadge map={VEHICLE_STATUS} value={v.status} />
              </div>
              <ul className="mt-3 space-y-1 text-xs">
                {d <= 30 && <li className={d < 0 ? 'font-semibold text-red-600' : d <= 7 ? 'font-semibold text-amber-700' : 'text-slate-600'}>🔧 {d < 0 ? L(`Maintenance en retard de ${-d} jours`, `صيانة متأخرة ${-d} يوما`) : L(`Maintenance dans ${d} jours (${fmtDate(v.nextMaintenance)})`, `صيانة خلال ${d} يوما`)}</li>}
                {ins <= 30 && <li className="text-amber-700">🛡 {L(`Assurance expire le ${fmtDate(v.insuranceExpiry)}`, `ينتهي التأمين في ${fmtDate(v.insuranceExpiry)}`)}</li>}
                {v.fuelLevel < 20 && <li className="text-amber-700"><Fuel className="inline size-3" /> {L(`Carburant bas : ${v.fuelLevel}%`, `وقود منخفض: ${v.fuelLevel}%`)}</li>}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="xs" variant="secondary" onClick={() => navigate(`/fleet/${v.id}?maintenance=1`)}>{L('Planifier / enregistrer', 'برمجة / تسجيل')}</Button>
                {v.status !== 'maintenance' && <Button size="xs" variant="outline" onClick={() => setAvail(v, 'maintenance')}>{L('Immobiliser', 'إيقاف')}</Button>}
                {v.status === 'maintenance' && <Button size="xs" variant="outline" onClick={() => setAvail(v, 'available')}>{L('Remettre en service', 'إعادة للخدمة')}</Button>}
              </div>
            </div>
          ))}
          {alerts.length === 0 && <p className="text-sm text-slate-500">{L('Aucune alerte de maintenance', 'لا توجد تنبيهات')}</p>}
        </div>
      )}
      {tab === 'maintenance' && <DataTable rows={state.maintenance} columns={maintCols} rowKey={(m) => m.id} onRowClick={(m) => navigate(`/fleet/${m.vehicleId}`)} initialSort={{ key: 'date', dir: 'desc' }} />}
      <VehicleForm open={form} onClose={() => setForm(false)} vehicle={editing} onCreated={(v) => navigate(`/fleet/${v.id}`)} />
    </>
  );
}
