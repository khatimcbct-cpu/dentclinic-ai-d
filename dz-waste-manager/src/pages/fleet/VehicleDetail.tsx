import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Fuel, Gauge, Pencil, ShieldCheck, Truck, UserPlus, Wrench, Calendar, Weight, Route, AlertTriangle } from 'lucide-react';
import { Avatar, Badge, Button, Card, CardHeader, DetailGrid, DetailItem, EmptyState, PageHeader, ProgressBar, StatusBadge, Tabs, useFeedback, StatPill } from '../../components/ui';
import { Lines } from '../../components/charts/Charts';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData, useLookups } from '../../store/DataStore';
import { nextReference } from '../../lib/workflows';
import { FUEL_TYPE, MAINTENANCE_TYPE, OPERATION_STATUS, VEHICLE_STATUS, VEHICLE_TYPE } from '../../data/constants';
import { daysUntil, fmtDate, fmtDZD, fmtKg, fmtNumber, fullName } from '../../lib/format';
import type { VehicleStatus } from '../../types';
import { AssignDriverModal, FuelForm, MaintenanceForm, VehicleForm } from './FleetForms';

export default function VehicleDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { L, tl } = useI18n();
  const { state, mutate } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [tab, setTab] = useState<'maintenance' | 'fuel' | 'operations'>('maintenance');
  const [edit, setEdit] = useState(false);
  const [maint, setMaint] = useState(false);
  const [fuel, setFuel] = useState(false);
  const [driver, setDriver] = useState(false);

  useEffect(() => {
    if (params.get('maintenance') === '1') {
      setMaint(true);
      params.delete('maintenance');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const v = state.vehicles.find((x) => x.id === id);
  if (!v) return <Card><EmptyState title={L('Véhicule introuvable', 'المركبة غير موجودة')} action={<Button onClick={() => navigate('/fleet')}>{L('Retour', 'رجوع')}</Button>} /></Card>;

  const d = lk.employees.get(v.driverId ?? '');
  const team = lk.teams.get(v.teamId ?? '');
  const maintenance = state.maintenance.filter((m) => m.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date));
  const fuelLogs = state.fuelLogs.filter((f) => f.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date));
  const ops = state.operations.filter((o) => o.vehicleId === v.id);
  const collected = state.wasteRecords.filter((w) => w.vehicleId === v.id).reduce((s, w) => s + w.weightKg, 0);
  const maintCost = maintenance.filter((m) => m.status === 'done').reduce((s, m) => s + m.cost, 0);
  const fuelCost = fuelLogs.reduce((s, f) => s + f.liters * f.pricePerLiter, 0);
  const days = daysUntil(v.nextMaintenance);
  const setStatus = (s: VehicleStatus) => {
    mutate((st) => ({ ...st, vehicles: st.vehicles.map((x) => (x.id === v.id ? { ...x, status: s } : x)), activities: [{ id: newId('x'), date: new Date().toISOString(), module: 'fleet', action: 'status', label: `${v.code} — disponibilité : ${VEHICLE_STATUS[s].fr}` }, ...st.activities] }));
    toast('success', L('Disponibilité mise à jour', 'تم تحديث الجاهزية'), tl(VEHICLE_STATUS[s]));
  };
  const fuelChart = fuelLogs.slice().reverse().map((f) => ({ label: fmtDate(f.date).slice(0, 5), litres: f.liters }));

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: L('Flotte', 'الحظيرة'), to: '/fleet' }, { label: v.code }]}
        icon={Truck}
        title={<span className="flex flex-wrap items-center gap-2">{v.code} · <span dir="ltr">{v.registration}</span> <StatusBadge map={VEHICLE_STATUS} value={v.status} /></span>}
        subtitle={`${v.brand} ${v.model} · ${tl(VEHICLE_TYPE[v.type])} · ${v.wilaya}`}
        actions={
          <>
            <Button variant="outline" icon={UserPlus} onClick={() => setDriver(true)}>{L('Affecter chauffeur', 'تعيين سائق')}</Button>
            <Button variant="outline" icon={Fuel} onClick={() => setFuel(true)}>{L('Plein', 'تزود')}</Button>
            <Button variant="outline" icon={Wrench} onClick={() => setMaint(true)}>{L('Maintenance', 'صيانة')}</Button>
            <Button icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier', 'تعديل')}</Button>
          </>
        }
      />
      {days <= state.settings.maintenanceAlertDays && v.status !== 'out_of_service' && (
        <div className={`mb-4 flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm ${days < 0 ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}>
          <AlertTriangle className="size-4" />
          {days < 0 ? L(`Maintenance en retard de ${-days} jours`, `صيانة متأخرة بـ ${-days} يوما`) : L(`Maintenance prévue dans ${days} jours`, `صيانة مبرمجة خلال ${days} يوما`)}
          <Button size="xs" variant="outline" className="ms-auto" onClick={() => setMaint(true)}>{L('Enregistrer', 'تسجيل')}</Button>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatPill label={L('Kilométrage', 'العداد')} value={`${fmtNumber(v.mileage)} km`} />
            <StatPill label={L('Déchets transportés', 'النفايات المنقولة')} value={fmtKg(collected)} tone="forest" />
            <StatPill label={L('Coût maintenance', 'تكلفة الصيانة')} value={fmtDZD(maintCost)} tone="amber" />
            <StatPill label={L('Coût carburant', 'تكلفة الوقود')} value={fmtDZD(fuelCost)} tone="blue" />
          </div>
          <Card>
            <CardHeader title={L('Caractéristiques', 'الخصائص')} />
            <DetailGrid cols={3}>
              <DetailItem icon={Truck} label={L('Type', 'النوع')}>{tl(VEHICLE_TYPE[v.type])}</DetailItem>
              <DetailItem icon={Weight} label={L('Capacité', 'السعة')}>{fmtNumber(v.capacityKg)} kg</DetailItem>
              <DetailItem icon={Calendar} label={L('Année', 'السنة')}>{v.year}</DetailItem>
              <DetailItem icon={Fuel} label={L('Carburant', 'الوقود')}>{tl(FUEL_TYPE[v.fuelType])} · {v.consumption} L/100</DetailItem>
              <DetailItem icon={Gauge} label={L('Niveau carburant', 'مستوى الوقود')}><ProgressBar value={v.fuelLevel} tone={v.fuelLevel < 20 ? 'auto' : 'blue'} showLabel /></DetailItem>
              <DetailItem icon={ShieldCheck} label={L('Assurance jusqu’au', 'التأمين حتى')}>{fmtDate(v.insuranceExpiry)}</DetailItem>
              <DetailItem icon={Wrench} label={L('Dernière maintenance', 'آخر صيانة')}>{fmtDate(v.lastMaintenance)}</DetailItem>
              <DetailItem icon={Wrench} label={L('Prochaine maintenance', 'الصيانة القادمة')}><span className={days < 0 ? 'text-red-600' : days <= 7 ? 'text-amber-600' : ''}>{fmtDate(v.nextMaintenance)}</span></DetailItem>
              <DetailItem icon={Route} label={L('Opérations', 'العمليات')}>{ops.length}</DetailItem>
            </DetailGrid>
          </Card>
          <Tabs value={tab} onChange={setTab} tabs={[{ key: 'maintenance', label: L('Maintenance', 'الصيانة'), icon: Wrench, count: maintenance.length }, { key: 'fuel', label: L('Carburant', 'الوقود'), icon: Fuel, count: fuelLogs.length }, { key: 'operations', label: L('Opérations', 'العمليات'), icon: Route, count: ops.length }]} />
          {tab === 'maintenance' && (
            <Card padded={false}>
              <ul className="divide-y divide-slate-100">
                {maintenance.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <span className="w-24 text-xs text-slate-500">{fmtDate(m.date)}</span>
                    <StatusBadge map={MAINTENANCE_TYPE} value={m.type} dot={false} />
                    <span className="min-w-40 flex-1 text-sm">{m.description}<span className="block text-xs text-slate-500">{m.garage}</span></span>
                    <span className="text-sm font-semibold tabular-nums">{fmtDZD(m.cost)}</span>
                    <Badge tone={m.status === 'done' ? 'green' : 'amber'} dot>{m.status === 'done' ? L('Réalisée', 'منجزة') : L('Planifiée', 'مبرمجة')}</Badge>
                    {m.status === 'scheduled' && (
                      <Button size="xs" variant="secondary" onClick={() => {
                        mutate((s) => ({ ...s, maintenance: s.maintenance.map((x) => (x.id === m.id ? { ...x, status: 'done' } : x)), vehicles: s.vehicles.map((x) => (x.id === v.id ? { ...x, lastMaintenance: m.date, status: x.status === 'maintenance' ? 'available' : x.status } : x)), expenses: [{ id: newId('x'), reference: nextReference('DEP-', s.expenses.map((e) => e.reference)), date: new Date().toISOString().slice(0, 10), category: 'maintenance', description: `${m.description} — ${v.registration}`, amount: m.cost, vehicleId: v.id, supplier: m.garage, paymentMethod: 'transfer' }, ...s.expenses] }));
                        toast('success', L('Maintenance clôturée', 'تم إغلاق الصيانة'), L('Véhicule remis en service · dépense enregistrée', 'أعيدت المركبة للخدمة · تم تسجيل المصروف'));
                      }}>{L('Clôturer', 'إغلاق')}</Button>
                    )}
                  </li>
                ))}
                {maintenance.length === 0 && <li className="px-5 py-6 text-sm text-slate-500">{L('Aucune maintenance enregistrée', 'لا توجد صيانة')}</li>}
              </ul>
            </Card>
          )}
          {tab === 'fuel' && (
            <Card>
              {fuelChart.length > 1 && <Lines data={fuelChart} xKey="label" series={[{ key: 'litres', name: L('Litres', 'لتر'), color: '#0284c7' }]} height={180} />}
              <ul className="mt-2 divide-y divide-slate-100">
                {fuelLogs.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="w-24 text-xs text-slate-500">{fmtDate(f.date)}</span>
                    <span className="flex-1">{f.station}</span>
                    <span className="tabular-nums">{f.liters} L × {f.pricePerLiter} DZD</span>
                    <span className="font-semibold tabular-nums">{fmtDZD(f.liters * f.pricePerLiter)}</span>
                  </li>
                ))}
                {fuelLogs.length === 0 && <li className="py-4 text-sm text-slate-500">{L('Aucun plein enregistré', 'لا يوجد تزود')}</li>}
              </ul>
            </Card>
          )}
          {tab === 'operations' && (
            <Card padded={false}>
              <ul className="divide-y divide-slate-100">
                {ops.map((o) => (
                  <li key={o.id}><Link to={`/operations/${o.id}`} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50"><span className="font-semibold">{o.reference}</span><span className="flex-1 truncate">{o.title}</span><span className="text-xs text-slate-500">{fmtDate(o.scheduledDate)}</span><StatusBadge map={OPERATION_STATUS} value={o.status} /></Link></li>
                ))}
                {ops.length === 0 && <li className="px-5 py-6 text-sm text-slate-500">{L('Aucune opération', 'لا توجد عمليات')}</li>}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title={L('Disponibilité', 'الجاهزية')} subtitle={L('Mettre à jour l’état du véhicule', 'تحديث حالة المركبة')} />
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(VEHICLE_STATUS) as VehicleStatus[]).map((s) => (
                <button key={s} onClick={() => setStatus(s)} className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${v.status === s ? 'border-forest-500 bg-forest-50 text-forest-900 ring-2 ring-forest-500/15' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  {tl(VEHICLE_STATUS[s])}
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title={L('Chauffeur & équipe', 'السائق والفرقة')} actions={<Button size="xs" variant="secondary" onClick={() => setDriver(true)}>{L('Changer', 'تغيير')}</Button>} />
            {d ? (
              <Link to={`/employees/${d.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                <Avatar name={fullName(d)} />
                <div><p className="text-sm font-semibold">{fullName(d)}</p><p className="text-xs text-slate-500">{d.phone} · {L('Permis', 'رخصة')} {d.licenseCategory ?? '—'}</p></div>
              </Link>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-300 p-3 text-center text-sm text-slate-500">{L('Aucun chauffeur affecté', 'لا يوجد سائق')}</p>
            )}
            {team && <Link to={`/teams/${team.id}`} className="mt-2 flex items-center gap-2 text-sm text-forest-700 hover:underline"><span className="size-2.5 rounded-full" style={{ background: team.color }} />{team.name}</Link>}
          </Card>
          <Card padded={false}>
            <div className="p-4 pb-2"><CardHeader className="!mb-0" title={L('Dernière position (simulée)', 'آخر موقع (محاكى)')} subtitle={L('Position de démonstration — pas de GPS réel', 'موقع تجريبي — ليس GPS حقيقي')} /></div>
            <div className="p-4 pt-2"><MapView height={220} vehicles={[{ ...v, color: team?.color }]} fitTo={[[v.lat, v.lng]]} /></div>
          </Card>
        </div>
      </div>
      <VehicleForm open={edit} onClose={() => setEdit(false)} vehicle={v} />
      <MaintenanceForm open={maint} onClose={() => setMaint(false)} vehicle={v} />
      <FuelForm open={fuel} onClose={() => setFuel(false)} vehicle={v} />
      <AssignDriverModal open={driver} onClose={() => setDriver(false)} vehicle={v} />
    </>
  );
}
