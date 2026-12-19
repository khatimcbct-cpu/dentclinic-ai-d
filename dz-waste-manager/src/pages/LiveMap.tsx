import { useEffect, useMemo, useState } from 'react';
import { Layers, Map as MapIcon, Pause, Play, Radio, Truck, Container as ContainerIcon, MapPinned, Route, MessageSquareWarning, Factory } from 'lucide-react';
import { Badge, Card, FilterSelect, PageHeader, StatusBadge } from '../components/ui';
import { MapView, type MapRoute } from '../components/map/MapView';
import { useI18n } from '../i18n/I18nContext';
import { useData, useLookups } from '../store/DataStore';
import { useOptions, enumOptions } from '../lib/options';
import { OPERATION_STATUS, VEHICLE_STATUS, WILAYAS } from '../data/constants';
import { fullName } from '../lib/format';
import { Link } from 'react-router-dom';

/**
 * Live map — vehicle positions are SIMULATED: each active vehicle moves along
 * the containers of its assigned operation. No real GPS data is used.
 */
export default function LiveMap() {
  const { L, tl } = useI18n();
  const { state } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const [wilaya, setWilaya] = useState('Alger');
  const [vehicle, setVehicle] = useState('');
  const [team, setTeam] = useState('');
  const [zone, setZone] = useState('');
  const [opStatus, setOpStatus] = useState('');
  const [layers, setLayers] = useState({ zones: true, containers: true, vehicles: true, routes: true, complaints: false, facilities: true });
  const [running, setRunning] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick((x) => x + 1), 1500);
    return () => clearInterval(t);
  }, [running]);

  const zones = useMemo(
    () => state.zones.filter((z) => (!wilaya || z.wilaya === wilaya) && (!zone || z.id === zone) && (!team || z.teamIds.includes(team))),
    [state.zones, wilaya, zone, team],
  );
  const zoneIds = new Set(zones.map((z) => z.id));

  const ops = useMemo(
    () =>
      state.operations.filter((o) => {
        if (!zoneIds.has(o.zoneId)) return false;
        if (opStatus ? o.status !== opStatus : !['in_progress', 'assigned'].includes(o.status)) return false;
        if (team && o.teamId !== team) return false;
        if (vehicle && o.vehicleId !== vehicle) return false;
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.operations, zones, opStatus, team, vehicle],
  );

  const routes: MapRoute[] = ops
    .map((o) => {
      const pts = state.containers.filter((c) => o.containerIds.includes(c.id)).map((c) => [c.lat, c.lng] as [number, number]);
      const z = lk.zones.get(o.zoneId)!;
      return { id: o.id, color: lk.teams.get(o.teamId ?? '')?.color ?? '#16442e', label: `${o.reference} — ${o.title}`, points: [[z.lat, z.lng] as [number, number], ...pts] };
    })
    .filter((r) => r.points.length > 1);

  // simulated positions
  const vehicles = useMemo(() => {
    return state.vehicles
      .filter((v) => (!vehicle || v.id === vehicle) && (!team || v.teamId === team) && (!wilaya || v.wilaya === wilaya) && v.status !== 'out_of_service')
      .map((v) => {
        const op = state.operations.find((o) => o.vehicleId === v.id && o.status === 'in_progress');
        const color = lk.teams.get(v.teamId ?? '')?.color ?? '#475569';
        if (op && v.status === 'in_operation') {
          const z = lk.zones.get(op.zoneId)!;
          const pts: [number, number][] = [[z.lat, z.lng], ...state.containers.filter((c) => op.containerIds.includes(c.id)).map((c) => [c.lat, c.lng] as [number, number])];
          if (pts.length > 1) {
            const seg = 12;
            const total = pts.length * seg;
            const pos = (tick + v.code.charCodeAt(v.code.length - 1)) % total;
            const i = Math.floor(pos / seg);
            const f = (pos % seg) / seg;
            const a = pts[i % pts.length];
            const b = pts[(i + 1) % pts.length];
            return { ...v, lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f, color, label: v.code, op };
          }
        }
        if (v.status === 'in_operation') {
          const ang = (tick / 10 + v.mileage) % (Math.PI * 2);
          return { ...v, lat: v.lat + Math.sin(ang) * 0.004, lng: v.lng + Math.cos(ang) * 0.005, color, label: v.code, op };
        }
        return { ...v, color: v.status === 'maintenance' ? '#f59e0b' : '#64748b', label: v.code, op };
      });
  }, [state.vehicles, state.operations, state.containers, vehicle, team, wilaya, tick, lk]);

  const containers = state.containers.filter((c) => zoneIds.has(c.zoneId));
  const complaints = state.complaints.filter((c) => zoneIds.has(c.zoneId) && c.status !== 'resolved' && c.status !== 'rejected');
  const facilities = state.facilities.filter((f) => !wilaya || f.wilaya === wilaya);
  const w = WILAYAS.find((x) => x.name === wilaya);
  const fit: [number, number][] = zones.length ? zones.map((z) => [z.lat, z.lng]) : w ? [[w.lat, w.lng]] : [];

  const layerDefs: { key: keyof typeof layers; label: string; icon: typeof Truck }[] = [
    { key: 'zones', label: L('Zones', 'المناطق'), icon: MapPinned },
    { key: 'containers', label: L('Conteneurs', 'الحاويات'), icon: ContainerIcon },
    { key: 'vehicles', label: L('Véhicules', 'المركبات'), icon: Truck },
    { key: 'routes', label: L('Itinéraires', 'المسارات'), icon: Route },
    { key: 'complaints', label: L('Réclamations', 'الشكاوى'), icon: MessageSquareWarning },
    { key: 'facilities', label: L('Installations', 'المنشآت'), icon: Factory },
  ];

  return (
    <>
      <PageHeader
        icon={MapIcon}
        title={L('Carte opérationnelle', 'الخريطة العملياتية')}
        subtitle={L('Zones, conteneurs, véhicules et itinéraires — positions des véhicules simulées pour la démonstration', 'المناطق، الحاويات، المركبات والمسارات — مواقع المركبات محاكاة لغرض العرض')}
        actions={
          <button onClick={() => setRunning((r) => !r)} className={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${running ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {running ? <Pause className="size-4" /> : <Play className="size-4" />}
            {running ? L('Simulation active', 'المحاكاة نشطة') : L('Simulation en pause', 'المحاكاة متوقفة')}
          </button>
        }
      />
      <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <Radio className="mt-0.5 size-4 shrink-0" />
        <p>
          <b>{L('Positions simulées.', 'مواقع محاكاة.')}</b>{' '}
          {L(
            'Les déplacements des véhicules sont générés localement à partir des circuits de collecte. Ils ne proviennent d’aucun boîtier GPS. L’intégration GPS/télématique réelle fait partie du déploiement en production.',
            'تحركات المركبات مولدة محليا انطلاقا من مسارات الجمع ولا تأتي من أي جهاز GPS. يتم ربط GPS الحقيقي عند النشر الفعلي.',
          )}
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterSelect value={wilaya} onChange={(v) => { setWilaya(v); setZone(''); }} allLabel={L('Toutes wilayas', 'كل الولايات')} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} />
        <FilterSelect value={zone} onChange={setZone} allLabel={L('Toutes zones', 'كل المناطق')} options={opts.zones.filter((o) => !wilaya || state.zones.find((z) => z.id === o.value)?.wilaya === wilaya)} />
        <FilterSelect value={team} onChange={setTeam} allLabel={L('Toutes équipes', 'كل الفرق')} options={opts.teams} />
        <FilterSelect value={vehicle} onChange={setVehicle} allLabel={L('Tous véhicules', 'كل المركبات')} options={opts.vehicles} />
        <FilterSelect value={opStatus} onChange={setOpStatus} allLabel={L('Opérations actives', 'العمليات النشطة')} options={enumOptions(OPERATION_STATUS, tl)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="relative">
          <MapView
            height="calc(100vh - 290px)"
            className="min-h-[460px]"
            zones={layers.zones ? zones : []}
            zoneColors={Object.fromEntries(zones.map((z) => [z.id, lk.teams.get(z.teamIds[0])?.color ?? '#16442e']))}
            containers={layers.containers ? containers : []}
            vehicles={layers.vehicles ? vehicles : []}
            routes={layers.routes ? routes : []}
            complaints={layers.complaints ? complaints : []}
            facilities={layers.facilities ? facilities : []}
            fitTo={fit}
          />
          <div className="absolute start-3 bottom-3 z-[500] rounded-lg bg-white/95 p-2.5 text-[11px] shadow-md">
            <p className="mb-1 font-semibold text-slate-700">{L('Remplissage conteneurs', 'امتلاء الحاويات')}</p>
            <div className="flex gap-3">
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-emerald-600" />&lt;60%</span>
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-amber-500" />60–85%</span>
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-red-600" />&gt;85%</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <Card className="!p-4">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700"><Layers className="size-4" /> {L('Couches', 'الطبقات')}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {layerDefs.map((l) => (
                <button key={l.key} onClick={() => setLayers((x) => ({ ...x, [l.key]: !x[l.key] }))} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${layers[l.key] ? 'border-forest-400 bg-forest-50 text-forest-900' : 'border-slate-200 text-slate-500'}`}>
                  <l.icon className="size-3.5" /> {l.label}
                </button>
              ))}
            </div>
          </Card>
          <Card className="!p-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><p className="text-lg font-bold">{zones.length}</p><p className="text-[10px] text-slate-500">{L('zones', 'مناطق')}</p></div>
              <div><p className="text-lg font-bold">{containers.length}</p><p className="text-[10px] text-slate-500">{L('conteneurs', 'حاويات')}</p></div>
              <div><p className="text-lg font-bold">{vehicles.filter((v) => v.status === 'in_operation').length}</p><p className="text-[10px] text-slate-500">{L('en tournée', 'في جولة')}</p></div>
            </div>
          </Card>
          <Card className="!p-0">
            <p className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700">{L('Véhicules', 'المركبات')} ({vehicles.length})</p>
            <ul className="scroll-thin max-h-[calc(100vh-560px)] min-h-40 divide-y divide-slate-50 overflow-y-auto">
              {vehicles.map((v) => (
                <li key={v.id}>
                  <Link to={`/fleet/${v.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: v.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">{v.code} · {v.registration}</p>
                      <p className="truncate text-[11px] text-slate-500">{v.op ? v.op.reference : fullName(lk.employees.get(v.driverId ?? ''))}</p>
                    </div>
                    <StatusBadge map={VEHICLE_STATUS} value={v.status} dot={false} />
                  </Link>
                </li>
              ))}
              {vehicles.length === 0 && <li className="px-4 py-6 text-center text-xs text-slate-400">{L('Aucun véhicule pour ces filtres', 'لا توجد مركبات')}</li>}
            </ul>
          </Card>
          {ops.length > 0 && (
            <Card className="!p-4">
              <p className="mb-2 text-xs font-semibold text-slate-700">{L('Opérations affichées', 'العمليات المعروضة')}</p>
              <ul className="space-y-1.5">
                {ops.slice(0, 6).map((o) => (
                  <li key={o.id}>
                    <Link to={`/operations/${o.id}`} className="flex items-center justify-between gap-2 text-xs hover:text-forest-700">
                      <span className="truncate">{o.reference} · {lk.zones.get(o.zoneId)?.commune}</span>
                      <Badge tone={OPERATION_STATUS[o.status].tone}>{tl(OPERATION_STATUS[o.status])}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
